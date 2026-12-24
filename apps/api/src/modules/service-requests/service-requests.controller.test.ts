// ============================================
// PataCerta — Service Requests controller tests
// ============================================

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextFunction, Request, Response } from 'express'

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
      $transaction: vi.fn(),
    },
    logAudit: vi.fn(),
    sendServiceRequestNotificationEmail: vi.fn(),
    isEmailConfigured: vi.fn(),
    loggerWarn: vi.fn(),
  }
})

vi.mock('../../lib/prisma.js', () => ({ prisma: h.prismaMock }))
vi.mock('../../lib/audit.js', () => ({ logAudit: h.logAudit }))
vi.mock('../../lib/email.js', () => ({
  isEmailConfigured: h.isEmailConfigured,
  sendServiceRequestNotificationEmail: h.sendServiceRequestNotificationEmail,
}))
vi.mock('../../lib/logger.js', () => ({ logger: { warn: h.loggerWarn, info: vi.fn() } }))

import {
  createServiceRequest,
  listServiceRequests,
  updateServiceRequestStatus,
} from './service-requests.controller.js'
import { AppError } from '../../middleware/error-handler.js'
import { SERVICE_REQUEST_CONSENT_VERSION } from '@patacerta/shared'

const prismaMock = h.prismaMock as unknown as {
  serviceRequest: Record<string, ReturnType<typeof vi.fn>>
  serviceRequestConsent: Record<string, ReturnType<typeof vi.fn>>
  serviceCategory: Record<string, ReturnType<typeof vi.fn>>
  municipality: Record<string, ReturnType<typeof vi.fn>>
  user: Record<string, ReturnType<typeof vi.fn>>
  $transaction: ReturnType<typeof vi.fn>
}

function createMockResponse() {
  const res = {
    status: vi.fn(),
    json: vi.fn(),
  } as unknown as Response & {
    status: ReturnType<typeof vi.fn>
    json: ReturnType<typeof vi.fn>
  }
  res.status.mockReturnValue(res)
  return res
}

async function invoke(
  handler: (req: Request, res: Response, next: NextFunction) => void,
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  handler(req, res, next)
  const nextMock = next as unknown as { mock: { calls: unknown[][] } }
  const json = (res as unknown as { json: ReturnType<typeof vi.fn> }).json
  for (let i = 0; i < 50; i++) {
    if (nextMock.mock.calls.length > 0 || json.mock.calls.length > 0) return
    await new Promise((r) => setImmediate(r))
  }
}

const noopNext = () => vi.fn() as unknown as NextFunction

const validBody = {
  categoryId: 3,
  districtId: 11,
  municipalityId: 1101,
  desiredDate: '2027-01-15',
  frequency: 'regular',
  petDetails: 'Cão médio, muito sociável.',
  message: 'Preciso de passear o cão três vezes por semana.',
  contactName: 'Ana Silva',
  contactEmail: 'ana@example.com',
  contactPhone: '+351 912 345 678',
  consent: true,
}

const createdRow = {
  id: 42,
  userId: null,
  categoryId: 3,
  districtId: 11,
  municipalityId: 1101,
  desiredDate: new Date('2027-01-15T00:00:00.000Z'),
  frequency: 'regular',
  petDetails: 'Cão médio, muito sociável.',
  message: validBody.message,
  contactName: 'Ana Silva',
  contactEmail: 'ana@example.com',
  contactPhone: '+351 912 345 678',
  status: 'NEW' as const,
  createdAt: new Date('2026-12-23T10:00:00.000Z'),
  updatedAt: new Date('2026-12-23T10:00:00.000Z'),
  category: { id: 3, namePt: 'Passeio', nameSlug: 'passeio' },
  district: { id: 11, namePt: 'Lisboa' },
  municipality: { id: 1101, namePt: 'Lisboa' },
  user: null,
}

