// ============================================
// PataCerta — RGPD: pets no export e no delete da conta
// ============================================
//
// Art. 15/20 (acesso/portabilidade): `GET /api/users/me/export` inclui os cães
// de "A minha matilha" (com o nome da raça resolvido). Eliminação de conta:
// `DELETE /api/users/me` apaga os cães na MESMA transacção do soft-delete do
// utilizador (não podem ficar órfãos de um registo pseudonimizado) e remove as
// fotos do storage em best-effort depois do commit.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request, Response, NextFunction } from 'express'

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

import { exportMe, deleteMe } from './users.controller.js'
import { deleteByRef } from '../../lib/minio.js'
import { logAudit } from '../../lib/audit.js'

type ModelMock = ReturnType<typeof makeModelShape>
function makeModelShape() {
  return {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
    count: vi.fn(),
  }
}

const models = () => h.prismaMock as unknown as Record<string, ModelMock>
const mockedDeleteByRef = vi.mocked(deleteByRef)
const mockedLogAudit = vi.mocked(logAudit)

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

async function invoke(
  handler: (req: Request, res: Response, next: NextFunction) => void,
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  handler(req, res, next)
  const nextMock = next as unknown as { mock: { calls: unknown[][] } }
  const json = (res as unknown as { json: ReturnType<typeof vi.fn> }).json
  const send = (res as unknown as { send: ReturnType<typeof vi.fn> }).send
  for (let i = 0; i < 50; i++) {
    if (nextMock.mock.calls.length > 0 || json.mock.calls.length > 0 || send.mock.calls.length > 0)
      return
    await new Promise((r) => setImmediate(r))
  }
}

const noopNext = () => vi.fn() as unknown as NextFunction

