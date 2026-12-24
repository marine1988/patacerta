// ============================================
// PataCerta — Service Requests: rotas HTTP
// ============================================
//
// Prova o contrato HTTP real (Express, sem DB):
//  - POST /api/service-requests é público, valida o body (400 Zod) e nunca
//    devolve dados do pedido (só id + status);
//  - GET/PATCH /api/admin/service-requests exigem role ADMIN: sem token 401,
//    token de não-admin 403, e um JWT que diga ADMIN mas cuja conta na BD já
//    não é ADMIN leva 403 (SEC-09 — o role vem da BD, não do token).

import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { request } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'

const h = vi.hoisted(() => {
  const makeModel = () => ({
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
    count: vi.fn(),
  })
  return {
    prismaMock: {
      serviceRequest: makeModel(),
      serviceRequestConsent: makeModel(),
      serviceCategory: makeModel(),
      municipality: makeModel(),
      user: makeModel(),
      auditLog: makeModel(),
      $transaction: vi.fn(),
    },
  }
})

vi.mock('../../lib/prisma.js', () => ({ prisma: h.prismaMock }))
vi.mock('../../lib/audit.js', () => ({ logAudit: vi.fn() }))
vi.mock('../../lib/email.js', () => ({
  isEmailConfigured: vi.fn(() => false),
  sendServiceRequestNotificationEmail: vi.fn(),
}))

import { serviceRequestsRouter } from './service-requests.router.js'
import { adminRouter } from '../admin/admin.router.js'
import { errorHandler } from '../../middleware/error-handler.js'
import { signAccessToken } from '../../lib/jwt.js'

const prismaMock = h.prismaMock as unknown as Record<
  string,
  Record<string, ReturnType<typeof vi.fn>>
>

let server: Server | undefined

interface Probe {
  status: number
  body: string
}

function send(method: string, url: string, headers: Record<string, string>, body?: unknown) {
  return new Promise<Probe>((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body)
    const req = request(
      url,
      {
        method,
        agent: false,
        headers: {
          ...(payload
            ? {
                'content-type': 'application/json',
                'content-length': String(Buffer.byteLength(payload)),
              }
            : {}),
          ...headers,
        },
      },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => (data += chunk))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body: data }))
      },
    )
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

