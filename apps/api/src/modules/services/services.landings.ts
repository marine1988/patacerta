// ============================================
// PataCerta — SEO Landing Pages Controller
// ============================================
//
// Páginas de aterragem programáticas `serviço × localização`:
//   GET /api/services/landings/:categorySlug/:districtSlug
//   GET /api/services/landings/:categorySlug/:districtSlug/:municipalitySlug
//
// Uma landing só existe para categoria ACTIVA e distrito/município
// existentes; serviços listados são apenas ACTIVE de providers activos e
// não suspensos (mesmo critério de `listServices`). A categoria resolve-se
// por `ServiceCategory.nameSlug`; distrito/município por `slugify(namePt)`
// — a MESMA função (`@patacerta/shared`) que a sitemap e a Web usam para
// construir os paths, senão os links internos apontam para 404.
//
// Combinações existentes mas sem serviços devolvem 200 com `services: []`:
// a página mostra estado vazio + `noindex` (nunca é linkada na sitemap).

import { prisma } from '../../lib/prisma.js'
import { asyncHandler } from '../../lib/helpers.js'
import { AppError } from '../../middleware/error-handler.js'
import { slugify } from '../../lib/slugify.js'
import { Prisma } from '@prisma/client'
import { maskServiceCoords, publicServicePublicSelect } from './services.controller.js'

/** Máximo de cards devolvidos numa landing (o total real vai em `total`). */
const LANDING_SERVICES_LIMIT = 60

/** Mesmo filtro público de `listServices`/`getServiceById`. */
const ACTIVE_SERVICE_WHERE = {
  status: 'ACTIVE',
  provider: { isActive: true, suspendedAt: null },
} satisfies Prisma.ServiceWhereInput

function landingNotFound(): AppError {
  return new AppError(404, 'Página não encontrada', 'LANDING_NOT_FOUND')
}

interface CountRow {
  _count?: { _all?: number } | number
}

function countOf(row: CountRow): number {
  if (typeof row._count === 'number') return row._count
  return row._count?._all ?? 0
}

interface OtherLocation {
  name: string
  districtSlug: string
  municipalitySlug: string | null
  count: number
}

interface OtherCategory {
  nameSlug: string
  namePt: string
  count: number
}

