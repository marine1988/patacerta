// ============================================
// PataCerta — SEO Landing Pages Controller Tests
// ============================================
//
// Cobre o contrato de `GET /api/services/landings/:categorySlug/:districtSlug[/:municipalitySlug]`:
//   - resolve categoria por `nameSlug` (só ACTIVA), distrito/município por
//     `slugify(namePt)` (Évora → evora, Guimarães → guimaraes);
//   - categoria/distrito/município desconhecidos → 404 LANDING_NOT_FOUND;
//   - combinação válida sem serviços → 200 com `services: []` (a página
//     mostra estado vazio + noindex);
//   - serviços ordenados por rating desc (nulls por último);
//   - `otherLocations` (mesma categoria, com serviços) e `otherCategories`
//     (mesmo local, activas, com serviços) alimentam os links internos.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request, Response, NextFunction } from 'express'

const serviceCategoryFindUnique = vi.fn()
const serviceCategoryFindMany = vi.fn()
const districtFindMany = vi.fn()
const municipalityFindMany = vi.fn()
const serviceFindMany = vi.fn()
const serviceCount = vi.fn()
const serviceGroupBy = vi.fn()

vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    serviceCategory: {
      findUnique: (...args: unknown[]) => serviceCategoryFindUnique(...args),
      findMany: (...args: unknown[]) => serviceCategoryFindMany(...args),
    },
    district: { findMany: (...args: unknown[]) => districtFindMany(...args) },
    municipality: { findMany: (...args: unknown[]) => municipalityFindMany(...args) },
    service: {
      findMany: (...args: unknown[]) => serviceFindMany(...args),
      count: (...args: unknown[]) => serviceCount(...args),
      groupBy: (...args: unknown[]) => serviceGroupBy(...args),
    },
  },
}))

import { getServiceLanding } from './services.landings.js'

// ─── Fixtures ────────────────────────────────────────────────────────

const CATEGORIES = [
  { id: 1, nameSlug: 'passeio', namePt: 'Passeio de Cães' },
  { id: 2, nameSlug: 'pet-sitting', namePt: 'Pet Sitting' },
]
const CATEGORY_PASSEIO = { id: 1, nameSlug: 'passeio', namePt: 'Passeio de Cães', isActive: true }
const CATEGORY_INACTIVE = {
  id: 9,
  nameSlug: 'veterinario',
  namePt: 'Veterinário',
  isActive: false,
}

const DISTRICTS = [
  { id: 11, namePt: 'Lisboa' },
  { id: 13, namePt: 'Porto' },
  { id: 7, namePt: 'Évora' },
]
const MUNICIPALITIES_LISBOA = [
  { id: 1101, namePt: 'Lisboa' },
  { id: 1102, namePt: 'Sintra' },
  { id: 1103, namePt: 'Cascais' },
]
const MUNICIPALITIES_BRAGA = [
  { id: 301, namePt: 'Braga' },
  { id: 302, namePt: 'Guimarães' },
]

function serviceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    slug: 'passeios-diarios',
    title: 'Passeios diários',
    description: 'Passeios ao fim do dia.',
    priceCents: 1500,
    priceUnit: 'PER_WALK',
    currency: 'EUR',
    districtId: 11,
    municipalityId: 1101,
    latitude: 38.722252,
    longitude: -9.139337,
    serviceRadiusKm: 10,
    website: null,
    phone: null,
    avgRating: 4.5,
    reviewCount: 3,
    publishedAt: new Date('2026-01-02T00:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    photos: [],
    category: { id: 1, nameSlug: 'passeio', namePt: 'Passeio de Cães' },
    district: { id: 11, namePt: 'Lisboa' },
    municipality: { id: 1101, namePt: 'Lisboa' },
    coverageAreas: [],
    provider: { id: 5, firstName: 'Ana', lastName: 'Silva', avatarUrl: null },
    providerId: 5,
    categoryId: 1,
    ...overrides,
  }
}

function makeRes() {
  const res = {
    set: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  }
  return res as unknown as Response & {
    set: ReturnType<typeof vi.fn>
    json: ReturnType<typeof vi.fn>
  }
}

async function invoke(params: Record<string, string>) {
  const req = { params } as unknown as Request
  const res = makeRes()
  const next = vi.fn()
  ;(getServiceLanding as unknown as (r: Request, s: Response, n: NextFunction) => void)(
    req,
    res,
    next,
  )
  for (let i = 0; i < 100; i++) {
    if (res.json.mock.calls.length > 0 || next.mock.calls.length > 0) break
    await new Promise((r) => setImmediate(r))
  }
  return { res, next }
}

