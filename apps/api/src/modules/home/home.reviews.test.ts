// ============================================
// PataCerta — Home Reviews controller tests
// ============================================
//
// Cobre `GET /api/home/reviews` (prova social da homepage):
//   1. sem avaliacoes publicadas -> summary { avgRating: null, count: 0 } e items [];
//   2. filtros na query: PUBLISHED, rating >= 4, body nao nulo, alvo visivel;
//   3. mapeamento dos campos do contrato (authorFirstName, targetType/Name/Slug, createdAt ISO);
//   4. ordenacao por createdAt desc combinando criadores + servicos, limite 6;
//   5. exclusao de texto vazio/so espacos e excerpt <= 300 chars;
//   6. summary ponderado pelas duas tabelas, arredondado a 1 casa;
//   7. cache curto (60s, chave propria): segunda chamada nao volta a BD.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextFunction, Request, Response } from 'express'

const h = vi.hoisted(() => {
  const makeModel = () => ({ findMany: vi.fn(), aggregate: vi.fn() })
  return {
    prismaMock: {
      review: makeModel(),
      serviceReview: makeModel(),
    },
  }
})

vi.mock('../../lib/prisma.js', () => ({ prisma: h.prismaMock }))

const cacheStore = new Map<string, unknown>()
const cacheGetOrSet = vi.fn(
  async (key: string, _ttlMs: number, loader: () => Promise<unknown>): Promise<unknown> => {
    if (cacheStore.has(key)) return cacheStore.get(key)
    const value = await loader()
    cacheStore.set(key, value)
    return value
  },
)

vi.mock('../../lib/cache.js', () => ({
  cacheGetOrSet: (...args: unknown[]) =>
    cacheGetOrSet(...(args as [string, number, () => Promise<unknown>])),
  cacheDel: vi.fn(),
}))

import {
  HOME_REVIEWS_CACHE_KEY,
  getReviews,
  toReviewExcerpt,
  type HomeReviewsPayload,
} from './home.controller.js'

const prismaMock = h.prismaMock as unknown as {
  review: { findMany: ReturnType<typeof vi.fn>; aggregate: ReturnType<typeof vi.fn> }
  serviceReview: { findMany: ReturnType<typeof vi.fn>; aggregate: ReturnType<typeof vi.fn> }
}

function makeRes() {
  const res = {
    json: vi.fn().mockReturnThis(),
  }
  return res as unknown as Response & { json: ReturnType<typeof vi.fn> }
}

async function invoke(
  handler: (req: Request, res: Response, next: NextFunction) => void,
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  handler(req, res, next)
  const resJson = (res as unknown as { json: ReturnType<typeof vi.fn> }).json
  for (let i = 0; i < 50; i++) {
    if (resJson.mock.calls.length > 0) return
    await new Promise((r) => setImmediate(r))
  }
}

async function callEndpoint(): Promise<HomeReviewsPayload> {
  const req = {} as Request
  const res = makeRes()
  const next = vi.fn()
  await invoke(getReviews, req, res, next)
  expect(next).not.toHaveBeenCalled()
  return res.json.mock.calls[0]?.[0] as HomeReviewsPayload
}

type BreederRow = {
  id: number
  rating: number
  body: string | null
  createdAt: Date
  author: { firstName: string }
  breeder: { businessName: string; slug: string }
}

type ServiceRow = {
  id: number
  rating: number
  body: string | null
  createdAt: Date
  author: { firstName: string }
  service: { title: string; slug: string }
}

function breederRow(over: Partial<BreederRow> = {}): BreederRow {
  return {
    id: 1,
    rating: 5,
    body: 'A Ana é extremamente profissional e o cachorro chegou saudável.',
    createdAt: new Date('2026-12-20T10:00:00.000Z'),
    author: { firstName: 'Beatriz' },
    breeder: { businessName: 'Canil do Sol', slug: 'canil-do-sol' },
    ...over,
  }
}

function serviceRow(over: Partial<ServiceRow> = {}): ServiceRow {
  return {
    id: 9,
    rating: 4,
    body: 'Passeios sempre a horas e o cão chegou cansado e feliz.',
    createdAt: new Date('2026-12-21T10:00:00.000Z'),
    author: { firstName: 'Miguel' },
    service: { title: 'Passeio Individual', slug: 'passeio-individual-1' },
    ...over,
  }
}