export const getServiceLanding = asyncHandler(async (req, res) => {
  const categorySlug = String(req.params.categorySlug ?? '')
    .trim()
    .toLowerCase()
  const districtSlug = String(req.params.districtSlug ?? '')
    .trim()
    .toLowerCase()
  const municipalitySlugParam = req.params.municipalitySlug
    ? String(req.params.municipalitySlug).trim().toLowerCase()
    : null

  // 1) Categoria activa por `nameSlug` (inactivas ou desconhecidas → 404).
  const category = await prisma.serviceCategory.findUnique({
    where: { nameSlug: categorySlug },
    select: { id: true, nameSlug: true, namePt: true, isActive: true },
  })
  if (!category || !category.isActive) throw landingNotFound()

  // 2) Distrito/município por slug do nome. Listas pequenas (20 distritos,
  //    ~80 municípios) — mais simples e robusto do que manter colunas slug
  //    aditivas que teriam de ser backfilled em stage/produção.
  const [districts, activeCategories] = await Promise.all([
    prisma.district.findMany({ select: { id: true, namePt: true } }),
    prisma.serviceCategory.findMany({
      where: { isActive: true },
      select: { id: true, nameSlug: true, namePt: true },
    }),
  ])

  const districtRow = districts.find((d) => slugify(d.namePt) === districtSlug)
  if (!districtRow) throw landingNotFound()
  const district = {
    id: districtRow.id,
    namePt: districtRow.namePt,
    slug: slugify(districtRow.namePt),
  }

  let municipality: { id: number; namePt: string; slug: string } | null = null
  let districtMunicipalities: Array<{ id: number; namePt: string }> | null = null
  if (municipalitySlugParam) {
    districtMunicipalities = await prisma.municipality.findMany({
      where: { districtId: district.id },
      orderBy: { namePt: 'asc' },
      select: { id: true, namePt: true },
    })
    const mRow = districtMunicipalities.find((m) => slugify(m.namePt) === municipalitySlugParam)
    if (!mRow) throw landingNotFound()
    municipality = { id: mRow.id, namePt: mRow.namePt, slug: slugify(mRow.namePt) }
  }

  const scopeWhere: Prisma.ServiceWhereInput = {
    ...ACTIVE_SERVICE_WHERE,
    categoryId: category.id,
    districtId: district.id,
    ...(municipality ? { municipalityId: municipality.id } : {}),
  }

  const [rowsRaw, total, categoryGroups, locationGroups] = await Promise.all([
    prisma.service.findMany({
      where: scopeWhere,
      orderBy: { publishedAt: 'desc' },
      take: LANDING_SERVICES_LIMIT,
      select: publicServicePublicSelect(),
    }),
    prisma.service.count({ where: scopeWhere }),
    prisma.service.groupBy({
      by: ['categoryId'],
      where: {
        ...ACTIVE_SERVICE_WHERE,
        districtId: district.id,
        ...(municipality ? { municipalityId: municipality.id } : {}),
      },
      _count: { _all: true },
    }),
    municipality
      ? prisma.service.groupBy({
          by: ['municipalityId'],
          where: { ...ACTIVE_SERVICE_WHERE, categoryId: category.id, districtId: district.id },
          _count: { _all: true },
        })
      : prisma.service.groupBy({
          by: ['districtId'],
          where: { ...ACTIVE_SERVICE_WHERE, categoryId: category.id },
          _count: { _all: true },
        }),
  ])

  // Melhor avaliação primeiro, sem rating no fim; empate → publicação mais
  // recente. Feito em JS porque `avgRating` é nullable (DESC no Postgres
  // punha os NULL primeiro).
  const services = rowsRaw
    .map((r) => maskServiceCoords(r))
    .sort((a, b) => {
      const ra = a.avgRating != null ? Number(a.avgRating) : -1
      const rb = b.avgRating != null ? Number(b.avgRating) : -1
      if (rb !== ra) return rb - ra
      const ta = new Date(a.publishedAt ?? a.createdAt).getTime()
      const tb = new Date(b.publishedAt ?? b.createdAt).getTime()
      return tb - ta
    })

  // ── Outras localizações da mesma categoria com serviços ─────────────
  const otherLocations: OtherLocation[] = []
  if (municipality) {
    const names = new Map((districtMunicipalities ?? []).map((m) => [m.id, m.namePt]))
    for (const row of locationGroups as Array<CountRow & { municipalityId?: number }>) {
      if (row.municipalityId == null || row.municipalityId === municipality.id) continue
      const namePt = names.get(row.municipalityId)
      if (!namePt) continue
      otherLocations.push({
        name: namePt,
        districtSlug: district.slug,
        municipalitySlug: slugify(namePt),
        count: countOf(row),
      })
    }
  } else {
    const names = new Map(districts.map((d) => [d.id, d.namePt]))
    for (const row of locationGroups as Array<CountRow & { districtId?: number }>) {
      if (row.districtId == null || row.districtId === district.id) continue
      const namePt = names.get(row.districtId)
      if (!namePt) continue
      otherLocations.push({
        name: namePt,
        districtSlug: slugify(namePt),
        municipalitySlug: null,
        count: countOf(row),
      })
    }
  }
  otherLocations.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt'))

  // ── Outras categorias activas com serviços no mesmo local ────────────
  const categoryById = new Map(activeCategories.map((c) => [c.id, c]))
  const otherCategories: OtherCategory[] = []
  for (const row of categoryGroups as Array<CountRow & { categoryId?: number }>) {
    if (row.categoryId == null || row.categoryId === category.id) continue
    const cat = categoryById.get(row.categoryId)
    if (!cat) continue
    otherCategories.push({
      nameSlug: cat.nameSlug,
      namePt: cat.namePt,
      count: countOf(row),
    })
  }
  otherCategories.sort((a, b) => b.count - a.count || a.namePt.localeCompare(b.namePt, 'pt'))

  res.set('Cache-Control', 'public, max-age=300')
  res.json({
    category: { id: category.id, nameSlug: category.nameSlug, namePt: category.namePt },
    district,
    municipality,
    services,
    total,
    otherLocations,
    otherCategories,
  })
})
