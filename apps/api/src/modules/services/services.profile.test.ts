// ============================================
// PataCerta — Service Profile Tests (idiomas, comodidades, serviços oferecidos)
// ============================================
//
// Cobre o perfil enriquecido do serviço (paridade Dogggo):
//   1. Zod/allowlists partilhadas: valores válidos aceites; códigos fora da
//      allowlist, duplicados e `maxDogs` fora de 1..20 rejeitados.
//   2. `listServices` aplica `language`/`amenity`/`offered` como `has` sobre
//      os arrays, combinados com os filtros existentes.
//   3. `getServiceById` devolve os campos novos e selecciona-os.
//   4. `createService`/`updateService` persistem os campos; no PATCH
//      `maxDogs: null` limpa e omitir não toca.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Request, Response, NextFunction } from 'express'
import {
  createServiceSchema,
  listServicesQuerySchema,
  updateServiceSchema,
} from '@patacerta/shared'

const h = vi.hoisted(() => ({
  serviceFindMany: vi.fn(),
  serviceCount: vi.fn(),
  serviceFindFirst: vi.fn(),
  serviceFindUnique: vi.fn(),
  serviceCreate: vi.fn(),
  serviceUpdate: vi.fn(),
  serviceCategoryFindUnique: vi.fn(),
  municipalityFindUnique: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  logAudit: vi.fn(),
  geocodeService: vi.fn(),
  generateServiceSlug: vi.fn(),
  invalidateFeaturedCache: vi.fn(),
}))

vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    service: {
      findMany: (...a: unknown[]) => h.serviceFindMany(...a),
      count: (...a: unknown[]) => h.serviceCount(...a),
      findFirst: (...a: unknown[]) => h.serviceFindFirst(...a),
      findUnique: (...a: unknown[]) => h.serviceFindUnique(...a),
      create: (...a: unknown[]) => h.serviceCreate(...a),
      update: (...a: unknown[]) => h.serviceUpdate(...a),
    },
    serviceCategory: { findUnique: (...a: unknown[]) => h.serviceCategoryFindUnique(...a) },
    municipality: { findUnique: (...a: unknown[]) => h.municipalityFindUnique(...a) },
    user: {
      findUnique: (...a: unknown[]) => h.userFindUnique(...a),
      update: (...a: unknown[]) => h.userUpdate(...a),
    },
    // `syncCoverageAreas` corre sempre (mesmo com lista vazia).
    $transaction: (fn: (tx: unknown) => unknown) =>
      fn({
        serviceCoverage: { deleteMany: vi.fn(), createMany: vi.fn() },
      }),
  },
}))
vi.mock('../../lib/audit.js', () => ({ logAudit: (...a: unknown[]) => h.logAudit(...a) }))
vi.mock('../../lib/geocoding.js', () => ({
  geocodeService: (...a: unknown[]) => h.geocodeService(...a),
}))
vi.mock('../../lib/service-slug.js', () => ({
  generateServiceSlug: (...a: unknown[]) => h.generateServiceSlug(...a),
}))
vi.mock('../../lib/cache.js', () => ({
  cacheGetOrSet: vi.fn(),
  cacheGet: vi.fn(),
  cacheSet: vi.fn(),
  cacheDel: vi.fn(),
}))
vi.mock('../home/home.controller.js', () => ({
  invalidateFeaturedCache: (...a: unknown[]) => h.invalidateFeaturedCache(...a),
}))

import {
  createService,
  getServiceById,
  listServices,
  updateService,
} from './services.controller.js'

// ─── Fixtures ────────────────────────────────────────────────────────

const BASE_SERVICE_INPUT = {
  categoryId: 1,
  title: 'Passeios diários no parque',
  description:
    'Passeios diários de 45 minutos com recolha e entrega em casa, foco em socialização e exercício.',
  priceCents: 1500,
  priceUnit: 'PER_SESSION' as const,
  districtId: 11,
  municipalityId: 1101,
}

function serviceRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 10,
    slug: 'passeios-diarios-parque',
    providerId: 21,
    categoryId: 1,
    title: 'Passeios diários no parque',
    description: BASE_SERVICE_INPUT.description,
    priceCents: 1500,
    priceUnit: 'PER_SESSION',
    currency: 'EUR',
    districtId: 11,
    municipalityId: 1101,
    addressLine: null,
    latitude: 38.72,
    longitude: -9.13,
    geocodedAt: null,
    geocodeSource: null,
    serviceRadiusKm: 8,
    status: 'ACTIVE',
    website: null,
    phone: null,
    avgRating: '0',
    reviewCount: 0,
    publishedAt: new Date('2026-01-02T00:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    languages: ['pt', 'en'],
    amenities: ['casa', 'jardim'],
    servicesOffered: ['passeio_individual'],
    maxDogs: 3,
    photos: [],
    coverageAreas: [],
    category: { id: 1, nameSlug: 'passeio', namePt: 'Passeio de Cães' },
    district: { id: 11, namePt: 'Lisboa' },
    municipality: { id: 1101, namePt: 'Lisboa' },
    provider: { id: 21, firstName: 'Ana', lastName: 'Silva', avatarUrl: null },
    ...overrides,
  }
}

function makeRes() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
  }
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>
    json: ReturnType<typeof vi.fn>
  }
}

async function invoke(
  handler: (req: Request, res: Response, next: NextFunction) => void,
  req: Partial<Request>,
  res: Response,
): Promise<{ next: ReturnType<typeof vi.fn> }> {
  const next = vi.fn()
  handler(req as Request, res, next)
  const json = (res as unknown as { json: ReturnType<typeof vi.fn> }).json
  for (let i = 0; i < 100; i++) {
    if (next.mock.calls.length > 0 || json.mock.calls.length > 0) break
    await new Promise((r) => setImmediate(r))
  }
  return { next }
}

/** req mínimo com `query` já validado (o tipo Express de `query` é ParsedQs). */
function queryReq(query: unknown): Partial<Request> {
  return { query } as unknown as Partial<Request>
}

beforeEach(() => {
  vi.clearAllMocks()
  h.serviceCount.mockResolvedValue(0)
  h.serviceFindMany.mockResolvedValue([])
  h.invalidateFeaturedCache.mockResolvedValue(undefined)
})

// ─── 1. Zod / allowlists ─────────────────────────────────────────────

