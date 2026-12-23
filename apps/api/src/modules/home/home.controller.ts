import { prisma } from '../../lib/prisma.js'
import { asyncHandler } from '../../lib/helpers.js'
import { cacheGetOrSet, cacheDel } from '../../lib/cache.js'

/**
 * GET /api/home/featured
 *
 * Devolve duas listas ordenadas para os carrosseis da homepage:
 *   - services: ate 12 servicos
 *   - breeders: ate 12 criadores
 *
 * Regra: anuncios "promovidos" (featuredUntil > now()) aparecem sempre
 * primeiro, em ordem aleatoria entre si. Se nao chegarem a 12, completamos
 * com items nao-promovidos tambem em ordem aleatoria. Cada page-load
 * produz uma ordem diferente (shuffle e' pos-cache).
 *
 * Cache: a query base (4 findMany) e' cacheada 60s em Redis — uma das
 * paginas mais visitadas do site. O shuffle e o slice por SLOT_COUNT
 * acontecem depois, garantindo variedade visual entre requests mesmo
 * com cache quente.
 *
 * Ratings dos breeders ja' vivem desnormalizados em Breeder.avgRating
 * e Breeder.reviewCount (mantidos por services/breeder-stats.ts).
 */
const SLOT_COUNT = 12
const FEATURED_TTL_MS = 60_000
export const FEATURED_CACHE_KEY = 'home:featured:v2'

// Prova social da homepage (`GET /api/home/reviews`). O endpoint e' leve mas
// corre em cada visita a homepage, por isso o payload (2 agregados + 2
// findMany) fica em cache 60s. Stale maximo aceitavel: uma avaliacao nova
// aparece na homepage no minuto seguinte.
const HOME_REVIEWS_LIMIT = 6
const HOME_REVIEW_TEXT_MAX = 300
const HOME_REVIEW_CANDIDATE_POOL = 50
const HOME_REVIEWS_TTL_MS = 60_000
export const HOME_REVIEWS_CACHE_KEY = 'home:reviews:v1'

export interface HomeReviewItem {
  id: number
  rating: number
  text: string
  authorFirstName: string
  targetType: 'breeder' | 'service'
  targetName: string
  targetSlug: string
  createdAt: string
}

export interface HomeReviewsPayload {
  summary: { avgRating: number | null; count: number }
  items: HomeReviewItem[]
}

/**
 * Invalida o cache do payload da homepage. Chamar sempre que uma
 * mutacao afecte o conjunto visivel: featured toggle (admin), status
 * change (admin/owner), suspensao de utilizador (admin), eliminacao de
 * service/breeder. Caso contrario o carrossel pode mostrar items
 * inactivos ate 60s.
 */
export async function invalidateFeaturedCache(): Promise<void> {
  await cacheDel(FEATURED_CACHE_KEY)
}

/**
 * Normaliza espacos e corta o texto da avaliacao a `max` caracteres (com
 * reticencias se cortar). O resultado nunca excede `max` — e' o contrato do
 * campo `text` em `GET /api/home/reviews`.
 */
export function toReviewExcerpt(value: string, max: number = HOME_REVIEW_TEXT_MAX): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (normalized.length <= max) return normalized
  return `${normalized.slice(0, max - 1).trimEnd()}…`
}

interface FeaturedCachePayload {
  featuredServices: unknown[]
  fallbackServices: unknown[]
  featuredBreeders: unknown[]
  fallbackBreeders: unknown[]
}

async function loadFeaturedPayload(): Promise<FeaturedCachePayload> {
  const now = new Date()
  // Filtros de actividade: services com provider activo, breeders com user
  // activo. Mantemos o paralelismo com os filtros das listagens publicas
  // em search.controller.ts — caso contrario um criador suspenso continua
  // a aparecer no carrossel da homepage ate o admin baixar manualmente
  // breeder.status, o que e' inconsistente com a regra "isActive=false
  // significa invisivel em toda a parte publica".
  const providerActiveFilter = { provider: { isActive: true, suspendedAt: null } } as const
  const breederUserActiveFilter = { user: { isActive: true, suspendedAt: null } } as const

  const [featuredServices, fallbackServices, featuredBreeders, fallbackBreeders] =
    await Promise.all([
      prisma.service.findMany({
        where: { status: 'ACTIVE', featuredUntil: { gt: now }, ...providerActiveFilter },
        select: featuredServiceSelect(),
        // Pegamos ate 50 candidatos e baralhamos em JS — evita ORDER BY RANDOM
        // que e' caro em postgres.
        take: 50,
        orderBy: { featuredUntil: 'desc' },
      }),
      prisma.service.findMany({
        where: {
          status: 'ACTIVE',
          OR: [{ featuredUntil: null }, { featuredUntil: { lte: now } }],
          ...providerActiveFilter,
        },
        select: featuredServiceSelect(),
        take: 50,
        orderBy: { publishedAt: 'desc' },
      }),
      prisma.breeder.findMany({
        where: { status: 'VERIFIED', featuredUntil: { gt: now }, ...breederUserActiveFilter },
        select: featuredBreederSelect(),
        take: 50,
        orderBy: { featuredUntil: 'desc' },
      }),
      prisma.breeder.findMany({
        where: {
          status: 'VERIFIED',
          OR: [{ featuredUntil: null }, { featuredUntil: { lte: now } }],
          ...breederUserActiveFilter,
        },
        select: featuredBreederSelect(),
        take: 50,
        orderBy: { createdAt: 'desc' },
      }),
    ])

  return { featuredServices, fallbackServices, featuredBreeders, fallbackBreeders }
}

