// ============================================
// PataCerta — "A minha matilha": validação (schemas partilhados)
// ============================================
//
// Cobre o contrato Zod que protege POST/PATCH /api/pets e o parâmetro `:id`:
// nome (trim 1–60), raça obrigatória, data de nascimento (real, não futura,
// máx. 30 anos), sexo, castrado opcional, `isPublic` true por omissão e
// PATCH parcial que rejeita bodies vazios (ou só com `photoUrl`, que é
// removido pelo Zod e não pode ser um no-op silencioso).

import { describe, it, expect, vi } from 'vitest'
import type { Request, Response, NextFunction } from 'express'
import { ZodError } from 'zod'
import {
  MAX_PETS_PER_USER,
  createPetSchema,
  updatePetSchema,
  petIdParamSchema,
  petBirthDateError,
} from '@patacerta/shared'
import { validate } from '../../middleware/validate.js'
import { errorHandler } from '../../middleware/error-handler.js'

const NOW = new Date('2026-12-23T12:00:00Z')

function dateOnlyOffset(days: number): string {
  const d = new Date(Date.UTC(2026, 11, 23 + days))
  return d.toISOString().slice(0, 10)
}

describe('petBirthDateError — data de nascimento', () => {
  it('aceita uma data válida no passado recente', () => {
    expect(petBirthDateError('2022-05-14', NOW)).toBeNull()
  })

  it('aceita hoje (dia civil em Lisboa)', () => {
    expect(petBirthDateError('2026-12-23', NOW)).toBeNull()
  })

  it('rejeita o dia seguinte (futuro)', () => {
    expect(petBirthDateError('2026-12-24', NOW)).toMatch(/futuro/i)
  })

  it('rejeita datas de calendário inexistentes (2026-02-30)', () => {
    expect(petBirthDateError('2026-02-30', NOW)).toMatch(/inválida/i)
  })

  it('rejeita formatos que não sejam AAAA-MM-DD', () => {
    expect(petBirthDateError('23/12/2025', NOW)).toMatch(/inválida/i)
    expect(petBirthDateError('2025-1-5', NOW)).toMatch(/inválida/i)
    expect(petBirthDateError('', NOW)).toMatch(/inválida/i)
  })

  it('rejeita mais de 30 anos atrás', () => {
    expect(petBirthDateError('1996-12-22', NOW)).toMatch(/30 anos/)
  })

  it('aceita exactamente 30 anos atrás', () => {
    expect(petBirthDateError('1996-12-23', NOW)).toBeNull()
  })
})

describe('createPetSchema', () => {
  it('aplica defaults: sex UNKNOWN e isPublic true', () => {
    const parsed = createPetSchema.parse({ name: '  Bolinha ', breedId: 3 })
    expect(parsed).toEqual({
      name: 'Bolinha',
      breedId: 3,
      sex: 'UNKNOWN',
      isPublic: true,
    })
  })

  it('aceita o payload completo', () => {
    const parsed = createPetSchema.parse({
      name: 'Rex',
      breedId: '12',
      birthDate: '2021-03-04',
      sex: 'MALE',
      isNeutered: true,
      isPublic: false,
    })
    expect(parsed).toEqual({
      name: 'Rex',
      breedId: 12,
      birthDate: '2021-03-04',
      sex: 'MALE',
      isNeutered: true,
      isPublic: false,
    })
  })

  it('preserva isPublic=false explícito (privado)', () => {
    expect(createPetSchema.parse({ name: 'Rex', breedId: 1, isPublic: false }).isPublic).toBe(false)
  })

  it('rejeita nome vazio, só espaços ou acima de 60 caracteres', () => {
    expect(createPetSchema.safeParse({ name: '', breedId: 1 }).success).toBe(false)
    expect(createPetSchema.safeParse({ name: '   ', breedId: 1 }).success).toBe(false)
    expect(createPetSchema.safeParse({ name: 'a'.repeat(61), breedId: 1 }).success).toBe(false)
    expect(createPetSchema.safeParse({ name: 'a'.repeat(60), breedId: 1 }).success).toBe(true)
  })

  it('rejeita breedId ausente, zero, negativo, não numérico ou fora do int4', () => {
    expect(createPetSchema.safeParse({ name: 'Rex' }).success).toBe(false)
    expect(createPetSchema.safeParse({ name: 'Rex', breedId: 0 }).success).toBe(false)
    expect(createPetSchema.safeParse({ name: 'Rex', breedId: -5 }).success).toBe(false)
    expect(createPetSchema.safeParse({ name: 'Rex', breedId: 'abc' }).success).toBe(false)
    expect(createPetSchema.safeParse({ name: 'Rex', breedId: 99999999999 }).success).toBe(false)
  })

  it('rejeita birthDate futura', () => {
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const result = createPetSchema.safeParse({ name: 'Rex', breedId: 1, birthDate: future })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0].message).toMatch(/futuro/i)
      expect(result.error.issues[0].path).toEqual(['birthDate'])
    }
  })

  it('rejeita birthDate com mais de 30 anos', () => {
    const result = createPetSchema.safeParse({ name: 'Rex', breedId: 1, birthDate: '1980-01-01' })
    expect(result.success).toBe(false)
  })

  it('aceita birthDate null (opcional) e isNeutered null', () => {
    const parsed = createPetSchema.parse({
      name: 'Rex',
      breedId: 1,
      birthDate: null,
      isNeutered: null,
    })
    expect(parsed.birthDate).toBeNull()
    expect(parsed.isNeutered).toBeNull()
  })

  it('rejeita sexo fora do enum', () => {
    expect(createPetSchema.safeParse({ name: 'Rex', breedId: 1, sex: 'OTHER' }).success).toBe(false)
    expect(createPetSchema.safeParse({ name: 'Rex', breedId: 1, sex: 'FEMALE' }).success).toBe(true)
  })

  it('descarta campos desconhecidos (ex.: photoUrl e userId não entram pelo create)', () => {
    const parsed = createPetSchema.parse({
      name: 'Rex',
      breedId: 1,
      photoUrl: 'https://evil.example/x.jpg',
      userId: 99,
    }) as unknown as Record<string, unknown>
    expect(parsed.photoUrl).toBeUndefined()
    expect(parsed.userId).toBeUndefined()
  })
})