describe('Zod — allowlists do perfil do serviço', () => {
  it('aceita códigos válidos nas três listas e maxDogs dentro do intervalo', () => {
    const parsed = createServiceSchema.safeParse({
      ...BASE_SERVICE_INPUT,
      languages: ['pt', 'en'],
      amenities: ['casa', 'jardim', 'supervisao_24h'],
      servicesOffered: ['passeio_individual', 'estadia_noite'],
      maxDogs: 4,
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.languages).toEqual(['pt', 'en'])
      expect(parsed.data.amenities).toEqual(['casa', 'jardim', 'supervisao_24h'])
      expect(parsed.data.servicesOffered).toEqual(['passeio_individual', 'estadia_noite'])
      expect(parsed.data.maxDogs).toBe(4)
    }
  })

  it('aceita omitir o perfil e aceita maxDogs null', () => {
    expect(createServiceSchema.safeParse(BASE_SERVICE_INPUT).success).toBe(true)
    expect(createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, maxDogs: null }).success).toBe(
      true,
    )
    expect(createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, languages: [] }).success).toBe(
      true,
    )
  })

  it('rejeita códigos fora da allowlist em cada lista', () => {
    const badLang = createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, languages: ['de'] })
    expect(badLang.success).toBe(false)

    const badAmenity = createServiceSchema.safeParse({
      ...BASE_SERVICE_INPUT,
      amenities: ['piscina'],
    })
    expect(badAmenity.success).toBe(false)

    const badOffered = createServiceSchema.safeParse({
      ...BASE_SERVICE_INPUT,
      servicesOffered: ['transporte_aereo'],
    })
    expect(badOffered.success).toBe(false)
  })

  it('rejeita códigos duplicados nas listas', () => {
    const dupLang = createServiceSchema.safeParse({
      ...BASE_SERVICE_INPUT,
      languages: ['pt', 'pt'],
    })
    expect(dupLang.success).toBe(false)
    if (!dupLang.success) {
      expect(dupLang.error.issues[0]!.message).toMatch(/repita/i)
    }
    expect(
      createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, amenities: ['casa', 'casa'] }).success,
    ).toBe(false)
    expect(
      createServiceSchema.safeParse({
        ...BASE_SERVICE_INPUT,
        servicesOffered: ['passeio_grupo', 'passeio_grupo'],
      }).success,
    ).toBe(false)
  })

  it('rejeita maxDogs fora de 1..20 ou não inteiro', () => {
    expect(createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, maxDogs: 0 }).success).toBe(false)
    expect(createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, maxDogs: 21 }).success).toBe(
      false,
    )
    expect(createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, maxDogs: 1.5 }).success).toBe(
      false,
    )
    expect(createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, maxDogs: 1 }).success).toBe(true)
    expect(createServiceSchema.safeParse({ ...BASE_SERVICE_INPUT, maxDogs: 20 }).success).toBe(true)
  })

  it('updateServiceSchema (partial) aceita um único campo do perfil', () => {
    const parsed = updateServiceSchema.safeParse({ languages: ['fr'] })
    expect(parsed.success).toBe(true)
    if (parsed.success) expect(parsed.data).toEqual({ languages: ['fr'] })
    expect(updateServiceSchema.safeParse({ maxDogs: null }).success).toBe(true)
    expect(updateServiceSchema.safeParse({ amenities: ['invalido'] }).success).toBe(false)
  })

  it('listServicesQuerySchema aceita filtros válidos e rejeita inválidos', () => {
    const ok = listServicesQuerySchema.safeParse({
      language: 'pt',
      amenity: 'jardim',
      offered: 'passeio_grupo',
      categoryId: '1',
      priceMin: '1000',
      sort: 'price_asc',
    })
    expect(ok.success).toBe(true)
    if (ok.success) {
      expect(ok.data.language).toBe('pt')
      expect(ok.data.amenity).toBe('jardim')
      expect(ok.data.offered).toBe('passeio_grupo')
      expect(ok.data.categoryId).toBe(1)
      expect(ok.data.priceMin).toBe(1000)
      expect(ok.data.page).toBe(1)
      expect(ok.data.limit).toBe(20)
    }

    expect(listServicesQuerySchema.safeParse({ language: 'de' }).success).toBe(false)
    expect(listServicesQuerySchema.safeParse({ amenity: 'piscina' }).success).toBe(false)
    expect(listServicesQuerySchema.safeParse({ offered: 'entrega' }).success).toBe(false)
  })

  it('listServicesQuerySchema aceita o conjunto vazio (sem filtros de perfil)', () => {
    const parsed = listServicesQuerySchema.safeParse({})
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.language).toBeUndefined()
      expect(parsed.data.amenity).toBeUndefined()
      expect(parsed.data.offered).toBeUndefined()
    }
  })
})

// ─── 2. listServices ─────────────────────────────────────────────────

