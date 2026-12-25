import { Router } from 'express'
import { prisma } from '../../lib/prisma.js'
import { asyncHandler } from '../../lib/helpers.js'
import { getPublicBaseUrl } from '../../lib/env.js'
import { cacheGetOrSet } from '../../lib/cache.js'
import { getPublishedPosts, resolveBlogPairs, type BlogPost } from '../blog/blog.content.js'
import { slugify } from '../../lib/slugify.js'

export const sitemapRouter = Router()

/*
 * A origem canónica de todos os `<loc>` é resolvida por pedido com
 * `getPublicBaseUrl()` (`PUBLIC_URL` → `FRONTEND_URL`, sem default de
 * produção — ver `apps/api/src/lib/env.ts`).
 *
 * Uma sitemap nunca pode anunciar outro host que não o que a serve: era
 * isso que acontecia em stage, onde faltava `PUBLIC_URL` e o código caía
 * num default `https://patacerta.pt` (PATA-BUG-7).
 */

/**
 * Redirect 301 server-side: /criador/:id -> /criador/:slug.
 * Montado dentro do nginx via location regex que proxia para
 * /__redirect/breeder/:id (ver apps/web/nginx.conf).
 *
 * Resposta:
 * - 301 com Location relativa (ex: `/criador/canil-do-norte`) — assim
 *   funciona em qualquer host (stage, prod, dev local) sem depender de
 *   PUBLIC_URL.
 * - 404 se não existe ou ainda não tem slug (deixa o SPA tratar)
 *
 * Cache: 5 min (redireccionamentos podem mudar se o businessName mudar
 * antes da verificação, embora seja raro).
 */
sitemapRouter.get(
  '/__redirect/breeder/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) {
      res.status(404).end()
      return
    }
    const breeder = await prisma.breeder.findUnique({
      where: { id },
      select: { slug: true, status: true },
    })
    if (!breeder || !breeder.slug) {
      res.status(404).end()
      return
    }
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.redirect(301, `/criador/${breeder.slug}`)
  }),
)

sitemapRouter.get(
  '/__redirect/service/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isFinite(id) || id <= 0) {
      res.status(404).end()
      return
    }
    const service = await prisma.service.findUnique({
      where: { id },
      select: { slug: true },
    })
    if (!service || !service.slug) {
      res.status(404).end()
      return
    }
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.redirect(301, `/servicos/${service.slug}`)
  }),
)

interface SitemapAlternate {
  hreflang: string
  href: string
}

interface SitemapEntry {
  loc: string
  lastmod?: string
  /** hreflang alternates (`xhtml:link`) — PT, EN e x-default. */
  alternates?: SitemapAlternate[]
}

/**
 * `<lastmod>` das páginas estáticas (home, pesquisar, simulador, FAQ, legais,
 * pedir-serviço). SEO-17: NÃO é `now` — um timestamp renovado a cada cache
 * diz ao Google que todas as páginas mudaram a cada 5 min e dilui o sinal.
 * É uma data fixa e coerente com o conteúdo estático; actualizar aqui quando
 * a copy/estrutura das páginas estáticas mudar de forma material.
 * (Os artigos do blog usam a `date` real, criadores/serviços o `updatedAt`,
 * as landings o `updatedAt` mais recente dos serviços que as compõem.)
 */
