// ============================================
// PataCerta — Home router (prova social)
// ============================================
//
// Contrato HTTP real (Express, sem DB): `GET /api/home/reviews` existe, e'
// publico (sem auth) e devolve o payload do controller com 200 JSON.

import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { request } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'

const h = vi.hoisted(() => ({
  getFeatured: vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => res.json({})),
  getReviews: vi.fn((_req: unknown, res: { json: (body: unknown) => void }) => {
    res.json({
      summary: { avgRating: 4.6, count: 8 },
      items: [
        {
          id: 1,
          rating: 5,
          text: 'Excelente.',
          authorFirstName: 'Ana',
          targetType: 'breeder',
          targetName: 'Canil do Sol',
          targetSlug: 'canil-do-sol',
          createdAt: '2026-12-20T10:00:00.000Z',
        },
      ],
    })
  }),
}))

vi.mock('../../lib/prisma.js', () => ({
  prisma: { review: {}, serviceReview: {} },
}))

vi.mock('../../lib/cache.js', () => ({
  cacheGetOrSet: vi.fn(),
  cacheDel: vi.fn(),
}))

vi.mock('./home.controller.js', () => ({
  getFeatured: h.getFeatured,
  getReviews: h.getReviews,
}))

vi.mock('../../middleware/rate-limit.js', () => ({
  searchRateLimit: (_req: unknown, _res: unknown, next: () => void) => next(),
  homeReviewsRateLimit: (_req: unknown, _res: unknown, next: () => void) => next(),
}))

import { homeRouter } from './home.router.js'

let server: Server | undefined

function get(path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const address = server?.address() as AddressInfo
    const req = request(
      `http://127.0.0.1:${address.port}${path}`,
      { method: 'GET', agent: false, headers },
      (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => (body += chunk))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      },
    )
    req.on('error', reject)
    req.end()
  })
}

beforeEach(async () => {
  h.getReviews.mockClear()
  const app = express()
  app.use('/api/home', homeRouter)
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve())
  })
})

afterEach(async () => {
  await new Promise<void>((resolve) => {
    if (!server) return resolve()
    server.close(() => resolve())
    server = undefined
  })
})

describe('home.router', () => {
  it('GET /api/home/reviews e publico e devolve 200 JSON', async () => {
    const res = await get('/api/home/reviews')

    expect(res.status).toBe(200)
    expect(res.body).toContain('"avgRating":4.6')
    expect(res.body).toContain('"targetSlug":"canil-do-sol"')
    expect(h.getReviews).toHaveBeenCalledTimes(1)
  })

  it('GET /api/home/reviews nao exige Authorization', async () => {
    const res = await get('/api/home/reviews', {})

    expect(res.status).toBe(200)
    expect(res.body).not.toContain('Unauthorized')
  })
})