describe('listServices — filtros de perfil', () => {
  it('aplica language/amenity/offered como has e combina com os existentes', async () => {
    const query = listServicesQuerySchema.parse({
      language: 'en',
      amenity: 'jardim',
      offered: 'passeio_grupo',
      categoryId: '1',
      districtId: '11',
      municipalityId: '1101',
      priceMin: '1000',
      priceMax: '5000',
      q: 'passeio',
      page: '1',
      limit: '20',
      sort: 'recent',
    })
    h.serviceFindMany.mockResolvedValue([serviceRow()])
    h.serviceCount.mockResolvedValue(1)

    const res = makeRes()
    const { next } = await invoke(listServices, queryReq(query), res)

    expect(next).not.toHaveBeenCalled()
    expect(h.serviceFindMany).toHaveBeenCalledTimes(1)
    const arg = h.serviceFindMany.mock.calls[0]![0] as {
      where: Record<string, unknown>
      select: Record<string, unknown>
    }
    expect(arg.where).toMatchObject({
      status: 'ACTIVE',
      provider: { isActive: true, suspendedAt: null },
      categoryId: 1,
      districtId: 11,
      municipalityId: 1101,
      languages: { has: 'en' },
      amenities: { has: 'jardim' },
      servicesOffered: { has: 'passeio_grupo' },
      priceCents: { gte: 1000, lte: 5000 },
    })
    expect(Array.isArray(arg.where.OR)).toBe(true)
    expect(arg.select).toMatchObject({
      languages: true,
      amenities: true,
      servicesOffered: true,
      maxDogs: true,
    })

    const payload = res.json.mock.calls[0]![0] as {
      data: Array<Record<string, unknown>>
      meta: { total: number; page: number; limit: number }
    }
    expect(payload.meta).toMatchObject({ total: 1, page: 1, limit: 20 })
    expect(payload.data[0]).toMatchObject({
      id: 10,
      languages: ['pt', 'en'],
      amenities: ['casa', 'jardim'],
      servicesOffered: ['passeio_individual'],
      maxDogs: 3,
    })
  })

  it('sem filtros de perfil não adiciona has ao where', async () => {
    const query = listServicesQuerySchema.parse({ categoryId: '1' })
    const res = makeRes()
    await invoke(listServices, queryReq(query), res)

    const arg = h.serviceFindMany.mock.calls[0]![0] as { where: Record<string, unknown> }
    expect(arg.where.languages).toBeUndefined()
    expect(arg.where.amenities).toBeUndefined()
    expect(arg.where.servicesOffered).toBeUndefined()
  })

  it('um filtro de cada vez também funciona isolado', async () => {
    const res = makeRes()
    await invoke(listServices, queryReq(listServicesQuerySchema.parse({ amenity: 'casa' })), res)
    const arg = h.serviceFindMany.mock.calls[0]![0] as { where: Record<string, unknown> }
    expect(arg.where.amenities).toEqual({ has: 'casa' })
    expect(arg.where.languages).toBeUndefined()
    expect(arg.where.servicesOffered).toBeUndefined()
  })
})

// ─── 3. getServiceById ───────────────────────────────────────────────

describe('getServiceById — devolve perfil do serviço', () => {
  it('selecciona e devolve languages/amenities/servicesOffered/maxDogs', async () => {
    h.serviceFindFirst.mockResolvedValue(serviceRow())
    const res = makeRes()
    const { next } = await invoke(getServiceById, { params: { serviceId: '10' } }, res)

    expect(next).not.toHaveBeenCalled()
    const arg = h.serviceFindFirst.mock.calls[0]![0] as { select: Record<string, unknown> }
    expect(arg.select).toMatchObject({
      languages: true,
      amenities: true,
      servicesOffered: true,
      maxDogs: true,
    })
    const payload = res.json.mock.calls[0]![0] as Record<string, unknown>
    expect(payload).toMatchObject({
      languages: ['pt', 'en'],
      amenities: ['casa', 'jardim'],
      servicesOffered: ['passeio_individual'],
      maxDogs: 3,
    })
  })
})

// ─── 4. createService / updateService ────────────────────────────────

