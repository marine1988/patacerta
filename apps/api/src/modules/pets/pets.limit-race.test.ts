/**
 * "A minha matilha" — o limite de 5 cães/utilizador tem de ser atómico.
 *
 * `count` + `create` correm na MESMA transacção Serializable (mesmo padrão
 * do feedback SEC-03). Sem isso, N pedidos concorrentes liam todos o mesmo
 * `count` antes de qualquer insert e gravavam N cães acima do limite.
 *
 * Este harness não tem Postgres. O `$transaction` falso modela Serializable
 * de forma PESSIMISTA (um mutex: as transacções correm uma de cada vez), que
 * é uma implementação válida de serializabilidade. O Postgres real usa SSI e
 * aborta uma das transacções com P2034/40001 — esse caminho é coberto
 * injectando os erros de conflito e verificando o retry com backoff.
 *
 * Os testes correm o controller real (`createPet`) pelo que o ficheiro
 * carrega igual contra a versão anterior (sem transacção) — nesse cenário o
 * teste de concorrência falha.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request, Response, NextFunction } from 'express'

const h = vi.hoisted(() => {
  interface Breed {
    id: number
    namePt: string
    nameSlug: string
    size: string
    coatLength: string
    groomingLevel: number
    energyLevel: number
  }
  interface Row {
    id: number
    userId: number
    name: string
    breedId: number
    birthDate: Date | null
    sex: string
    isNeutered: boolean | null
    photoUrl: string | null
    isPublic: boolean
    createdAt: Date
    updatedAt: Date
    breed: Breed
  }

  const state = {
    breeds: [] as Breed[],
    rows: [] as Row[],
    nextId: 1,
    /** Latência artificial de cada round-trip, para forçar interleaving. */
    latencyMs: 2,
    /** Erros a lançar nas próximas transacções (uma entrada por chamada). */
    conflictPlan: [] as Array<{ code?: string; message?: string }>,
    txCalls: 0,
    isolationLevels: [] as Array<string | undefined>,
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  const makeClient = () => ({
    breed: {
      findUnique: async ({ where }: { where: { id: number } }) => {
        await sleep(state.latencyMs)
        return state.breeds.find((b) => b.id === where.id) ?? null
      },
    },
    pet: {
      count: async ({ where }: { where: { userId: number } }) => {
        await sleep(state.latencyMs)
        return state.rows.filter((r) => r.userId === where.userId).length
      },
      create: async ({
        data,
      }: {
        data: {
          userId: number
          name: string
          breedId: number
          birthDate: Date | null
          sex: string
          isNeutered: boolean | null
          isPublic: boolean
        }
      }) => {
        await sleep(state.latencyMs)
        const breed = state.breeds.find((b) => b.id === data.breedId)
        if (!breed) throw new Error('FK violation: breed missing')
        const row: Row = {
          id: state.nextId++,
          userId: data.userId,
          name: data.name,
          breedId: data.breedId,
          birthDate: data.birthDate ?? null,
          sex: data.sex,
          isNeutered: data.isNeutered ?? null,
          photoUrl: null,
          isPublic: data.isPublic,
          createdAt: new Date(),
          updatedAt: new Date(),
          breed,
        }
        state.rows.push(row)
        return row
      },
      findMany: async ({ where }: { where: { userId: number } }) =>
        state.rows
          .filter((r) => r.userId === where.userId)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id - b.id),
    },
  })

  // Mutex: uma transacção Serializable de cada vez (modelo pessimista).
  let lock: Promise<unknown> = Promise.resolve()

  const client = {
    ...makeClient(),
    $transaction: <R>(
      cb: (tx: ReturnType<typeof makeClient>) => Promise<R>,
      opts?: { isolationLevel?: string },
    ): Promise<R> => {
      state.txCalls++
      state.isolationLevels.push(opts?.isolationLevel)
      const planned = state.conflictPlan.shift()
      const run = lock.then(async () => {
        if (planned) {
          const err = new Error(
            planned.message ??
              'could not serialize access due to read/write dependencies among transactions',
          ) as Error & { code?: string }
          if (planned.code) err.code = planned.code
          throw err
        }
        return cb(makeClient())
      })
      lock = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    },
  }

  return { state, client }
})

vi.mock('../../lib/prisma.js', () => ({ prisma: h.client }))
vi.mock('../../lib/audit.js', () => ({ logAudit: vi.fn() }))
vi.mock('../../lib/logger.js', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}))
vi.mock('../../lib/minio.js', () => ({
  uploadFile: vi.fn(),
  deleteByRef: vi.fn(),
}))

import { createPet, listPets, PET_LIMIT_MESSAGE } from './pets.controller.js'
import { logAudit } from '../../lib/audit.js'
import { logger } from '../../lib/logger.js'
import { AppError } from '../../middleware/error-handler.js'

const mockedLogAudit = vi.mocked(logAudit)
const mockedWarn = vi.mocked(logger.warn)

