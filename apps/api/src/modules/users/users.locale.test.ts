// ============================================
// PataCerta — Preferência de idioma (User.locale, PATA-I18N-3)
// ============================================
//
// Schema partilhado (`userLocaleSchema` em register/update) + persistência
// via `PATCH /api/users/me` (o switcher do site chama este endpoint quando
// há sessão iniciada). Default seguro: 'pt'.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request, Response, NextFunction } from 'express'
import { registerSchema, updateUserSchema } from '@patacerta/shared'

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

  const prismaMock: Record<string, unknown> = {
    user: makeModel(),
    breeder: makeModel(),
    service: makeModel(),
    thread: makeModel(),
    message: makeModel(),
    review: makeModel(),
    serviceReview: makeModel(),
    messageReport: makeModel(),
    reviewFlag: makeModel(),
    serviceReviewFlag: makeModel(),
    serviceReport: makeModel(),
    consentLog: makeModel(),
    cookieConsentLog: makeModel(),
    auditLog: makeModel(),
    sponsoredBreedSlot: makeModel(),
    pet: makeModel(),
    serviceRequest: makeModel(),
    refreshToken: makeModel(),
  }
  prismaMock.$transaction = vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaMock))

  return { prismaMock }
})

vi.mock('../../lib/prisma.js', () => ({ prisma: h.prismaMock }))
vi.mock('../../lib/audit.js', () => ({ logAudit: vi.fn() }))
vi.mock('../../lib/minio.js', () => ({
  uploadFile: vi.fn(),
  deleteFile: vi.fn(),
  deleteByRef: vi.fn(),
}))

import { updateMe } from './users.controller.js'

function createMockResponse() {
  const res = {
    status: vi.fn(),
    json: vi.fn(),
    setHeader: vi.fn(),
    send: vi.fn(),
  } as unknown as Response & {
    status: ReturnType<typeof vi.fn>
    json: ReturnType<typeof vi.fn>
    send: ReturnType<typeof vi.fn>
  }
  res.status.mockReturnValue(res)
  return res
}

const noopNext = () => vi.fn() as unknown as NextFunction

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

const models = () =>
  h.prismaMock as unknown as Record<string, Record<string, ReturnType<typeof vi.fn>>>

describe('Schemas — userLocaleSchema', () => {
  const baseRegister = {
    email: 'ana@example.pt',
    password: 'Password123',
    firstName: 'Ana',
    lastName: 'Silva',
    acceptedTerms: true as const,
  }

  it('registerSchema aceita locale opcional pt/en e rejeita outros valores', () => {
    expect(registerSchema.parse(baseRegister).locale).toBeUndefined()
    expect(registerSchema.parse({ ...baseRegister, locale: 'pt' }).locale).toBe('pt')
    expect(registerSchema.parse({ ...baseRegister, locale: 'en' }).locale).toBe('en')
    expect(registerSchema.safeParse({ ...baseRegister, locale: 'fr' }).success).toBe(false)
  })

  it('updateUserSchema aceita locale pt/en e rejeita outros valores', () => {
    expect(updateUserSchema.parse({ locale: 'en' }).locale).toBe('en')
    expect(updateUserSchema.parse({ locale: 'pt' }).locale).toBe('pt')
    expect(updateUserSchema.safeParse({ locale: 'es' }).success).toBe(false)
    expect(updateUserSchema.parse({}).locale).toBeUndefined()
  })
})

describe('updateMe — PATCH /api/users/me persiste User.locale', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    const m = models()
    m.user.update.mockResolvedValue({
      id: 7,
      email: 'ana@example.pt',
      firstName: 'Ana',
      lastName: 'Silva',
      role: 'OWNER',
      phone: null,
      locale: 'en',
      avatarUrl: null,
      createdAt: new Date('2025-01-01T00:00:00.000Z'),
    })
    m.user.findUnique.mockResolvedValue(null)
    m.refreshToken.updateMany.mockResolvedValue({ count: 0 })
  })

  const makeReq = (body: Record<string, unknown>) =>
    ({
      body,
      user: { userId: 7, role: 'OWNER' },
    }) as unknown as Request

  it('locale=en actualiza o registo e devolve o user com locale', async () => {
    const res = createMockResponse()
    const next = noopNext()
    await invoke(
      updateMe as unknown as (req: Request, res: Response, next: NextFunction) => void,
      makeReq({ locale: 'en' }),
      res,
      next,
    )
    expect(models().user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: { locale: 'en' },
      }),
    )
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ locale: 'en' }))
    expect(next).not.toHaveBeenCalled()
  })

  it('locale=pt actualiza para pt; omissão não toca em locale', async () => {
    const res = createMockResponse()
    const next = noopNext()
    await invoke(
      updateMe as unknown as (req: Request, res: Response, next: NextFunction) => void,
      makeReq({ locale: 'pt' }),
      res,
      next,
    )
    expect(models().user.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { locale: 'pt' } }),
    )

    const res2 = createMockResponse()
    await invoke(
      updateMe as unknown as (req: Request, res: Response, next: NextFunction) => void,
      makeReq({ firstName: 'Ana' }),
      res2,
      noopNext(),
    )
    const lastData = models().user.update.mock.calls.at(-1)?.[0]?.data as Record<string, unknown>
    expect(lastData).not.toHaveProperty('locale')
  })
})