export const getFeatured = asyncHandler(async (_req, res) => {
  const payload = await cacheGetOrSet(FEATURED_CACHE_KEY, FEATURED_TTL_MS, loadFeaturedPayload)

  const services = pickRandom(
    [...shuffle(payload.featuredServices), ...shuffle(payload.fallbackServices)],
    SLOT_COUNT,
  )
  const breeders = pickRandom(
    [...shuffle(payload.featuredBreeders), ...shuffle(payload.fallbackBreeders)],
    SLOT_COUNT,
  )

  res.json({ services, breeders })
})

/**
 * GET /api/home/reviews
 *
 * Prova social real para a homepage:
 *   - `summary`: media global (1 casa) e total das avaliacoes PUBLISHED de
 *     criadores + servicos (ponderada pelo numero de avaliacoes);
 *   - `items`: ate 6 avaliacoes recentes (PUBLISHED, rating >= 4, texto nao
 *     vazio) de criadores e servicos visiveis, com `text` cortado a 300 chars.
 *
 * Sem avaliacoes publicadas -> `{ summary: { avgRating: null, count: 0 },
 * items: [] }` e a homepage nao mostra a seccao. Tudo cacheado 60s (o
 * payload e' identico para todos os visitantes).
 */
export const getReviews = asyncHandler(async (_req, res) => {
  const payload = await cacheGetOrSet<HomeReviewsPayload>(
    HOME_REVIEWS_CACHE_KEY,
    HOME_REVIEWS_TTL_MS,
    loadReviewsPayload,
  )
  res.json(payload)
})

async function loadReviewsPayload(): Promise<HomeReviewsPayload> {
  const published = { status: 'PUBLISHED' as const }
  // So mostrar avaliacoes cujo alvo continua visivel no site (criador
  // verificado com utilizador activo; servico activo com provider activo) —
  // caso contrario a homepage linkaria para um perfil suspenso/removido.
  const breederVisible = {
    status: 'VERIFIED' as const,
    user: { isActive: true, suspendedAt: null },
  }
  const serviceVisible = {
    status: 'ACTIVE' as const,
    provider: { isActive: true, suspendedAt: null },
  }
  const candidateWhere = { ...published, rating: { gte: 4 }, body: { not: null } }

  const [breederAgg, serviceAgg, breederRows, serviceRows] = await Promise.all([
    prisma.review.aggregate({
      where: published,
      _sum: { rating: true },
      _count: { _all: true },
    }),
    prisma.serviceReview.aggregate({
      where: published,
      _sum: { rating: true },
      _count: { _all: true },
    }),
    prisma.review.findMany({
      where: { ...candidateWhere, breeder: breederVisible },
      select: {
        id: true,
        rating: true,
        body: true,
        createdAt: true,
        author: { select: { firstName: true } },
        breeder: { select: { businessName: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: HOME_REVIEW_CANDIDATE_POOL,
    }),
    prisma.serviceReview.findMany({
      where: { ...candidateWhere, service: serviceVisible },
      select: {
        id: true,
        rating: true,
        body: true,
        createdAt: true,
        author: { select: { firstName: true } },
        service: { select: { title: true, slug: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: HOME_REVIEW_CANDIDATE_POOL,
    }),
  ])

  const breederCount = breederAgg._count._all
  const serviceCount = serviceAgg._count._all
  const count = breederCount + serviceCount
  const totalSum = (breederAgg._sum.rating ?? 0) + (serviceAgg._sum.rating ?? 0)
  const avgRating = count > 0 ? Math.round((totalSum / count) * 10) / 10 : null

  const candidates = [
    ...breederRows.map((r) => ({
      createdAt: r.createdAt,
      item: {
        id: r.id,
        rating: r.rating,
        text: toReviewExcerpt(r.body ?? ''),
        authorFirstName: r.author.firstName,
        targetType: 'breeder' as const,
        targetName: r.breeder.businessName,
        targetSlug: r.breeder.slug,
        createdAt: r.createdAt.toISOString(),
      },
    })),
    ...serviceRows.map((r) => ({
      createdAt: r.createdAt,
      item: {
        id: r.id,
        rating: r.rating,
        text: toReviewExcerpt(r.body ?? ''),
        authorFirstName: r.author.firstName,
        targetType: 'service' as const,
        targetName: r.service.title,
        targetSlug: r.service.slug,
        createdAt: r.createdAt.toISOString(),
      },
    })),
  ]

  const items = candidates
    .filter((c) => c.item.text.length > 0)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, HOME_REVIEWS_LIMIT)
    .map((c) => c.item)

  return { summary: { avgRating, count }, items }
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function pickRandom<T>(arr: T[], n: number): T[] {
  return arr.slice(0, n)
}

function featuredServiceSelect() {
  return {
    id: true,
    slug: true,
    title: true,
    priceCents: true,
    priceUnit: true,
    currency: true,
    avgRating: true,
    reviewCount: true,
    featuredUntil: true,
    photos: {
      select: { id: true, url: true, sortOrder: true },
      orderBy: { sortOrder: 'asc' as const },
      take: 1,
    },
    category: { select: { id: true, nameSlug: true, namePt: true } },
    district: { select: { id: true, namePt: true } },
    municipality: { select: { id: true, namePt: true } },
  }
}

function featuredBreederSelect() {
  return {
    id: true,
    slug: true,
    businessName: true,
    description: true,
    avgRating: true,
    reviewCount: true,
    featuredUntil: true,
    district: { select: { id: true, namePt: true } },
    municipality: { select: { id: true, namePt: true } },
    photos: {
      select: { id: true, url: true, sortOrder: true },
      orderBy: { sortOrder: 'asc' as const },
      take: 1,
    },
  }
}