async function startApp(): Promise<string> {
  const app = express()
  app.use(express.json())
  app.use('/api/service-requests', serviceRequestsRouter)
  app.use('/api/admin', adminRouter)
  app.use(errorHandler)
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server!.once('listening', () => resolve()))
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`
}

const validBody = {
  categoryId: 3,
  districtId: 11,
  municipalityId: 1101,
  message: 'Preciso de passear o cão três vezes por semana.',
  contactName: 'Ana Silva',
  contactEmail: 'ana@example.com',
  consent: true,
}

const createdRow = {
  id: 42,
  userId: null,
  categoryId: 3,
  districtId: 11,
  municipalityId: 1101,
  desiredDate: null,
  frequency: null,
  petDetails: null,
  message: validBody.message,
  contactName: 'Ana Silva',
  contactEmail: 'ana@example.com',
  contactPhone: null,
  status: 'NEW',
  createdAt: new Date('2026-12-23T10:00:00.000Z'),
  updatedAt: new Date('2026-12-23T10:00:00.000Z'),
  category: { id: 3, namePt: 'Passeio', nameSlug: 'passeio' },
  district: { id: 11, namePt: 'Lisboa' },
  municipality: { id: 1101, namePt: 'Lisboa' },
  user: null,
}

describe('rotas HTTP de /api/service-requests e /api/admin/service-requests', () => {
  let baseUrl: string

  beforeEach(async () => {
    vi.clearAllMocks()
    prismaMock.serviceCategory.findFirst.mockResolvedValue({ id: 3, namePt: 'Passeio' })
    prismaMock.municipality.findFirst.mockResolvedValue({
      id: 1101,
      namePt: 'Lisboa',
      district: { namePt: 'Lisboa' },
    })
    prismaMock.serviceRequest.create.mockResolvedValue(createdRow)
    prismaMock.serviceRequestConsent.create.mockResolvedValue({ id: 900 })
    const transactionMock = prismaMock.$transaction as unknown as ReturnType<typeof vi.fn>
    transactionMock.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb(prismaMock),
    )
    prismaMock.serviceRequest.findMany.mockResolvedValue([createdRow])
    prismaMock.serviceRequest.count.mockResolvedValue(1)
    baseUrl = await startApp()
  })

  afterEach(async () => {
    const current = server
    server = undefined
    if (current) {
      current.closeIdleConnections()
      await new Promise<void>((resolve) => current.close(() => resolve()))
    }
  })

  it('POST público com body inválido → 400 VALIDATION_ERROR', async () => {
    const res = await send('POST', `${baseUrl}/api/service-requests`, {}, { categoryId: 3 })
    expect(res.status).toBe(400)
    expect(JSON.parse(res.body)).toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(prismaMock.serviceRequest.create).not.toHaveBeenCalled()
  })

  it('POST público válido → 201 apenas { id, status }', async () => {
    const res = await send('POST', `${baseUrl}/api/service-requests`, {}, validBody)
    expect(res.status).toBe(201)
    expect(JSON.parse(res.body)).toEqual({ id: 42, status: 'NEW' })
    expect(res.body).not.toContain('ana@example.com')
    expect(res.body).not.toContain(validBody.message)
    // RGPD: pedido e prova de consentimento criados uma única vez.
    expect(prismaMock.serviceRequestConsent.create).toHaveBeenCalledTimes(1)
    expect(prismaMock.serviceRequestConsent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          serviceRequestId: 42,
          consentType: 'SERVICE_REQUEST',
          granted: true,
        }),
      }),
    )
  })

  it('POST sem consent: true → 400 VALIDATION_ERROR e não cria pedido nem consentimento', async () => {
    const res = await send(
      'POST',
      `${baseUrl}/api/service-requests`,
      { 'user-agent': 'TestBrowser/1.0' },
      { ...validBody, consent: false },
    )
    expect(res.status).toBe(400)
    expect(JSON.parse(res.body)).toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(prismaMock.$transaction).not.toHaveBeenCalled()
    expect(prismaMock.serviceRequest.create).not.toHaveBeenCalled()
    expect(prismaMock.serviceRequestConsent.create).not.toHaveBeenCalled()
  })

  it('POST regista IP e User-Agent do pedido na prova de consentimento', async () => {
    const res = await send(
      'POST',
      `${baseUrl}/api/service-requests`,
      { 'user-agent': 'PataTest/2.0' },
      validBody,
    )
    expect(res.status).toBe(201)
    expect(prismaMock.serviceRequestConsent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ipAddress: '127.0.0.1',
          userAgent: 'PataTest/2.0',
        }),
      }),
    )
  })

  it('GET admin sem token → 401', async () => {
    const res = await send('GET', `${baseUrl}/api/admin/service-requests`, {})
    expect(res.status).toBe(401)
  })

  it('GET admin com token de OWNER → 403', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      isActive: true,
      suspendedAt: null,
      role: 'OWNER',
    })
    const token = signAccessToken({ userId: 7, email: 'ana@example.com', role: 'OWNER' })
    const res = await send('GET', `${baseUrl}/api/admin/service-requests`, {
      'x-access-token': token,
    })
    expect(res.status).toBe(403)
    expect(prismaMock.serviceRequest.findMany).not.toHaveBeenCalled()
  })

  it('GET admin com JWT ADMIN mas conta despromovida na BD → 403 (SEC-09)', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      isActive: true,
      suspendedAt: null,
      role: 'OWNER',
    })
    const token = signAccessToken({ userId: 7, email: 'ana@example.com', role: 'ADMIN' })
    const res = await send('GET', `${baseUrl}/api/admin/service-requests`, {
      'x-access-token': token,
    })
    expect(res.status).toBe(403)
    expect(prismaMock.serviceRequest.findMany).not.toHaveBeenCalled()
  })

  it('GET admin com ADMIN activo → 200 paginado com filtro de estado', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      isActive: true,
      suspendedAt: null,
      role: 'ADMIN',
    })
    const token = signAccessToken({ userId: 1, email: 'admin@example.com', role: 'ADMIN' })
    const res = await send(
      'GET',
      `${baseUrl}/api/admin/service-requests?status=NEW&page=1&limit=20`,
      { 'x-access-token': token },
    )
    expect(res.status).toBe(200)
    const body = JSON.parse(res.body) as {
      data: Array<{ id: number }>
      meta: { total: number }
    }
    expect(body.data[0]?.id).toBe(42)
    expect(body.meta.total).toBe(1)
    expect(prismaMock.serviceRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'NEW' } }),
    )
  })

  it('PATCH admin sem token → 401; com OWNER → 403; com ADMIN → 200', async () => {
    const noToken = await send(
      'PATCH',
      `${baseUrl}/api/admin/service-requests/42`,
      {},
      { status: 'CONTACTED' },
    )
    expect(noToken.status).toBe(401)

    prismaMock.user.findUnique.mockResolvedValue({
      isActive: true,
      suspendedAt: null,
      role: 'OWNER',
    })
    const ownerToken = signAccessToken({ userId: 7, email: 'ana@example.com', role: 'OWNER' })
    const owner = await send(
      'PATCH',
      `${baseUrl}/api/admin/service-requests/42`,
      { 'x-access-token': ownerToken },
      { status: 'CONTACTED' },
    )
    expect(owner.status).toBe(403)

    prismaMock.user.findUnique.mockResolvedValue({
      isActive: true,
      suspendedAt: null,
      role: 'ADMIN',
    })
    prismaMock.serviceRequest.findUnique.mockResolvedValue({ id: 42, status: 'NEW' })
    prismaMock.serviceRequest.update.mockResolvedValue({ ...createdRow, status: 'CONTACTED' })
    const adminToken = signAccessToken({ userId: 1, email: 'admin@example.com', role: 'ADMIN' })
    const admin = await send(
      'PATCH',
      `${baseUrl}/api/admin/service-requests/42`,
      { 'x-access-token': adminToken },
      { status: 'CONTACTED' },
    )
    expect(admin.status).toBe(200)
    expect(JSON.parse(admin.body)).toMatchObject({ id: 42, status: 'CONTACTED' })
  })

  it('PATCH admin com estado inválido → 400 VALIDATION_ERROR', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      isActive: true,
      suspendedAt: null,
      role: 'ADMIN',
    })
    const token = signAccessToken({ userId: 1, email: 'admin@example.com', role: 'ADMIN' })
    const res = await send(
      'PATCH',
      `${baseUrl}/api/admin/service-requests/42`,
      { 'x-access-token': token },
      { status: 'DONE' },
    )
    expect(res.status).toBe(400)
    expect(JSON.parse(res.body)).toMatchObject({ code: 'VALIDATION_ERROR' })
  })
})