beforeEach(() => {
  vi.clearAllMocks()
  serviceCategoryFindUnique.mockResolvedValue(CATEGORY_PASSEIO)
  serviceCategoryFindMany.mockResolvedValue(CATEGORIES)
  districtFindMany.mockResolvedValue(DISTRICTS)
  municipalityFindMany.mockResolvedValue(MUNICIPALITIES_LISBOA)
  serviceFindMany.mockResolvedValue([serviceRow()])
  serviceCount.mockResolvedValue(1)
  serviceGroupBy.mockImplementation((args: { by: string[] }) => {
    if (args.by[0] === 'categoryId') {
      return Promise.resolve([
        { _count: { _all: 2 }, categoryId: 1 },
        { _count: { _all: 1 }, categoryId: 2 },
      ])
    }
    if (args.by[0] === 'districtId') {
      return Promise.resolve([
        { _count: { _all: 2 }, districtId: 11 },
        { _count: { _all: 3 }, districtId: 13 },
      ])
    }
    return Promise.resolve([
      { _count: { _all: 1 }, municipalityId: 1101 },
      { _count: { _all: 2 }, municipalityId: 1102 },
    ])
  })
})

// ─── Resolução categoria/localização ─────────────────────────────────

describe('getServiceLanding — resolução', () => {
  it('resolve categoria, distrito e município por slug (acentos normalizados)', async () => {
    municipalityFindMany.mockResolvedValue(MUNICIPALITIES_BRAGA)
    districtFindMany.mockResolvedValue([{ id: 3, namePt: 'Braga' }])
    serviceFindMany.mockResolvedValue([
      serviceRow({
        districtId: 3,
        municipalityId: 302,
        district: { id: 3, namePt: 'Braga' },
        municipality: { id: 302, namePt: 'Guimarães' },
      }),
    ])
    serviceGroupBy.mockResolvedValue([{ _count: { _all: 1 }, municipalityId: 302 }])

    const { res, next } = await invoke({
      categorySlug: 'passeio',
      districtSlug: 'braga',
      municipalitySlug: 'guimaraes',
    })

    expect(next).not.toHaveBeenCalled()
    const payload = res.json.mock.calls[0]![0] as {
      district: { id: number; namePt: string; slug: string }
      municipality: { id: number; namePt: string; slug: string }
      services: unknown[]
    }
    expect(payload.district).toEqual({ id: 3, namePt: 'Braga', slug: 'braga' })
    expect(payload.municipality).toEqual({ id: 302, namePt: 'Guimarães', slug: 'guimaraes' })
    expect(payload.services).toHaveLength(1)
  })

  it('responde 404 LANDING_NOT_FOUND para categoria desconhecida', async () => {
    serviceCategoryFindUnique.mockResolvedValue(null)
    const { next } = await invoke({ categorySlug: 'nao-existe', districtSlug: 'lisboa' })
    expect(next).toHaveBeenCalledTimes(1)
    const err = next.mock.calls[0]![0] as { statusCode: number; code?: string }
    expect(err.statusCode).toBe(404)
    expect(err.code).toBe('LANDING_NOT_FOUND')
  })

  it('responde 404 para categoria inactiva (veterinario)', async () => {
    serviceCategoryFindUnique.mockResolvedValue(CATEGORY_INACTIVE)
    const { next } = await invoke({ categorySlug: 'veterinario', districtSlug: 'lisboa' })
    expect((next.mock.calls[0]![0] as { statusCode: number }).statusCode).toBe(404)
    expect(serviceFindMany).not.toHaveBeenCalled()
  })

  it('responde 404 para distrito desconhecido', async () => {
    const { next } = await invoke({ categorySlug: 'passeio', districtSlug: 'distrito-x' })
    expect((next.mock.calls[0]![0] as { statusCode: number }).statusCode).toBe(404)
    expect(serviceFindMany).not.toHaveBeenCalled()
  })

  it('responde 404 para município que não pertence ao distrito', async () => {
    const { next } = await invoke({
      categorySlug: 'passeio',
      districtSlug: 'lisboa',
      municipalitySlug: 'guimaraes',
    })
    expect((next.mock.calls[0]![0] as { statusCode: number }).statusCode).toBe(404)
    expect(serviceFindMany).not.toHaveBeenCalled()
  })
})

// ─── Conteúdo da landing ─────────────────────────────────────────────