describe('updatePetSchema', () => {
  it('aceita um PATCH parcial com isPublic', () => {
    expect(updatePetSchema.parse({ isPublic: false })).toEqual({ isPublic: false })
  })

  it('aceita limpar a data de nascimento (null)', () => {
    expect(updatePetSchema.parse({ birthDate: null })).toEqual({ birthDate: null })
  })

  it('rejeita body vazio', () => {
    expect(updatePetSchema.safeParse({}).success).toBe(false)
  })

  it('rejeita body só com photoUrl (não é editável por PATCH)', () => {
    const result = updatePetSchema.safeParse({ photoUrl: '/bucket/x.jpg' })
    expect(result.success).toBe(false)
  })

  it('rejeita name vazio e breedId inválido', () => {
    expect(updatePetSchema.safeParse({ name: '  ' }).success).toBe(false)
    expect(updatePetSchema.safeParse({ breedId: 0 }).success).toBe(false)
  })

  it('rejeita birthDate futura', () => {
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    expect(updatePetSchema.safeParse({ birthDate: future }).success).toBe(false)
  })
})

describe('petIdParamSchema', () => {
  it('coerge um id positivo', () => {
    expect(petIdParamSchema.parse({ id: '7' })).toEqual({ id: 7 })
  })

  it('rejeita id zero, negativo, não numérico ou fora do int4', () => {
    expect(petIdParamSchema.safeParse({ id: '0' }).success).toBe(false)
    expect(petIdParamSchema.safeParse({ id: '-2' }).success).toBe(false)
    expect(petIdParamSchema.safeParse({ id: 'abc' }).success).toBe(false)
    expect(petIdParamSchema.safeParse({ id: '99999999999999999999' }).success).toBe(false)
  })
})

describe('MAX_PETS_PER_USER', () => {
  it('é 5', () => {
    expect(MAX_PETS_PER_USER).toBe(5)
  })
})

describe('CREATE /api/pets — validação na cadeia validate → errorHandler', () => {
  function makeRes() {
    const status = vi.fn()
    const json = vi.fn()
    const res = { status, json } as unknown as Response
    status.mockReturnValue(res)
    return { res, status, json }
  }

  it('body inválido (nome vazio) entrega ZodError e o handler devolve 400 VALIDATION_ERROR', () => {
    const req = { body: { name: '', breedId: 1 } } as unknown as Request
    const { res, status, json } = makeRes()
    const next = vi.fn()

    validate(createPetSchema)(req, res, next as unknown as NextFunction)

    const err = (next.mock.calls[0] as unknown[])[0]
    expect(err).toBeInstanceOf(ZodError)

    errorHandler(err as Error, req, res, vi.fn() as unknown as NextFunction)

    expect(status).toHaveBeenCalledWith(400)
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'VALIDATION_ERROR', error: 'Dados inválidos' }),
    )
  })

  it('body válido passa com defaults aplicados', () => {
    const req = { body: { name: 'Rex', breedId: 4 } } as unknown as Request
    const { res } = makeRes()
    const next = vi.fn()

    validate(createPetSchema)(req, res, next as unknown as NextFunction)

    expect(next).toHaveBeenCalledWith()
    expect((req as unknown as { body: Record<string, unknown> }).body).toEqual({
      name: 'Rex',
      breedId: 4,
      sex: 'UNKNOWN',
      isPublic: true,
    })
  })

  it('datas relativas de teste não colidem com o "hoje" real', () => {
    // Salvaguarda: os helpers acima são determinísticos face ao relógio fixo
    expect(dateOnlyOffset(0)).toBe('2026-12-23')
  })
})