interface RunResult {
  status?: number
  body?: unknown
  error?: unknown
}

/** Corre um controller (asyncHandler) e resolve no primeiro json/send ou next(err). */
function runController(handler: typeof createPet, req: Request): Promise<RunResult> {
  return new Promise((resolve) => {
    let status: number | undefined
    const res = {
      status(code: number) {
        status = code
        return res
      },
      json(body: unknown) {
        resolve({ status, body })
        return res
      },
      setHeader() {
        return res
      },
      send(body: unknown) {
        resolve({ status, body })
        return res
      },
    } as unknown as Response
    const next = (err?: unknown) => resolve({ error: err })
    handler(req, res, next as NextFunction)
  })
}

function reqFor(userId = 1, n = 1, overrides: Record<string, unknown> = {}): Request {
  return {
    body: {
      name: `Cão ${n}`,
      breedId: 1,
      sex: 'UNKNOWN',
      isPublic: true,
      ...overrides,
    },
    user: { userId, email: 'ana@example.com', role: 'OWNER' },
    ip: '127.0.0.1',
    params: {},
  } as unknown as Request
}

function rejectedWith(results: RunResult[], code: string) {
  return results.filter((r) => (r.error as AppError | undefined)?.code === code)
}

describe('"A minha matilha" — limite de 5 cães atómico', () => {
  beforeEach(() => {
    h.state.breeds = [
      {
        id: 1,
        namePt: 'Serra da Estrela',
        nameSlug: 'serra-da-estrela',
        size: 'large',
        coatLength: 'long',
        groomingLevel: 4,
        energyLevel: 3,
      },
    ]
    h.state.rows.length = 0
    h.state.nextId = 1
    h.state.latencyMs = 2
    h.state.conflictPlan.length = 0
    h.state.txCalls = 0
    h.state.isolationLevels.length = 0
    vi.clearAllMocks()
  })

  it('201 no sucesso, com auditoria; isPublic true por omissão', async () => {
    const result = await runController(createPet, reqFor())

    expect(result.status).toBe(201)
    expect(result.body).toMatchObject({
      id: 1,
      name: 'Cão 1',
      isPublic: true,
      photoUrl: null,
      breed: { id: 1, namePt: 'Serra da Estrela' },
    })
    expect(mockedLogAudit).toHaveBeenCalledTimes(1)
    expect(h.state.rows).toHaveLength(1)
  })

  it('count + create correm numa transacção Serializable', async () => {
    await runController(createPet, reqFor())

    expect(h.state.txCalls).toBe(1)
    expect(h.state.isolationLevels).toEqual(['Serializable'])
  })

  it('2 creates simultâneos → ambos criados (não bloqueiam um ao outro)', async () => {
    const results = await Promise.all([
      runController(createPet, reqFor(1, 1)),
      runController(createPet, reqFor(1, 2)),
    ])

    expect(results.every((r) => r.status === 201)).toBe(true)
    expect(h.state.rows).toHaveLength(2)
  })

  it('8 pedidos concorrentes sem cães → exactamente 5 criados, 3 recusados', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => runController(createPet, reqFor(1, i))),
    )

    const created = results.filter((r) => r.status === 201)
    const refused = rejectedWith(results, 'PET_LIMIT_REACHED')

    expect(h.state.rows).toHaveLength(5)
    expect(created).toHaveLength(5)
    expect(refused).toHaveLength(3)
    expect(refused[0].error).toBeInstanceOf(AppError)
    expect((refused[0].error as AppError).statusCode).toBe(409)
  })

  it('6 pedidos concorrentes com 4 já gravados → 5 no total', async () => {
    for (let i = 0; i < 4; i++) {
      await runController(createPet, reqFor(1, i))
    }

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => runController(createPet, reqFor(1, i + 10))),
    )

    expect(h.state.rows).toHaveLength(5)
    expect(results.filter((r) => r.status === 201)).toHaveLength(1)
    expect(rejectedWith(results, 'PET_LIMIT_REACHED')).toHaveLength(5)
  })

  it('pedidos concorrentes de utilizadores diferentes não se bloqueiam entre si', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => runController(createPet, reqFor((i % 2) + 1, i))),
    )

    expect(results.every((r) => r.status === 201)).toBe(true)
    expect(h.state.rows.filter((r) => r.userId === 1)).toHaveLength(3)
    expect(h.state.rows.filter((r) => r.userId === 2)).toHaveLength(3)
  })

  it('com o limite atingido não escreve nada e devolve 409 PET_LIMIT_REACHED', async () => {
    for (let i = 0; i < 5; i++) {
      await runController(createPet, reqFor(1, i))
    }
    mockedLogAudit.mockClear()

    const result = await runController(createPet, reqFor(1, 99))

    expect(result.error).toBeInstanceOf(AppError)
    expect((result.error as AppError).statusCode).toBe(409)
    expect((result.error as AppError).code).toBe('PET_LIMIT_REACHED')
    expect((result.error as AppError).message).toBe(PET_LIMIT_MESSAGE)
    expect((result.error as AppError).message).toBe('Atingiu o limite de 5 cães.')
    expect(h.state.rows).toHaveLength(5)
    expect(mockedLogAudit).not.toHaveBeenCalled()
  })

  it('breedId inexistente → 400 VALIDATION_ERROR e nada escrito', async () => {
    const result = await runController(createPet, reqFor(1, 1, { breedId: 4242 }))

    expect(result.error).toBeInstanceOf(AppError)
    expect((result.error as AppError).statusCode).toBe(400)
    expect((result.error as AppError).code).toBe('VALIDATION_ERROR')
    expect(h.state.rows).toHaveLength(0)
    expect(mockedLogAudit).not.toHaveBeenCalled()
  })

  it('birthDate YYYY-MM-DD é gravada como Date UTC midnight', async () => {
    const result = await runController(createPet, reqFor(1, 1, { birthDate: '2023-07-19' }))

    expect(result.status).toBe(201)
    expect(h.state.rows[0].birthDate?.toISOString()).toBe('2023-07-19T00:00:00.000Z')
  })

  it('isPublic=false e isNeutered persistem', async () => {
    const result = await runController(
      createPet,
      reqFor(1, 1, { isPublic: false, isNeutered: true, sex: 'FEMALE' }),
    )

    expect(result.status).toBe(201)
    expect(h.state.rows[0]).toMatchObject({ isPublic: false, isNeutered: true, sex: 'FEMALE' })
  })

  it('lista os cães do utilizador por createdAt asc com limit 5', async () => {
    await runController(createPet, reqFor(1, 1))
    await runController(createPet, reqFor(1, 2))
    await runController(createPet, reqFor(2, 3))

    const result = await runController(
      listPets as unknown as typeof createPet,
      {
        user: { userId: 1, email: 'ana@example.com', role: 'OWNER' },
      } as unknown as Request,
    )

    expect(result.status).toBeUndefined()
    expect(result.body).toMatchObject({ limit: 5 })
    const data = (result.body as { data: Array<{ name: string }> }).data
    expect(data.map((p) => p.name)).toEqual(['Cão 1', 'Cão 2'])
  })

  describe('retry em conflito de serialização', () => {
    it('P2034 na 1ª tentativa → retry e sucesso à 2ª', async () => {
      h.state.conflictPlan.push({ code: 'P2034' })

      const result = await runController(createPet, reqFor())

      expect(result.status).toBe(201)
      expect(h.state.txCalls).toBe(2)
      expect(h.state.rows).toHaveLength(1)
    })

    it('SQLSTATE 40001 (serialization_failure) também faz retry', async () => {
      h.state.conflictPlan.push({ code: '40001' })

      const result = await runController(createPet, reqFor())

      expect(result.status).toBe(201)
      expect(h.state.txCalls).toBe(2)
    })

    it('deadlock (40P01) também faz retry', async () => {
      h.state.conflictPlan.push({ code: '40P01' })

      await runController(createPet, reqFor())

      expect(h.state.txCalls).toBe(2)
    })

    it('mensagem de conflito sem código também faz retry', async () => {
      h.state.conflictPlan.push({ message: 'could not serialize access due to concurrent update' })

      const result = await runController(createPet, reqFor())

      expect(result.status).toBe(201)
      expect(h.state.txCalls).toBe(2)
    })

    it('espera entre tentativas (backoff)', async () => {
      h.state.conflictPlan.push({ code: 'P2034' })
      const startedAt = performance.now()

      await runController(createPet, reqFor())

      expect(performance.now() - startedAt).toBeGreaterThanOrEqual(8)
    })

    it('3 conflitos seguidos → 409 PET_WRITE_CONFLICT (nunca a mensagem do limite)', async () => {
      h.state.conflictPlan.push({ code: 'P2034' }, { code: 'P2034' }, { code: 'P2034' })

      const result = await runController(createPet, reqFor())

      expect(result.error).toBeInstanceOf(AppError)
      expect((result.error as AppError).statusCode).toBe(409)
      expect((result.error as AppError).code).toBe('PET_WRITE_CONFLICT')
      expect((result.error as AppError).message).not.toContain('limite de 5')
      expect(h.state.txCalls).toBe(3)
      expect(h.state.rows).toHaveLength(0)
      expect(mockedWarn).toHaveBeenCalledTimes(1)
    })

    it('erro não relacionado com conflito não é retentado', async () => {
      h.state.conflictPlan.push({
        code: 'P2021',
        message: 'The table `public.pets` does not exist in the current database.',
      })

      const result = await runController(createPet, reqFor())

      expect(result.error).toBeInstanceOf(Error)
      expect((result.error as Error).message).toContain('does not exist')
      expect(h.state.txCalls).toBe(1)
    })
  })
})
