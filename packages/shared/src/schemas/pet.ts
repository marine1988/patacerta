// ============================================
// PataCerta — Zod Schemas ("A minha matilha")
// ============================================
//
// Registo de cães do utilizador (Fase 1). O limite de 5 por utilizador é
// imposto no controller (transacção Serializable) — a constante vive aqui
// para a UI e a API partilharem o mesmo número.

import { z } from 'zod'
import { PetSex } from '../enums.js'

/** Máximo de cães registados por utilizador (limite de negócio). */
export const MAX_PETS_PER_USER = 5

/** Nome do cão: 1–60 caracteres (VarChar(60) na DB). */
export const MAX_PET_NAME_LENGTH = 60

/** Idade máxima aceite para a data de nascimento (razoabilidade). */
export const MAX_PET_AGE_YEARS = 30

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const INT4_MAX = 2147483647

/**
 * Data de "hoje" em Europe/Lisbon no formato `YYYY-MM-DD`.
 *
 * Usar o dia civil português (e não UTC) evita aceitar/rejeitar por um dia
 * de desvio entre o Verão (WEST, UTC+1) e o Inverno (WET, UTC+0) — um
 * utilizador que escolhe "hoje" às 00:30 de Verão não pode ver a data
 * rejeitada como "futura".
 */
function todayInLisbon(now: Date): string {
  // en-CA devolve ISO-like YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(now)
}

/**
 * Valida uma data de nascimento `YYYY-MM-DD` e devolve a mensagem de erro
 * (pt-PT) ou `null` se for válida.
 *
 * Regras: data de calendário real, não futura, e não anterior a 30 anos.
 * `now` é injectável para testes determinísticos.
 */
export function petBirthDateError(value: string, now: Date = new Date()): string | null {
  const match = DATE_ONLY_RE.exec(value)
  if (!match) return 'Data de nascimento inválida. Use o formato AAAA-MM-DD.'

  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return 'Data de nascimento inválida.'
  }

  const today = todayInLisbon(now)
  if (value > today) return 'A data de nascimento não pode estar no futuro.'

  // Limite inferior: o mesmo dia/mês, 30 anos antes (29 de Fevereiro passa a 1 de Março)
  const minDate = (() => {
    const [ty, tm, td] = today.split('-').map(Number)
    return new Date(Date.UTC(ty - MAX_PET_AGE_YEARS, tm - 1, td)).toISOString().slice(0, 10)
  })()
  if (value < minDate) {
    return `A data de nascimento não pode ter mais de ${MAX_PET_AGE_YEARS} anos.`
  }

  return null
}

/** Data de nascimento opcional: string `YYYY-MM-DD` validada ou `null`. */
const petBirthDateSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const error = petBirthDateError(value)
    if (error) ctx.addIssue({ code: 'custom', message: error })
  })

const petNameSchema = z
  .string()
  .trim()
  .min(1, 'Indique o nome do cão.')
  .max(MAX_PET_NAME_LENGTH, `O nome não pode ter mais de ${MAX_PET_NAME_LENGTH} caracteres.`)

const petBreedIdSchema = z.coerce
  .number()
  .int('Raça inválida.')
  .positive('Selecione uma raça.')
  .max(INT4_MAX, 'Raça inválida.')

export const createPetSchema = z.object({
  name: petNameSchema,
  breedId: petBreedIdSchema,
  birthDate: petBirthDateSchema.nullable().optional(),
  sex: z.nativeEnum(PetSex).default(PetSex.UNKNOWN),
  isNeutered: z.boolean().nullable().optional(),
  isPublic: z.boolean().default(true),
})

/**
 * PATCH parcial. `photoUrl` NÃO é aceite aqui (só pelos endpoints de foto);
 * chaves desconhecidas são removidas pelo Zod — um body só com `photoUrl`
 * falha o refine abaixo em vez de ser um no-op silencioso.
 */
export const updatePetSchema = z
  .object({
    name: petNameSchema.optional(),
    breedId: petBreedIdSchema.optional(),
    birthDate: petBirthDateSchema.nullable().optional(),
    sex: z.nativeEnum(PetSex).optional(),
    isNeutered: z.boolean().nullable().optional(),
    isPublic: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'Nada para actualizar.',
  })

/** `:id` numérico de um cão (int4 positivo). */
export const petIdParamSchema = z.object({
  id: z.coerce.number().int('ID inválido.').positive('ID inválido.').max(INT4_MAX, 'ID inválido.'),
})

export type CreatePetInput = z.infer<typeof createPetSchema>
export type UpdatePetInput = z.infer<typeof updatePetSchema>
export type PetIdParam = z.infer<typeof petIdParamSchema>