describe('RGPD — pets em users.controller', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const model of Object.values(models())) {
      if (typeof model?.findMany?.mockResolvedValue !== 'function') continue
      model.findMany.mockResolvedValue([])
      model.findUnique.mockResolvedValue(null)
      model.update.mockResolvedValue({})
      model.updateMany.mockResolvedValue({ count: 0 })
      model.deleteMany.mockResolvedValue({ count: 0 })
      model.create.mockResolvedValue({})
      model.count.mockResolvedValue(0)
    }
  })

  describe('exportMe — GET /api/users/me/export', () => {
    it('inclui `pets` com a raça resolvida (namePt)', async () => {
      const modelsMap = models()
      modelsMap.user.findUnique.mockResolvedValue({
        id: 7,
        email: 'ana@example.com',
        firstName: 'Ana',
        lastName: 'Silva',
        role: 'OWNER',
        phone: null,
        avatarUrl: null,
        isActive: true,
        emailVerified: true,
        createdAt: new Date('2025-01-01T00:00:00.000Z'),
        updatedAt: new Date('2025-01-01T00:00:00.000Z'),
      })
      const pet = {
        id: 3,
        name: 'Bolinha',
        breedId: 1,
        breed: { id: 1, namePt: 'Serra da Estrela' },
        birthDate: new Date('2022-05-14T00:00:00.000Z'),
        sex: 'FEMALE',
        isNeutered: true,
        photoUrl: null,
        isPublic: true,
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
        updatedAt: new Date('2026-01-01T10:00:00.000Z'),
      }
      modelsMap.pet.findMany.mockResolvedValue([pet])

      const req = {
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(exportMe, req, res, noopNext())

      expect(modelsMap.pet.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 7 } }),
      )
      const payload = res.json.mock.calls[0]?.[0] as {
        pets: Array<{ id: number; name: string; breed: { namePt: string } }>
        exportVersion: string
      }
      expect(payload.pets).toEqual([pet])
      expect(payload.pets[0].breed.namePt).toBe('Serra da Estrela')
      expect(mockedLogAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'USER_DATA_EXPORT' }),
      )
    })

    it('inclui `serviceRequests` do utilizador com categoria/local resolvidos', async () => {
      const modelsMap = models()
      modelsMap.user.findUnique.mockResolvedValue({
        id: 7,
        email: 'ana@example.com',
        firstName: 'Ana',
        lastName: 'Silva',
        role: 'OWNER',
        phone: null,
        avatarUrl: null,
        isActive: true,
        emailVerified: true,
        createdAt: new Date('2025-01-01T00:00:00.000Z'),
        updatedAt: new Date('2025-01-01T00:00:00.000Z'),
      })
      const request = {
        id: 9,
        categoryId: 3,
        category: { id: 3, namePt: 'Passeio', nameSlug: 'passeio' },
        districtId: 11,
        district: { id: 11, namePt: 'Lisboa' },
        municipalityId: 1101,
        municipality: { id: 1101, namePt: 'Lisboa' },
        desiredDate: new Date('2027-01-15T00:00:00.000Z'),
        frequency: 'regular',
        petDetails: 'Cão médio',
        message: 'Preciso de passear o cão.',
        contactName: 'Ana Silva',
        contactEmail: 'ana@example.com',
        contactPhone: '+351 912 345 678',
        status: 'NEW',
        createdAt: new Date('2026-12-23T10:00:00.000Z'),
        updatedAt: new Date('2026-12-23T10:00:00.000Z'),
      }
      modelsMap.serviceRequest.findMany.mockResolvedValue([request])

      const req = {
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(exportMe, req, res, noopNext())

      expect(modelsMap.serviceRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 7 } }),
      )
      const payload = res.json.mock.calls[0]?.[0] as {
        serviceRequests: Array<{ id: number; category: { namePt: string } }>
      }
      expect(payload.serviceRequests).toEqual([request])
      expect(payload.serviceRequests[0]?.category.namePt).toBe('Passeio')
    })
  })

  describe('deleteMe — DELETE /api/users/me', () => {
    it('apaga os cães na mesma transacção do soft-delete e limpa as fotos em best-effort', async () => {
      const modelsMap = models()
      const photoUrl = '/patacerta-uploads/pets/7/3/abc.jpg'
      modelsMap.pet.findMany.mockResolvedValue([{ photoUrl }, { photoUrl: null }])
      modelsMap.pet.deleteMany.mockResolvedValue({ count: 2 })
      mockedDeleteByRef.mockResolvedValue(undefined)

      const req = {
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(deleteMe, req, res, noopNext())

      expect(h.prismaMock.$transaction).toHaveBeenCalledTimes(1)
      expect(modelsMap.pet.deleteMany).toHaveBeenCalledWith({ where: { userId: 7 } })
      expect(mockedDeleteByRef).toHaveBeenCalledTimes(1)
      expect(mockedDeleteByRef).toHaveBeenCalledWith(photoUrl)
      expect(res.status).toHaveBeenCalledWith(204)
    })

    it('sem cães não chama deleteByRef', async () => {
      const modelsMap = models()
      modelsMap.pet.findMany.mockResolvedValue([])

      const req = {
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(deleteMe, req, res, noopNext())

      expect(modelsMap.pet.deleteMany).toHaveBeenCalledWith({ where: { userId: 7 } })
      expect(mockedDeleteByRef).not.toHaveBeenCalled()
      expect(res.status).toHaveBeenCalledWith(204)
    })

    it('falha do storage não impede a eliminação (best-effort)', async () => {
      const modelsMap = models()
      modelsMap.pet.findMany.mockResolvedValue([{ photoUrl: '/patacerta-uploads/pets/7/x.jpg' }])
      mockedDeleteByRef.mockRejectedValue(new Error('MinIO down'))

      const req = {
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(deleteMe, req, res, noopNext())

      expect(res.status).toHaveBeenCalledWith(204)
    })

    it('anonimiza os pedidos de serviço do utilizador na mesma transacção', async () => {
      const modelsMap = models()

      const req = {
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(deleteMe, req, res, noopNext())

      expect(h.prismaMock.$transaction).toHaveBeenCalledTimes(1)
      expect(modelsMap.serviceRequest.updateMany).toHaveBeenCalledTimes(1)
      const [args] = modelsMap.serviceRequest.updateMany.mock.calls[0] as [
        { where: { userId: number }; data: Record<string, unknown> },
      ]
      expect(args.where).toEqual({ userId: 7 })
      expect(args.data).toMatchObject({
        contactName: 'Utilizador Eliminado',
        contactPhone: null,
        petDetails: null,
        message: '',
      })
      expect(String(args.data.contactEmail)).toMatch(/^deleted_7_\d+@eliminado\.patacerta\.pt$/)
      expect(res.status).toHaveBeenCalledWith(204)
    })
  })
})
