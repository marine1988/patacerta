// ============================================
// PataCerta — "A minha matilha": controller (CRUD, ownership, foto)
// ============================================
//
// Contrato: ownership sempre por `req.user.userId`; cão de outro utilizador
// responde 404 (nunca 403); PATCH aceita isPublic mas nunca photoUrl; DELETE
// apaga a foto do storage em best-effort; endpoints de foto só tocam no
// próprio cão; todas as rotas passam por requireAuth + requireActiveUser.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request, Response, NextFunction } from 'express'

vi.mock('../../lib/prisma.js', () => {
  const prismaMock: Record<string, unknown> = {
    pet: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
    breed: { findUnique: vi.fn() },
  }
  prismaMock.$transaction = vi.fn(async (cb: (tx: unknown) => Promise<unknown>, _opts?: unknown) =>
    cb(prismaMock),
  )
  return { prisma: prismaMock }
})

vi.mock('../../lib/audit.js', () => ({ logAudit: vi.fn() }))
vi.mock('../../lib/minio.js', () => ({ uploadFile: vi.fn(), deleteByRef: vi.fn() }))
vi.mock('../../lib/file-validation.js', () => ({ assertFileKind: vi.fn() }))
vi.mock('../../lib/sharp-safe.js', () => ({ createSafeSharp: vi.fn() }))
vi.mock('../../lib/logger.js', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}))

import {
  listPets,
  createPet,
  updatePet,
  deletePet,
  uploadPetPhoto,
  deletePetPhoto,
} from './pets.controller.js'
import { petsRouter } from './pets.router.js'
import { requireAuth, requireActiveUser } from '../../middleware/auth.js'
import { prisma } from '../../lib/prisma.js'
import { deleteByRef } from '../../lib/minio.js'
import { logAudit } from '../../lib/audit.js'
import { AppError } from '../../middleware/error-handler.js'

const mockedPrisma = vi.mocked(prisma, true)
const mockedDeleteByRef = vi.mocked(deleteByRef)
const mockedLogAudit = vi.mocked(logAudit)

const BREED = {
  id: 1,
  namePt: 'Serra da Estrela',
  nameSlug: 'serra-da-estrela',
  size: 'large',
  coatLength: 'long',
  groomingLevel: 4,
  energyLevel: 3,
}

function petRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 10,
    name: 'Bolinha',
    breedId: 1,
    birthDate: new Date('2022-05-14T00:00:00.000Z'),
    sex: 'FEMALE',
    isNeutered: true,
    photoUrl: '/patacerta-uploads/pets/7/10/abc.jpg',
    isPublic: true,
    createdAt: new Date('2026-01-01T10:00:00.000Z'),
    updatedAt: new Date('2026-01-01T10:00:00.000Z'),
    breed: BREED,
    ...overrides,
  }
}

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

/** Simula a BD: só devolve o cão quando `where.userId` é o dono. */
function mockOwnedPet(pet: Record<string, unknown> | null, ownerId: number) {
  mockedPrisma.pet.findFirst.mockImplementation((async (args: unknown) => {
    const { where } = args as { where: { id: number; userId: number } }
    if (!pet) return null
    return where.id === pet.id && where.userId === ownerId ? pet : null
  }) as never)
}

