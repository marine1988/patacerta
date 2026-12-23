// ============================================
// PataCerta — Zod Schemas (Pedir um serviço)
// ============================================

import { z } from 'zod'
import { portuguesePhoneSchema } from './common.js'

export const serviceRequestStatusSchema = z.enum(['NEW', 'CONTACTED', 'CLOSED'])

export const serviceRequestFrequencySchema = z.enum(['uma vez', 'regular'], {
  message: 'Frequência inválida',
})

/** Data no formato `YYYY-MM-DD`, válida e não anterior a hoje (UTC). */
const desiredDateSchema = z
  .string()
  .trim()
  .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Data inválida (use AAAA-MM-DD)')
  .refine((v) => {
    if (v === '') return true
    const parsed = new Date(`${v}T00:00:00.000Z`)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === v
  }, 'Data inválida')
  .refine((v) => {
    if (v === '') return true
    return v >= new Date().toISOString().slice(0, 10)
  }, 'A data desejada não pode estar no passado')
  .transform((v) => (v === '' ? undefined : v))

const optionalText = (max: number, message?: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((v) => (v ? v : undefined))

export const createServiceRequestSchema = z.object({
  categoryId: z
    .number({ message: 'Escolha um tipo de serviço' })
    .int('Escolha um tipo de serviço')
    .positive('Escolha um tipo de serviço'),
  districtId: z
    .number({ message: 'Escolha um distrito' })
    .int('Escolha um distrito')
    .positive('Escolha um distrito'),
  municipalityId: z
    .number({ message: 'Escolha um concelho' })
    .int('Escolha um concelho')
    .positive('Escolha um concelho'),
  desiredDate: desiredDateSchema.optional(),
  frequency: z
    .union([serviceRequestFrequencySchema, z.literal('')])
    .optional()
    .transform((v) => (v === '' ? undefined : v)),
  petDetails: optionalText(500, 'Os detalhes do cão não podem exceder 500 caracteres'),
  message: z
    .string()
    .trim()
    .min(10, 'Descreva o pedido com pelo menos 10 caracteres')
    .max(2000, 'A mensagem não pode exceder 2000 caracteres'),
  contactName: z
    .string()
    .trim()
    .min(2, 'Indique o seu nome')
    .max(120, 'O nome não pode exceder 120 caracteres'),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email('Email inválido')
    .max(255, 'O email não pode exceder 255 caracteres'),
  contactPhone: portuguesePhoneSchema.optional(),
  consent: z.literal(true, { message: 'É necessário aceitar o tratamento dos dados' }),
})

export const listServiceRequestsQuerySchema = z.object({
  status: serviceRequestStatusSchema.optional(),
  page: z.coerce.number().int().positive().max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const updateServiceRequestStatusSchema = z.object({
  status: serviceRequestStatusSchema,
})

export type ServiceRequestStatusValue = z.infer<typeof serviceRequestStatusSchema>
export type CreateServiceRequestInput = z.infer<typeof createServiceRequestSchema>
export type ListServiceRequestsQuery = z.infer<typeof listServiceRequestsQuerySchema>
export type UpdateServiceRequestStatusInput = z.infer<typeof updateServiceRequestStatusSchema>