export const STATIC_PAGES_LASTMOD = '2026-12-25'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function renderSitemap(entries: SitemapEntry[]): string {
  const urls = entries
    .map((e) => {
      const parts = [`    <loc>${escapeXml(e.loc)}</loc>`]
      for (const alt of e.alternates ?? []) {
        parts.push(
          `    <xhtml:link rel="alternate" hreflang="${escapeXml(alt.hreflang)}" href="${escapeXml(alt.href)}"/>`,
        )
      }
      if (e.lastmod) parts.push(`    <lastmod>${e.lastmod}</lastmod>`)
      return `  <url>\n${parts.join('\n')}\n  </url>`
    })
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`
}

interface SitemapPageMeta {
  lastmod?: string
}

interface PairedPage extends SitemapPageMeta {
  /** Caminho PT (com query string, se aplicável) relativo à origem. */
  ptPath: string
  /** Caminho EN equivalente. */
  enPath: string
}

/**
 * Emite duas entradas `<url>` (PT e EN) para a mesma página lógica, cada uma
 * com os `<xhtml:link rel="alternate">` pt-PT, en e x-default (→ PT).
 */
function pairedEntries(siteUrl: string, page: PairedPage): SitemapEntry[] {
  const ptLoc = `${siteUrl}${page.ptPath}`
  const enLoc = `${siteUrl}${page.enPath}`
  const alternates: SitemapAlternate[] = [
    { hreflang: 'pt-PT', href: ptLoc },
    { hreflang: 'en', href: enLoc },
    { hreflang: 'x-default', href: ptLoc },
  ]
  const meta: SitemapPageMeta = {
    lastmod: page.lastmod,
  }
  return [
    { loc: ptLoc, alternates, ...meta },
    { loc: enLoc, alternates, ...meta },
  ]
}

/*
 * SEC-04: a sitemap é read-only e muda pouco (criadores VERIFIED e serviços
 * ACTIVE), mas cada pedido fazia 2 `findMany` com `take: 10000` e a rota está
 * isenta de rate limit — um crawler a pedir `/sitemap.xml` em ciclo forçava
 * dois full scans à DB por pedido. O XML passa a ser servido por
 * `cacheGetOrSet` (Redis quando disponível, Map in-process caso contrário).
 *
 * - A chave inclui a origem canónica (`getPublicBaseUrl()`): o mesmo processo
 *   pode servir hosts diferentes e o XML de um host nunca pode ser servido a
 *   outro (a sitemap anuncia sempre o host que a serve — PATA-BUG-7).
 * - O TTL é a invalidação: conteúdo novo (criador verificado, serviço activo)
 *   aparece em ≤5 min. O Redis sobrevive a restarts, por isso não há
 *   invalidação no boot a contar com isso.
 * - Os `<lastmod>` das entradas estáticas são o instante em que o XML foi
 *   gerado: dentro de uma janela de cache ficam até 5 min "atrasados", o que
 *   é irrelevante para o crawl.
 * - `Cache-Control: public, max-age=3600` mantém-se inalterado — é para o
 *   browser/proxy à frente, não substitui este cache (que é o que poupa a DB).
 * - Se o `loader` falhar, `cacheGetOrSet` propaga o erro e nada fica em cache
 *   (sem cache negativo): o próximo pedido volta a tentar.
 */
const SITEMAP_CACHE_TTL_MS = 5 * 60 * 1000

function sitemapCacheKey(siteUrl: string): string {
  return `sitemap:xml:v2:${siteUrl}`
}

async function buildSitemapXml(siteUrl: string): Promise<string> {
  // SEO-17: `lastmod` real por tipo de página; sem `changefreq`/`priority`
  // (o Google ignora-os desde 2023 e o ruído só esconde o sinal útil).
  // `/feedback` saiu da sitemap (SEO-18g: noindex por decisão de produto).
  const staticPages: PairedPage[] = [
    { ptPath: '/', enPath: '/en', lastmod: STATIC_PAGES_LASTMOD },
    { ptPath: '/pesquisar', enPath: '/en/search', lastmod: STATIC_PAGES_LASTMOD },
    {
      ptPath: '/pesquisar?tipo=servicos',
      enPath: '/en/search?tipo=servicos',
      lastmod: STATIC_PAGES_LASTMOD,
    },
    {
      ptPath: '/simulador-raca',
      enPath: '/en/breed-simulator',
      lastmod: STATIC_PAGES_LASTMOD,
    },
    { ptPath: '/perguntas-frequentes', enPath: '/en/faq', lastmod: STATIC_PAGES_LASTMOD },
    { ptPath: '/sobre', enPath: '/en/about', lastmod: STATIC_PAGES_LASTMOD },
    { ptPath: '/termos', enPath: '/en/terms', lastmod: STATIC_PAGES_LASTMOD },
    {
      ptPath: '/politica-privacidade',
      enPath: '/en/privacy',
      lastmod: STATIC_PAGES_LASTMOD,
    },
    {
      ptPath: '/termos-pagamento',
      enPath: '/en/payment-terms',
      lastmod: STATIC_PAGES_LASTMOD,
    },
    {
      ptPath: '/pedir-servico',
      enPath: '/en/request-service',
      lastmod: STATIC_PAGES_LASTMOD,
    },
  ]
  const staticEntries: SitemapEntry[] = staticPages.flatMap((p) => pairedEntries(siteUrl, p))

  const [breeders, services] = await Promise.all([
    prisma.breeder.findMany({
      // Apenas criadores VERIFIED cujo utilizador esta activo e nao
      // suspenso. Sem este filtro, o sitemap incluia perfis que
      // depois devolvem 404 em /criador/:slug — Google penaliza
      // sitemaps com soft-404s (descredibiliza o sitemap inteiro)
      // e, do lado UX, o utilizador clica num resultado SERP que
      // nao existe. Coerente com getBreederById que ja exclui estes.
      where: {
        status: 'VERIFIED',
        user: { isActive: true, suspendedAt: null },
      },
      select: { id: true, slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 10000,
    }),
    prisma.service.findMany({
      // Idem para servicos: ACTIVE + provider activo nao-suspenso.
      // Coerente com publicServicePublicSelect's where filter em
      // services.controller.ts.
      where: {
        status: 'ACTIVE',
        provider: { isActive: true, suspendedAt: null },
      },
      select: {
        id: true,
        slug: true,
        updatedAt: true,
        // Categoria + localização para derivar as landings SEO
        // `/servicos/<cat>/<dist>[/<mun>]` sem queries extra.
        category: { select: { nameSlug: true, isActive: true } },
        district: { select: { namePt: true } },
        municipality: { select: { namePt: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 10000,
    }),
  ])

  // Preferimos slug quando existe; fallback para id durante o
  // período de backfill. Quando o backfill estiver completo, todos
  // têm slug e o fallback nunca é exercido.
  const breederEntries: SitemapEntry[] = breeders.flatMap((b) =>
    pairedEntries(siteUrl, {
      ptPath: `/criador/${b.slug ?? b.id}`,
      enPath: `/en/breeder/${b.slug ?? b.id}`,
      lastmod: b.updatedAt.toISOString(),
    }),
  )

  const serviceEntries: SitemapEntry[] = services.flatMap((s) =>
    pairedEntries(siteUrl, {
      ptPath: `/servicos/${s.slug ?? s.id}`,
      enPath: `/en/services/${s.slug ?? s.id}`,
      lastmod: s.updatedAt.toISOString(),
    }),
  )

  // Landings SEO serviço × localização: SÓ combinações com ≥1 serviço
  // ACTIVE (de provider activo/não suspenso — o `where` acima) e categoria
  // activa. Uma combinação vazia devolve 200 com estado vazio + noindex,
  // logo nunca pode ser anunciada na sitemap (soft-404).
  // SEO-17: `lastmod` = `updatedAt` mais recente dos serviços que compõem a
  // landing (data real, não o instante da geração do XML).
  const landingDistrictLoc = new Map<string, PairedPage>()
  const landingMunicipalityLoc = new Map<string, PairedPage>()
  const bumpLastmod = (page: PairedPage, candidate: Date) => {
    const iso = candidate.toISOString()
    if (!page.lastmod || iso > page.lastmod) page.lastmod = iso
  }
  for (const s of services) {
    if (!s.category?.isActive || !s.district?.namePt || !s.municipality?.namePt) continue
    const categorySlug = s.category.nameSlug
    const districtSlug = slugify(s.district.namePt)
    const municipalitySlug = slugify(s.municipality.namePt)
    if (!categorySlug || !districtSlug || !municipalitySlug) continue

    const districtPath = `/servicos/${categorySlug}/${districtSlug}`
    let districtPage = landingDistrictLoc.get(districtPath)
    if (!districtPage) {
      districtPage = {
        ptPath: districtPath,
        enPath: `/en/services/${categorySlug}/${districtSlug}`,
        lastmod: s.updatedAt.toISOString(),
      }
      landingDistrictLoc.set(districtPath, districtPage)
    } else {
      bumpLastmod(districtPage, s.updatedAt)
    }
    const municipalityPath = `${districtPath}/${municipalitySlug}`
    let municipalityPage = landingMunicipalityLoc.get(municipalityPath)
    if (!municipalityPage) {
      municipalityPage = {
        ptPath: municipalityPath,
        enPath: `/en/services/${categorySlug}/${districtSlug}/${municipalitySlug}`,
        lastmod: s.updatedAt.toISOString(),
      }
      landingMunicipalityLoc.set(municipalityPath, municipalityPage)
    } else {
      bumpLastmod(municipalityPage, s.updatedAt)
    }
  }
  const landingEntries: SitemapEntry[] = [
    ...[...landingDistrictLoc.values()],
    ...[...landingMunicipalityLoc.values()],
  ].flatMap((p) => pairedEntries(siteUrl, p))

  // Blog: conteúdo Markdown versionado no repo (mesmo parser do módulo blog).
  // Uma falha a ler o conteúdo nunca pode partir a sitemap inteira.
  let blogPosts: BlogPost[] = []
  try {
    blogPosts = await getPublishedPosts()
  } catch (err) {
    console.error('[sitemap] erro a ler posts do blog:', err)
  }

  // Índice do blog: `lastmod` = data do artigo publicado mais recente (ou a
  // data fixa das estáticas se não houver artigos). Nunca `now`.
  const blogIndexLastmod = blogPosts.reduce(
    (latest, post) => (post.date > latest ? post.date : latest),
    STATIC_PAGES_LASTMOD,
  )
  const blogIndexEntries: SitemapEntry[] = pairedEntries(siteUrl, {
    ptPath: '/blog',
    enPath: '/en/blog',
    lastmod: blogIndexLastmod,
  })

  // Agrupa em pares de tradução (`translationOf` ou fallback same-slug): um
  // par PT+EN emite as duas entradas com alternates (pt-PT/en/x-default) a
  // apontar para os slugs reais; um artigo sem par é emitido só no seu
  // idioma, com alternate self.
  const blogEntries: SitemapEntry[] = resolveBlogPairs(blogPosts).flatMap((pair) => {
    if (pair.pt && pair.en) {
      const lastmod = pair.pt.date >= pair.en.date ? pair.pt.date : pair.en.date
      return pairedEntries(siteUrl, {
        ptPath: `/blog/${pair.pt.slug}`,
        enPath: `/en/blog/${pair.en.slug}`,
        lastmod,
      })
    }
    const post = pair.pt ?? pair.en!
    const loc =
      post.lang === 'en' ? `${siteUrl}/en/blog/${post.slug}` : `${siteUrl}/blog/${post.slug}`
    return [
      {
        loc,
        lastmod: post.date,
        alternates: [{ hreflang: post.lang === 'en' ? 'en' : 'pt-PT', href: loc }],
      },
    ]
  })

  return renderSitemap([
    ...staticEntries,
    ...blogIndexEntries,
    ...blogEntries,
    ...breederEntries,
    ...serviceEntries,
    ...landingEntries,
  ])
}

sitemapRouter.get(
  '/sitemap.xml',
  asyncHandler(async (_req, res) => {
    try {
      const siteUrl = getPublicBaseUrl()

      const xml = await cacheGetOrSet(sitemapCacheKey(siteUrl), SITEMAP_CACHE_TTL_MS, () =>
        buildSitemapXml(siteUrl),
      )

      res.setHeader('Content-Type', 'application/xml; charset=utf-8')
      res.setHeader('Cache-Control', 'public, max-age=3600')
      res.send(xml)
    } catch (err) {
      console.error('[sitemap] erro a gerar sitemap:', err)
      res.status(500).type('text/plain').send('Erro a gerar sitemap')
    }
  }),
)