describe('pets.controller', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('GET /api/pets — listPets', () => {
    it('devolve os cães do utilizador autenticado com limit 5 e ordem estável', async () => {
      const rows = [petRow({ id: 1 }), petRow({ id: 2 })]
      mockedPrisma.pet.findMany.mockResolvedValue(rows as never)

      const req = { user: { userId: 7, role: 'OWNER' } } as unknown as Request
      const res = createMockResponse()

      await invoke(listPets, req, res, noopNext())

      expect(mockedPrisma.pet.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 7 },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        }),
      )
      expect(res.json).toHaveBeenCalledWith({ data: rows, limit: 5 })
    })
  })

  describe('POST /api/pets — createPet', () => {
    it('cria o cão (201) com auditoria e devolve a raça incluída', async () => {
      const created = petRow()
      mockedPrisma.breed.findUnique.mockResolvedValue({ id: 1 } as never)
      mockedPrisma.pet.count.mockResolvedValue(0)
      mockedPrisma.pet.create.mockResolvedValue(created as never)

      const req = {
        body: { name: 'Bolinha', breedId: 1, sex: 'FEMALE', isPublic: true },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(createPet, req, res, noopNext())

      expect(res.status).toHaveBeenCalledWith(201)
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ id: 10, name: 'Bolinha' }))
      expect(mockedLogAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PET_CREATED' }),
      )
    })

    it('usa sempre o userId da sessão (ignora userId no body)', async () => {
      mockedPrisma.breed.findUnique.mockResolvedValue({ id: 1 } as never)
      mockedPrisma.pet.count.mockResolvedValue(0)
      mockedPrisma.pet.create.mockResolvedValue(petRow() as never)

      const req = {
        body: { name: 'Bolinha', breedId: 1, sex: 'UNKNOWN', isPublic: true, userId: 99 },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(createPet, req, res, noopNext())

      expect(mockedPrisma.pet.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ userId: 7 }) }),
      )
    })
  })

  describe('PATCH /api/pets/:id — updatePet', () => {
    it('edita o próprio cão (inclui isPublic) e devolve o actualizado', async () => {
      mockOwnedPet(petRow(), 7)
      const updated = petRow({ name: 'Bolinha II', isPublic: false })
      mockedPrisma.pet.update.mockResolvedValue(updated as never)

      const req = {
        params: { id: '10' },
        body: { name: 'Bolinha II', isPublic: false },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(updatePet, req, res, noopNext())

      expect(mockedPrisma.pet.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: { name: 'Bolinha II', isPublic: false },
        }),
      )
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ isPublic: false }))
      expect(mockedLogAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PET_UPDATED' }),
      )
    })

    it('cão de outro utilizador → 404 PET_NOT_FOUND (não 403) e não escreve', async () => {
      mockOwnedPet(petRow(), 8)

      const req = {
        params: { id: '10' },
        body: { name: 'Hack' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()
      const next = vi.fn() as unknown as NextFunction

      await invoke(updatePet, req, res, next)

      const err = (next as unknown as { mock: { calls: unknown[][] } }).mock
        .calls[0]?.[0] as AppError
      expect(err).toBeInstanceOf(AppError)
      expect(err.statusCode).toBe(404)
      expect(err.code).toBe('PET_NOT_FOUND')
      expect(mockedPrisma.pet.update).not.toHaveBeenCalled()
    })

    it('permite limpar a data de nascimento (null) e converter uma data válida', async () => {
      mockOwnedPet(petRow(), 7)
      mockedPrisma.pet.update.mockResolvedValue(petRow() as never)

      const req = {
        params: { id: '10' },
        body: { birthDate: null },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(updatePet, req, res, noopNext())

      expect(mockedPrisma.pet.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { birthDate: null } }),
      )

      mockedPrisma.pet.update.mockClear()
      const req2 = {
        params: { id: '10' },
        body: { birthDate: '2023-01-02' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      await invoke(updatePet, req2, createMockResponse(), noopNext())

      const call = mockedPrisma.pet.update.mock.calls[0]?.[0] as {
        data: { birthDate: Date }
      }
      expect(call.data.birthDate.toISOString()).toBe('2023-01-02T00:00:00.000Z')
    })

    it('raça inexistente → 400 VALIDATION_ERROR e não escreve', async () => {
      mockOwnedPet(petRow(), 7)
      mockedPrisma.breed.findUnique.mockResolvedValue(null)

      const req = {
        params: { id: '10' },
        body: { breedId: 4242 },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()
      const next = vi.fn() as unknown as NextFunction

      await invoke(updatePet, req, res, next)

      const err = (next as unknown as { mock: { calls: unknown[][] } }).mock
        .calls[0]?.[0] as AppError
      expect(err).toBeInstanceOf(AppError)
      expect(err.statusCode).toBe(400)
      expect(err.code).toBe('VALIDATION_ERROR')
      expect(mockedPrisma.pet.update).not.toHaveBeenCalled()
    })

    it('nunca aceita photoUrl pelo PATCH (Zod remove; controller não escreve foto)', async () => {
      mockOwnedPet(petRow(), 7)
      mockedPrisma.pet.update.mockResolvedValue(petRow() as never)

      // Mesmo que o controller receba photoUrl (fora da cadeia validate),
      // apenas os campos conhecidos são copiados para o update.
      const req = {
        params: { id: '10' },
        body: { isPublic: false, photoUrl: 'https://evil.example/x.jpg' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      await invoke(updatePet, req, createMockResponse(), noopNext())

      const data = (mockedPrisma.pet.update.mock.calls[0]?.[0] as { data: Record<string, unknown> })
        .data
      expect(data).toEqual({ isPublic: false })
    })
  })

  describe('DELETE /api/pets/:id — deletePet', () => {
    it('apaga o próprio cão (204) e remove a foto do storage em best-effort', async () => {
      const pet = { id: 10, photoUrl: '/patacerta-uploads/pets/7/10/abc.jpg' }
      mockOwnedPet(pet, 7)
      mockedPrisma.pet.delete.mockResolvedValue(pet as never)
      mockedDeleteByRef.mockResolvedValue(undefined)

      const req = {
        params: { id: '10' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(deletePet, req, res, noopNext())

      expect(mockedPrisma.pet.delete).toHaveBeenCalledWith({ where: { id: 10 } })
      expect(mockedDeleteByRef).toHaveBeenCalledWith(pet.photoUrl)
      expect(res.status).toHaveBeenCalledWith(204)
      expect(res.send).toHaveBeenCalled()
      expect(mockedLogAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PET_DELETED' }),
      )
    })

    it('falha no deleteByRef não falha o request (best-effort)', async () => {
      const pet = { id: 10, photoUrl: '/patacerta-uploads/pets/7/10/abc.jpg' }
      mockOwnedPet(pet, 7)
      mockedPrisma.pet.delete.mockResolvedValue(pet as never)
      mockedDeleteByRef.mockRejectedValue(new Error('MinIO down'))

      const req = {
        params: { id: '10' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(deletePet, req, res, noopNext())

      expect(res.status).toHaveBeenCalledWith(204)
    })

    it('sem foto não chama deleteByRef', async () => {
      mockOwnedPet({ id: 10, photoUrl: null }, 7)
      mockedPrisma.pet.delete.mockResolvedValue({ id: 10 } as never)

      const req = {
        params: { id: '10' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      await invoke(deletePet, req, createMockResponse(), noopNext())

      expect(mockedDeleteByRef).not.toHaveBeenCalled()
    })

    it('cão de outro utilizador → 404 e não apaga', async () => {
      mockOwnedPet({ id: 10, photoUrl: null }, 8)

      const req = {
        params: { id: '10' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const next = vi.fn() as unknown as NextFunction

      await invoke(deletePet, req, createMockResponse(), next)

      const err = (next as unknown as { mock: { calls: unknown[][] } }).mock
        .calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(404)
      expect(err.code).toBe('PET_NOT_FOUND')
      expect(mockedPrisma.pet.delete).not.toHaveBeenCalled()
      expect(mockedDeleteByRef).not.toHaveBeenCalled()
    })
  })

  describe('foto do cão', () => {
    it('POST /:id/photo em cão de outro → 404 antes de mexer no storage', async () => {
      mockOwnedPet(petRow(), 8)

      const req = {
        params: { id: '10' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const next = vi.fn() as unknown as NextFunction

      await invoke(uploadPetPhoto, req, createMockResponse(), next)

      const err = (next as unknown as { mock: { calls: unknown[][] } }).mock
        .calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(404)
      expect(err.code).toBe('PET_NOT_FOUND')
      expect(mockedPrisma.pet.update).not.toHaveBeenCalled()
    })

    it('DELETE /:id/photo em cão de outro → 404 e não altera nada', async () => {
      mockOwnedPet(petRow(), 8)

      const req = {
        params: { id: '10' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const next = vi.fn() as unknown as NextFunction

      await invoke(deletePetPhoto, req, createMockResponse(), next)

      const err = (next as unknown as { mock: { calls: unknown[][] } }).mock
        .calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(404)
      expect(err.code).toBe('PET_NOT_FOUND')
      expect(mockedPrisma.pet.update).not.toHaveBeenCalled()
      expect(mockedDeleteByRef).not.toHaveBeenCalled()
    })

    it('DELETE /:id/photo sem foto → 404 PET_PHOTO_NOT_FOUND', async () => {
      mockOwnedPet({ id: 10, photoUrl: null }, 7)

      const req = {
        params: { id: '10' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const next = vi.fn() as unknown as NextFunction

      await invoke(deletePetPhoto, req, createMockResponse(), next)

      const err = (next as unknown as { mock: { calls: unknown[][] } }).mock
        .calls[0]?.[0] as AppError
      expect(err.statusCode).toBe(404)
      expect(err.code).toBe('PET_PHOTO_NOT_FOUND')
    })

    it('DELETE /:id/photo com foto → limpa photoUrl, apaga objecto e devolve o cão', async () => {
      const photoUrl = '/patacerta-uploads/pets/7/10/abc.jpg'
      mockOwnedPet({ id: 10, photoUrl }, 7)
      mockedPrisma.pet.update.mockResolvedValue(petRow({ photoUrl: null }) as never)
      mockedDeleteByRef.mockResolvedValue(undefined)

      const req = {
        params: { id: '10' },
        user: { userId: 7, role: 'OWNER' },
        ip: '127.0.0.1',
      } as unknown as Request
      const res = createMockResponse()

      await invoke(deletePetPhoto, req, res, noopNext())

      expect(mockedPrisma.pet.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 10 }, data: { photoUrl: null } }),
      )
      expect(mockedDeleteByRef).toHaveBeenCalledWith(photoUrl)
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ photoUrl: null }))
    })
  })

  describe('guards de autenticação (petsRouter)', () => {
    it('todas as rotas ficam atrás de requireAuth + requireActiveUser (nenhuma antes do guard)', () => {
      const stack = (
        petsRouter as unknown as {
          stack: Array<{ handle?: unknown; route?: unknown }>
        }
      ).stack

      expect(stack[0]?.handle).toBe(requireAuth)
      expect(stack[1]?.handle).toBe(requireActiveUser)

      const routeIndexes = stack
        .map((layer, index) => (layer.route ? index : -1))
        .filter((index) => index >= 0)
      expect(routeIndexes.length).toBe(6)
      expect(Math.min(...routeIndexes)).toBeGreaterThan(1)
    })

    it('pedido sem token ao router → 401 UNAUTHORIZED', () => {
      const req = {
        method: 'GET',
        url: '/',
        headers: {},
        originalUrl: '/',
        baseUrl: '',
        params: {},
        query: {},
      } as unknown as Request
      const res = {} as Response
      let captured: unknown
      petsRouter(req, res, ((err?: unknown) => {
        captured = err
      }) as NextFunction)

      expect(captured).toBeInstanceOf(AppError)
      expect((captured as AppError).statusCode).toBe(401)
      expect((captured as AppError).code).toBe('UNAUTHORIZED')
    })
  })
})