describe('getServiceLanding — conteúdo', () => {
  it('lista serviços ACTIVE do âmbito, ordenados por rating desc com null no fim', async () => {
    serviceFindMany.mockResolvedValue([
      serviceRow({ id: 1, avgRating: null, title: 'Sem rating' }),
      serviceRow({ id: 2, avgRating: 4.2, title: 'Medio' }),
      serviceRow({ id: 3, avgRating: 4.9, title: 'Top' }),
    ])
    serviceCount.mockResolvedValue(3)

    const { res, next } = await invoke({ categorySlug: 'passeio', districtSlug: 'lisboa' })

    expect(next).not.toHaveBeenCalled()
    const payload = res.json.mock.calls[0]![0] as {
      total: number
      services: Array<{ id: number; title: string }>
    }
    expect(payload.total).toBe(3)
    expect(payload.services.map((s) => s.title)).toEqual(['Top', 'Medio', 'Sem rating'])

    // Query filtrada por categoria + distrito e só ACTIVE/provider activo.
    const findManyArg = serviceFindMany.mock.calls[0]![0] as {
      where: {
        status: string
        categoryId: number
        districtId: number
        municipalityId?: number
        provider: { isActive: boolean; suspendedAt: null }
      }
    }
    expect(findManyArg.where.status).toBe('ACTIVE')
    expect(findManyArg.where.categoryId).toBe(1)
    expect(findManyArg.where.districtId).toBe(11)
    expect(findManyArg.where.municipalityId).toBeUndefined()
    expect(findManyArg.where.provider).toEqual({ isActive: true, suspendedAt: null })
  })

  it('devolve outras localizações (mesma categoria, com serviços) e outras categorias no local', async () => {
    const { res } = await invoke({ categorySlug: 'passeio', districtSlug: 'lisboa' })
    const payload = res.json.mock.calls[0]![0] as {
      otherLocations: Array<{
        name: string
        districtSlug: string
        municipalitySlug: string | null
        count: number
      }>
      otherCategories: Array<{ nameSlug: string; namePt: string; count: number }>
    }

    // Lisboa é a localização actual → excluída; Porto fica.
    expect(payload.otherLocations).toEqual([
      { name: 'Porto', districtSlug: 'porto', municipalitySlug: null, count: 3 },
    ])
    expect(payload.otherCategories).toEqual([
      { nameSlug: 'pet-sitting', namePt: 'Pet Sitting', count: 1 },
    ])
  })

  it('no município, outras localizações são os concelhos irmãos com serviços', async () => {
    const { res } = await invoke({
      categorySlug: 'passeio',
      districtSlug: 'lisboa',
      municipalitySlug: 'lisboa',
    })
    const payload = res.json.mock.calls[0]![0] as {
      municipality: { slug: string }
      otherLocations: Array<{ name: string; districtSlug: string; municipalitySlug: string }>
      otherCategories: unknown[]
    }
    expect(payload.municipality.slug).toBe('lisboa')
    expect(payload.otherLocations).toEqual([
      { name: 'Sintra', districtSlug: 'lisboa', municipalitySlug: 'sintra', count: 2 },
    ])
    // No município o scope das outras categorias inclui municipalityId.
    const groupByArg = serviceGroupBy.mock.calls[0]![0] as {
      where: { municipalityId?: number; districtId: number }
    }
    expect(groupByArg.where.municipalityId).toBe(1101)
    expect(groupByArg.where.districtId).toBe(11)
  })

  it('combinação válida sem serviços → 200 com lista vazia e total 0', async () => {
    serviceFindMany.mockResolvedValue([])
    serviceCount.mockResolvedValue(0)
    serviceGroupBy.mockResolvedValue([])

    const { res, next } = await invoke({ categorySlug: 'passeio', districtSlug: 'evora' })

    expect(next).not.toHaveBeenCalled()
    const payload = res.json.mock.calls[0]![0] as {
      services: unknown[]
      total: number
      district: { slug: string }
      otherLocations: unknown[]
      otherCategories: unknown[]
    }
    expect(payload.services).toEqual([])
    expect(payload.total).toBe(0)
    expect(payload.district.slug).toBe('evora')
    expect(payload.otherLocations).toEqual([])
    expect(payload.otherCategories).toEqual([])
  })

  it('define Cache-Control público curto', async () => {
    const { res } = await invoke({ categorySlug: 'passeio', districtSlug: 'lisboa' })
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'public, max-age=300')
  })
})