describe('createService — persiste o perfil', () => {
  beforeEach(() => {
    h.serviceCategoryFindUnique.mockResolvedValue({ id: 1, isActive: true })
    h.municipalityFindUnique.mockResolvedValue({ districtId: 11 })
    h.geocodeService.mockResolvedValue({ latitude: 38.72, longitude: -9.13, source: 'none' })
    h.generateServiceSlug.mockResolvedValue('passeios-diarios-parque')
    h.serviceCreate.mockResolvedValue({ id: 10, title: BASE_SERVICE_INPUT.title, categoryId: 1 })
    h.userFindUnique.mockResolvedValue({ role: 'SERVICE_PROVIDER' })
    h.serviceFindUnique.mockResolvedValue(serviceRow())
  })

  it('grava listas e maxDogs no create', async () => {
    const res = makeRes()
    const { next } = await invoke(
      createService,
      {
        user: { userId: 21, role: 'SERVICE_PROVIDER' },
        body: {
          ...BASE_SERVICE_INPUT,
          languages: ['pt', 'en'],
          amenities: ['casa'],
          servicesOffered: ['passeio_individual'],
          maxDogs: 2,
        },
      } as unknown as Partial<Request>,
      res,
    )

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(201)
    const createArg = h.serviceCreate.mock.calls[0]![0] as {
      data: Record<string, unknown>
    }
    expect(createArg.data).toMatchObject({
      languages: ['pt', 'en'],
      amenities: ['casa'],
      servicesOffered: ['passeio_individual'],
      maxDogs: 2,
    })
  })

  it('sem perfil grava listas vazias e maxDogs null', async () => {
    const res = makeRes()
    const { next } = await invoke(
      createService,
      {
        user: { userId: 21, role: 'SERVICE_PROVIDER' },
        body: { ...BASE_SERVICE_INPUT },
      } as unknown as Partial<Request>,
      res,
    )
    expect(next).not.toHaveBeenCalled()
    const createArg = h.serviceCreate.mock.calls[0]![0] as { data: Record<string, unknown> }
    expect(createArg.data).toMatchObject({
      languages: [],
      amenities: [],
      servicesOffered: [],
      maxDogs: null,
    })
  })
})

describe('updateService — PATCH parcial do perfil', () => {
  const existingRow = serviceRow({
    status: 'ACTIVE',
    languages: [],
    amenities: [],
    servicesOffered: [],
    maxDogs: 2,
  })

  beforeEach(() => {
    h.userFindUnique.mockResolvedValue({ role: 'SERVICE_PROVIDER' })
  })

  it('grava as listas e limpa maxDogs com null', async () => {
    // 1ª chamada: loadOwnedService; 2ª: resposta final com select.
    h.serviceFindUnique.mockResolvedValueOnce(existingRow).mockResolvedValueOnce(serviceRow())
    h.serviceUpdate.mockResolvedValue(serviceRow())

    const res = makeRes()
    const { next } = await invoke(
      updateService,
      {
        user: { userId: 21, role: 'SERVICE_PROVIDER' },
        params: { serviceId: '10' },
        body: {
          languages: ['pt', 'en'],
          amenities: ['jardim'],
          servicesOffered: ['passeio_grupo'],
          maxDogs: null,
        },
      } as unknown as Partial<Request>,
      res,
    )

    expect(next).not.toHaveBeenCalled()
    expect(h.serviceUpdate).toHaveBeenCalledTimes(1)
    const updateArg = h.serviceUpdate.mock.calls[0]![0] as {
      where: { id: number }
      data: Record<string, unknown>
    }
    expect(updateArg.where).toEqual({ id: 10 })
    expect(updateArg.data).toMatchObject({
      languages: ['pt', 'en'],
      amenities: ['jardim'],
      servicesOffered: ['passeio_grupo'],
      maxDogs: null,
    })
    // Serviço ACTIVE + campo visível mudou → invalida cache de destaques.
    expect(h.invalidateFeaturedCache).toHaveBeenCalled()
  })

  it('omitir o perfil não toca nos campos (PATCH parcial)', async () => {
    h.serviceFindUnique.mockResolvedValueOnce(existingRow).mockResolvedValueOnce(serviceRow())
    h.serviceUpdate.mockResolvedValue(serviceRow())

    const res = makeRes()
    await invoke(
      updateService,
      {
        user: { userId: 21, role: 'SERVICE_PROVIDER' },
        params: { serviceId: '10' },
        body: { title: 'Novo título do anúncio' },
      } as unknown as Partial<Request>,
      res,
    )

    const updateArg = h.serviceUpdate.mock.calls[0]![0] as { data: Record<string, unknown> }
    expect(updateArg.data.title).toBe('Novo título do anúncio')
    expect('languages' in updateArg.data).toBe(false)
    expect('amenities' in updateArg.data).toBe(false)
    expect('servicesOffered' in updateArg.data).toBe(false)
    expect('maxDogs' in updateArg.data).toBe(false)
  })
})