describe('service-requests.controller', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.SERVICE_REQUESTS_NOTIFY_EMAIL
    delete process.env.ADMIN_EMAIL
    prismaMock.serviceCategory.findFirst.mockResolvedValue({ id: 3, namePt: 'Passeio' })
    prismaMock.municipality.findFirst.mockResolvedValue({
      id: 1101,
      namePt: 'Lisboa',
      district: { namePt: 'Lisboa' },
    })
    prismaMock.serviceRequest.create.mockResolvedValue(createdRow)
    prismaMock.serviceRequestConsent.create.mockResolvedValue({ id: 900 })
    // $transaction(callback) invoca o callback com o proprio prisma mock.
    prismaMock.$transaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb(prismaMock),
    )
    h.isEmailConfigured.mockReturnValue(false)
  })

  describe('createServiceRequest', () => {
    it('cria pedido anónimo: userId null, 201 { id, status: NEW } e nada sensível na resposta', async () => {
      const req = { body: validBody, ip: '127.0.0.1' } as unknown as Request
      const res = createMockResponse()

      await invoke(createServiceRequest, req, res, noopNext())

      expect(prismaMock.serviceRequest.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: null,
            categoryId: 3,
            districtId: 11,
            municipalityId: 1101,
            desiredDate: new Date('2027-01-15T00:00:00.000Z'),
            frequency: 'regular',
            contactName: 'Ana Silva',
            contactEmail: 'ana@example.com',
            contactPhone: '+351 912 345 678',
          }),
        }),
      )
      expect(res.status).toHaveBeenCalledWith(201)
      expect(res.json).toHaveBeenCalledWith({ id: 42, status: 'NEW' })
      const payload = res.json.mock.calls[0]?.[0] as Record<string, unknown>
      expect(payload).not.toHaveProperty('contactEmail')
      expect(payload).not.toHaveProperty('message')
      expect(payload).not.toHaveProperty('contactPhone')
      expect(h.logAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'SERVICE_REQUEST_CREATED', entityId: 42 }),
      )
    })

    it('persiste a prova de consentimento uma única vez, na mesma transacção do pedido', async () => {
      const req = {
        body: validBody,
        ip: '203.0.113.7',
        headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) TestBrowser' },
      } as unknown as Request
      const res = createMockResponse()

      await invoke(createServiceRequest, req, res, noopNext())

      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
      expect(prismaMock.serviceRequest.create).toHaveBeenCalledTimes(1)
      expect(prismaMock.serviceRequestConsent.create).toHaveBeenCalledTimes(1)
      expect(prismaMock.serviceRequestConsent.create).toHaveBeenCalledWith({
        data: {
          serviceRequestId: 42,
          consentType: 'SERVICE_REQUEST',
          consentVersion: SERVICE_REQUEST_CONSENT_VERSION,
          granted: true,
          ipAddress: '203.0.113.7',
          userAgent: 'Mozilla/5.0 (X11; Linux x86_64) TestBrowser',
        },
        select: { id: true },
      })
      // A prova aponta ao pedido criado (não a um id inventado).
      expect(prismaMock.serviceRequestConsent.create.mock.calls[0]?.[0]).toMatchObject({
        data: { serviceRequestId: createdRow.id },
      })
      expect(res.status).toHaveBeenCalledWith(201)
    })

    it('trunca IP (45) e User-Agent (500) ao tamanho das colunas e tolera headers ausentes', async () => {
      const longIp = `2001:db8:${'a'.repeat(60)}`
      const longUa = 'U'.repeat(600)
      const req = {
        body: validBody,
        ip: longIp,
        headers: { 'user-agent': longUa },
      } as unknown as Request

      await invoke(createServiceRequest, req, createMockResponse(), noopNext())
      expect(prismaMock.serviceRequestConsent.create.mock.calls[0]?.[0]).toMatchObject({
        data: { ipAddress: longIp.slice(0, 45), userAgent: longUa.slice(0, 500) },
      })

      prismaMock.serviceRequestConsent.create.mockClear()
      await invoke(
        createServiceRequest,
        { body: validBody } as unknown as Request,
        createMockResponse(),
        noopNext(),
      )
      expect(prismaMock.serviceRequestConsent.create.mock.calls[0]?.[0]).toMatchObject({
        data: { ipAddress: null, userAgent: null },
      })
    })

    it('sem consent: true não cria pedido nem consentimento (400 SERVICE_REQUEST_CONSENT_REQUIRED)', async () => {
      const req = {
        body: { ...validBody, consent: false },
        ip: '127.0.0.1',
      } as unknown as Request
      const next = vi.fn()

      await invoke(createServiceRequest, req, createMockResponse(), next as unknown as NextFunction)

      const err = next.mock.calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(400)
      expect(err.code).toBe('SERVICE_REQUEST_CONSENT_REQUIRED')
      expect(prismaMock.$transaction).not.toHaveBeenCalled()
      expect(prismaMock.serviceRequest.create).not.toHaveBeenCalled()
      expect(prismaMock.serviceRequestConsent.create).not.toHaveBeenCalled()
      expect(h.logAudit).not.toHaveBeenCalled()
    })

    it('associa o pedido ao utilizador autenticado activo', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isActive: true, suspendedAt: null })
      const req = {
        body: validBody,
        user: { userId: 7, email: 'ana@example.com', role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(createServiceRequest, req, res, noopNext())

      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { id: 7 },
        select: { isActive: true, suspendedAt: true },
      })
      expect(prismaMock.serviceRequest.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ userId: 7 }) }),
      )
    })

    it('cai para anónimo quando a conta do token está suspensa', async () => {
      prismaMock.user.findUnique.mockResolvedValue({ isActive: true, suspendedAt: new Date() })
      const req = {
        body: validBody,
        user: { userId: 7, email: 'ana@example.com', role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(createServiceRequest, req, res, noopNext())

      expect(prismaMock.serviceRequest.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ userId: null }) }),
      )
      expect(res.status).toHaveBeenCalledWith(201)
    })

    it('rejeita categoria inexistente/inactiva com 400 SERVICE_REQUEST_INVALID_CATEGORY', async () => {
      prismaMock.serviceCategory.findFirst.mockResolvedValue(null)
      const req = { body: validBody, ip: '127.0.0.1' } as unknown as Request
      const res = createMockResponse()
      const next = vi.fn()

      await invoke(createServiceRequest, req, res, next as unknown as NextFunction)

      const err = next.mock.calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(400)
      expect(err.code).toBe('SERVICE_REQUEST_INVALID_CATEGORY')
      expect(prismaMock.serviceRequest.create).not.toHaveBeenCalled()
    })

    it('rejeita concelho que não pertence ao distrito com 400 SERVICE_REQUEST_INVALID_LOCATION', async () => {
      prismaMock.municipality.findFirst.mockResolvedValue(null)
      const req = { body: validBody, ip: '127.0.0.1' } as unknown as Request
      const res = createMockResponse()
      const next = vi.fn()

      await invoke(createServiceRequest, req, res, next as unknown as NextFunction)

      const err = next.mock.calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(400)
      expect(err.code).toBe('SERVICE_REQUEST_INVALID_LOCATION')
      expect(prismaMock.municipality.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1101, districtId: 11 } }),
      )
    })

    it('envia notificação ao email configurado sem dados pessoais', async () => {
      process.env.SERVICE_REQUESTS_NOTIFY_EMAIL = 'equipa@example.com'
      h.isEmailConfigured.mockReturnValue(true)
      h.sendServiceRequestNotificationEmail.mockResolvedValue(undefined)
      const req = { body: validBody, ip: '127.0.0.1' } as unknown as Request
      const res = createMockResponse()

      await invoke(createServiceRequest, req, res, noopNext())

      expect(h.sendServiceRequestNotificationEmail).toHaveBeenCalledTimes(1)
      const [to, params] = h.sendServiceRequestNotificationEmail.mock.calls[0] as [
        string,
        Record<string, unknown>,
      ]
      expect(to).toBe('equipa@example.com')
      expect(params).toEqual({
        requestId: 42,
        categoryName: 'Passeio',
        districtName: 'Lisboa',
        municipalityName: 'Lisboa',
        desiredDate: new Date('2027-01-15T00:00:00.000Z'),
        frequency: 'regular',
      })
      expect(JSON.stringify(params)).not.toContain('ana@example.com')
      expect(JSON.stringify(params)).not.toContain('912 345 678')
      expect(JSON.stringify(params)).not.toContain(validBody.message)
    })

    it('usa ADMIN_EMAIL como fallback e não notifica sem email configurado', async () => {
      process.env.ADMIN_EMAIL = 'admin@example.com'
      h.isEmailConfigured.mockReturnValue(true)
      h.sendServiceRequestNotificationEmail.mockResolvedValue(undefined)
      const body = { ...validBody }

      await invoke(
        createServiceRequest,
        { body, ip: '127.0.0.1' } as unknown as Request,
        createMockResponse(),
        noopNext(),
      )
      expect(h.sendServiceRequestNotificationEmail.mock.calls[0]?.[0]).toBe('admin@example.com')

      h.sendServiceRequestNotificationEmail.mockClear()
      h.isEmailConfigured.mockReturnValue(false)
      await invoke(
        createServiceRequest,
        { body, ip: '127.0.0.1' } as unknown as Request,
        createMockResponse(),
        noopNext(),
      )
      expect(h.sendServiceRequestNotificationEmail).not.toHaveBeenCalled()
    })

    it('falha do email é best-effort: pedido continua 201 e log não tem PII', async () => {
      process.env.SERVICE_REQUESTS_NOTIFY_EMAIL = 'equipa@example.com'
      h.isEmailConfigured.mockReturnValue(true)
      h.sendServiceRequestNotificationEmail.mockRejectedValue(new Error('Resend down'))
      const req = { body: validBody, ip: '127.0.0.1' } as unknown as Request
      const res = createMockResponse()

      await invoke(createServiceRequest, req, res, noopNext())

      expect(res.status).toHaveBeenCalledWith(201)
      expect(h.loggerWarn).toHaveBeenCalledWith(
        expect.objectContaining({ requestId: 42 }),
        expect.any(String),
      )
      expect(JSON.stringify(h.loggerWarn.mock.calls)).not.toContain('ana@example.com')
      expect(JSON.stringify(h.loggerWarn.mock.calls)).not.toContain(validBody.message)
    })
  })

  describe('listServiceRequests', () => {
    it('lista paginado com filtro de estado e ordem createdAt desc', async () => {
      prismaMock.serviceRequest.findMany.mockResolvedValue([createdRow])
      prismaMock.serviceRequest.count.mockResolvedValue(1)
      const req = {
        query: { status: 'NEW', page: 1, limit: 20 },
        user: { userId: 1, role: 'ADMIN' },
      } as unknown as Request
      const res = createMockResponse()

      await invoke(listServiceRequests, req, res, noopNext())

      expect(prismaMock.serviceRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'NEW' },
          skip: 0,
          take: 20,
          orderBy: { createdAt: 'desc' },
        }),
      )
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [expect.objectContaining({ id: 42 })],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
      )
    })

    it('sem filtro devolve todos', async () => {
      prismaMock.serviceRequest.findMany.mockResolvedValue([])
      prismaMock.serviceRequest.count.mockResolvedValue(0)
      const req = {
        query: { page: 2, limit: 10 },
        user: { userId: 1, role: 'ADMIN' },
      } as unknown as Request
      const res = createMockResponse()

      await invoke(listServiceRequests, req, res, noopNext())

      expect(prismaMock.serviceRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {}, skip: 10, take: 10 }),
      )
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [],
          meta: { page: 2, limit: 10, total: 0, totalPages: 0 },
        }),
      )
    })
  })

  describe('updateServiceRequestStatus', () => {
    it('actualiza o estado e regista auditoria', async () => {
      prismaMock.serviceRequest.findUnique.mockResolvedValue({ id: 42, status: 'NEW' })
      prismaMock.serviceRequest.update.mockResolvedValue({ ...createdRow, status: 'CONTACTED' })
      const req = {
        params: { id: '42' },
        body: { status: 'CONTACTED' },
        user: { userId: 1, role: 'ADMIN' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(updateServiceRequestStatus, req, res, noopNext())

      expect(prismaMock.serviceRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 42 }, data: { status: 'CONTACTED' } }),
      )
      expect(h.logAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'SERVICE_REQUEST_STATUS_UPDATED',
          entityId: 42,
          details: 'NEW → CONTACTED',
        }),
      )
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'CONTACTED' }))
    })

    it('404 SERVICE_REQUEST_NOT_FOUND se não existir', async () => {
      prismaMock.serviceRequest.findUnique.mockResolvedValue(null)
      const req = {
        params: { id: '999' },
        body: { status: 'CLOSED' },
        user: { userId: 1, role: 'ADMIN' },
      } as unknown as Request
      const next = vi.fn()

      await invoke(
        updateServiceRequestStatus,
        req,
        createMockResponse(),
        next as unknown as NextFunction,
      )

      const err = next.mock.calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(404)
      expect(err.code).toBe('SERVICE_REQUEST_NOT_FOUND')
      expect(prismaMock.serviceRequest.update).not.toHaveBeenCalled()
    })

    it('400 INVALID_ID com id não numérico', async () => {
      const req = {
        params: { id: 'abc' },
        body: { status: 'CLOSED' },
        user: { userId: 1, role: 'ADMIN' },
      } as unknown as Request
      const next = vi.fn()

      await invoke(
        updateServiceRequestStatus,
        req,
        createMockResponse(),
        next as unknown as NextFunction,
      )

      const err = next.mock.calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(400)
      expect(err.code).toBe('INVALID_ID')
    })
  })
})