function setup(options: {
  breederAgg?: { _sum: { rating: number | null }; _count: { _all: number } }
  serviceAgg?: { _sum: { rating: number | null }; _count: { _all: number } }
  breederRows?: BreederRow[]
  serviceRows?: ServiceRow[]
}) {
  prismaMock.review.aggregate.mockResolvedValue(
    options.breederAgg ?? { _sum: { rating: null }, _count: { _all: 0 } },
  )
  prismaMock.serviceReview.aggregate.mockResolvedValue(
    options.serviceAgg ?? { _sum: { rating: null }, _count: { _all: 0 } },
  )
  prismaMock.review.findMany.mockResolvedValue(options.breederRows ?? [])
  prismaMock.serviceReview.findMany.mockResolvedValue(options.serviceRows ?? [])
}

beforeEach(() => {
  vi.clearAllMocks()
  cacheStore.clear()
  cacheGetOrSet.mockImplementation(
    async (key: string, _ttlMs: number, loader: () => Promise<unknown>) => {
      if (cacheStore.has(key)) return cacheStore.get(key)
      const value = await loader()
      cacheStore.set(key, value)
      return value
    },
  )
})

describe('GET /api/home/reviews', () => {
  it('sem avaliacoes publicadas devolve summary vazio e items []', async () => {
    setup({})

    const payload = await callEndpoint()

    expect(payload).toEqual({ summary: { avgRating: null, count: 0 }, items: [] })
  })

  it('filtra por PUBLISHED, rating >= 4, texto nao nulo e alvo visivel', async () => {
    setup({})

    await callEndpoint()

    expect(prismaMock.review.aggregate).toHaveBeenCalledWith({
      where: { status: 'PUBLISHED' },
      _sum: { rating: true },
      _count: { _all: true },
    })
    expect(prismaMock.serviceReview.aggregate).toHaveBeenCalledWith({
      where: { status: 'PUBLISHED' },
      _sum: { rating: true },
      _count: { _all: true },
    })
    expect(prismaMock.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'PUBLISHED',
          rating: { gte: 4 },
          body: { not: null },
          breeder: {
            status: 'VERIFIED',
            user: { isActive: true, suspendedAt: null },
          },
        }),
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    )
    expect(prismaMock.serviceReview.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'PUBLISHED',
          rating: { gte: 4 },
          body: { not: null },
          service: {
            status: 'ACTIVE',
            provider: { isActive: true, suspendedAt: null },
          },
        }),
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    )
  })

  it('mapeia criadores e servicos para os campos do contrato', async () => {
    setup({
      breederAgg: { _sum: { rating: 14 }, _count: { _all: 3 } },
      serviceAgg: { _sum: { rating: 9 }, _count: { _all: 2 } },
      breederRows: [breederRow()],
      serviceRows: [serviceRow()],
    })

    const payload = await callEndpoint()

    expect(payload.summary).toEqual({ avgRating: 4.6, count: 5 })
    expect(payload.items).toEqual([
      {
        id: 9,
        rating: 4,
        text: 'Passeios sempre a horas e o cão chegou cansado e feliz.',
        authorFirstName: 'Miguel',
        targetType: 'service',
        targetName: 'Passeio Individual',
        targetSlug: 'passeio-individual-1',
        createdAt: '2026-12-21T10:00:00.000Z',
      },
      {
        id: 1,
        rating: 5,
        text: 'A Ana é extremamente profissional e o cachorro chegou saudável.',
        authorFirstName: 'Beatriz',
        targetType: 'breeder',
        targetName: 'Canil do Sol',
        targetSlug: 'canil-do-sol',
        createdAt: '2026-12-20T10:00:00.000Z',
      },
    ])
  })

  it('ordena por createdAt desc combinando as duas tabelas e limita a 6', async () => {
    const base = Date.parse('2026-12-01T12:00:00.000Z')
    const breederRows = Array.from({ length: 5 }, (_, i) =>
      breederRow({
        id: 100 + i,
        createdAt: new Date(base + i * 2 * 60_000),
        breeder: { businessName: `Canil ${i}`, slug: `canil-${i}` },
      }),
    )
    const serviceRows = Array.from({ length: 5 }, (_, i) =>
      serviceRow({
        id: 200 + i,
        createdAt: new Date(base + (i * 2 + 1) * 60_000),
        service: { title: `Serviço ${i}`, slug: `servico-${i}` },
      }),
    )

    setup({
      breederAgg: { _sum: { rating: 25 }, _count: { _all: 5 } },
      serviceAgg: { _sum: { rating: 20 }, _count: { _all: 5 } },
      breederRows,
      serviceRows,
    })

    const payload = await callEndpoint()

    expect(payload.items).toHaveLength(6)
    // Mais recente primeiro: serviço 4 (base+9min), criador 4 (base+8min), ...
    expect(payload.items.map((i) => `${i.targetType}-${i.id}`)).toEqual([
      'service-204',
      'breeder-104',
      'service-203',
      'breeder-103',
      'service-202',
      'breeder-102',
    ])
    const times = payload.items.map((i) => Date.parse(i.createdAt))
    expect(times).toEqual([...times].sort((a, b) => b - a))
  })

  it('exclui avaliacoes sem texto (null, vazio ou so espacos)', async () => {
    setup({
      breederAgg: { _sum: { rating: 10 }, _count: { _all: 2 } },
      serviceAgg: { _sum: { rating: 5 }, _count: { _all: 1 } },
      breederRows: [
        breederRow({ id: 1, body: null, createdAt: new Date('2026-12-22T10:00:00.000Z') }),
        breederRow({ id: 2, body: '   \n\t ', createdAt: new Date('2026-12-21T10:00:00.000Z') }),
        breederRow({
          id: 3,
          body: 'Texto válido.',
          createdAt: new Date('2026-12-20T10:00:00.000Z'),
        }),
      ],
      serviceRows: [
        serviceRow({ id: 4, body: '', createdAt: new Date('2026-12-22T11:00:00.000Z') }),
      ],
    })

    const payload = await callEndpoint()

    expect(payload.items.map((i) => i.id)).toEqual([3])
    expect(payload.items[0]?.text).toBe('Texto válido.')
  })

  it('corta o texto a 300 chars com reticencias e normaliza espacos', async () => {
    const longBody = `${'A'.repeat(150)}\n\n   ${'B'.repeat(200)}`
    setup({
      breederAgg: { _sum: { rating: 5 }, _count: { _all: 1 } },
      breederRows: [breederRow({ body: longBody })],
    })

    const payload = await callEndpoint()

    const text = payload.items[0]?.text ?? ''
    expect(text.length).toBeLessThanOrEqual(300)
    expect(text.length).toBe(300)
    expect(text.endsWith('…')).toBe(true)
    expect(text).not.toContain('\n')
    expect(text).not.toMatch(/\s{2,}/)
  })

  it('toReviewExcerpt mantém textos até 300 chars intactos', () => {
    const exact = 'x'.repeat(300)
    expect(toReviewExcerpt(exact)).toBe(exact)
    expect(toReviewExcerpt(`  ${exact}  `)).toBe(exact)

    const over = 'y'.repeat(301)
    const excerpt = toReviewExcerpt(over)
    expect(excerpt).toHaveLength(300)
    expect(excerpt.endsWith('…')).toBe(true)

    expect(toReviewExcerpt('  Olá   mundo  ')).toBe('Olá mundo')
  })

  it('arredonda o summary ponderado a 1 casa', async () => {
    // 23/5 = 4.6 ; 9/2 = 4.5 ; combinado 32/7 = 4.571... -> 4.6
    setup({
      breederAgg: { _sum: { rating: 23 }, _count: { _all: 5 } },
      serviceAgg: { _sum: { rating: 9 }, _count: { _all: 2 } },
    })

    const payload = await callEndpoint()

    expect(payload.summary).toEqual({ avgRating: 4.6, count: 7 })
  })

  it('faz cache do payload 60s: a segunda chamada nao volta a BD', async () => {
    setup({
      breederAgg: { _sum: { rating: 5 }, _count: { _all: 1 } },
      breederRows: [breederRow()],
    })

    const first = await callEndpoint()
    const second = await callEndpoint()

    expect(second).toEqual(first)
    expect(cacheGetOrSet).toHaveBeenCalledTimes(2)
    expect(cacheGetOrSet.mock.calls[0]?.[0]).toBe(HOME_REVIEWS_CACHE_KEY)
    expect(cacheGetOrSet.mock.calls[0]?.[1]).toBe(60_000)
    expect(prismaMock.review.aggregate).toHaveBeenCalledTimes(1)
    expect(prismaMock.serviceReview.aggregate).toHaveBeenCalledTimes(1)
    expect(prismaMock.review.findMany).toHaveBeenCalledTimes(1)
    expect(prismaMock.serviceReview.findMany).toHaveBeenCalledTimes(1)
  })
})
