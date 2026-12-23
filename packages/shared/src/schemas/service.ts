// ============================================
// PataCerta — Zod Schemas (Services)
// ============================================

import { z } from 'zod'
import { PriceUnit, ServiceStatus } from '../enums.js'
import {
  SERVICE_AMENITY_CODES,
  SERVICE_LANGUAGE_CODES,
  SERVICE_MAX_DOGS_MAX,
  SERVICE_MAX_DOGS_MIN,
  SERVICE_OFFERED_CODES,
} from '../constants.js'
import { optionalUrlSchema, portuguesePhoneSchema } from './common.js'

/**
 * Preço em cêntimos. Obrigatório no MVP.
 * Máx 9999,99€ (999999 cêntimos) — suficiente para o mercado-alvo.
 */
export const priceCentsSchema = z
  .number()
  .int('Preço deve ser um número inteiro de cêntimos')
  .positive('Preço deve ser positivo')
  .max(999999, 'Preço máximo é 9999,99€')

// ── Perfil do serviço (allowlists partilhadas) ────────────────────────
// Os valores são validados contra as allowlists de `constants.ts`; nada de
// texto livre. Listas nunca repetem códigos (o formulário já não os duplica,
// mas a API é a fronteira de confiança).

const uniqueLanguageList = z
  .array(z.enum(SERVICE_LANGUAGE_CODES, { message: 'Idioma inválido' }))
  .max(SERVICE_LANGUAGE_CODES.length, `Máximo ${SERVICE_LANGUAGE_CODES.length} idiomas`)
  .refine((arr) => new Set(arr).size === arr.length, 'Não repita o mesmo idioma')

const uniqueAmenityList = z
  .array(z.enum(SERVICE_AMENITY_CODES, { message: 'Comodidade inválida' }))
  .max(SERVICE_AMENITY_CODES.length, `Máximo ${SERVICE_AMENITY_CODES.length} comodidades`)
  .refine((arr) => new Set(arr).size === arr.length, 'Não repita a mesma comodidade')

const uniqueOfferedList = z
  .array(z.enum(SERVICE_OFFERED_CODES, { message: 'Serviço oferecido inválido' }))
  .max(SERVICE_OFFERED_CODES.length, `Máximo ${SERVICE_OFFERED_CODES.length} serviços oferecidos`)
  .refine((arr) => new Set(arr).size === arr.length, 'Não repita o mesmo serviço oferecido')

export const serviceLanguagesSchema = uniqueLanguageList
export const serviceAmenitiesSchema = uniqueAmenityList
export const serviceOfferedSchema = uniqueOfferedList

/** Máximo de cães em simultâneo (opcional; `null` limpa na edição). */
export const serviceMaxDogsSchema = z
  .number()
  .int('Máximo de cães deve ser um número inteiro')
  .min(
    SERVICE_MAX_DOGS_MIN,
    `Máximo de cães entre ${SERVICE_MAX_DOGS_MIN} e ${SERVICE_MAX_DOGS_MAX}`,
  )
  .max(
    SERVICE_MAX_DOGS_MAX,
    `Máximo de cães entre ${SERVICE_MAX_DOGS_MIN} e ${SERVICE_MAX_DOGS_MAX}`,
  )
  .nullable()
  .optional()

export const createServiceSchema = z.object({
  categoryId: z.number().int().positive(),
  title: z.string().trim().min(5, 'Título demasiado curto').max(200),
  description: z
    .string()
    .trim()
    .min(50, 'Descrição demasiado curta — escreva pelo menos 50 caracteres')
    .max(5000),
  priceCents: priceCentsSchema,
  priceUnit: z.nativeEnum(PriceUnit),
  districtId: z.number().int().positive(),
  municipalityId: z.number().int().positive(),
  addressLine: z.string().trim().max(255).optional(),
  serviceRadiusKm: z.number().int().min(1).max(100).optional(),
  website: optionalUrlSchema.optional(),
  phone: portuguesePhoneSchema.optional(),
  coverageMunicipalityIds: z.array(z.number().int().positive()).max(10).optional(),
  // Perfil do serviço (opcional; em falta a API grava [] / null).
  languages: serviceLanguagesSchema.optional(),
  amenities: serviceAmenitiesSchema.optional(),
  servicesOffered: serviceOfferedSchema.optional(),
  maxDogs: serviceMaxDogsSchema,
})

export const updateServiceSchema = createServiceSchema.partial()

/**
 * Sort order for listing.
 * - recent: por publishedAt DESC
 * - price_asc / price_desc: priceCents
 * - rating: avgRating DESC (reserved — reviews fora do MVP)
 * - distance: por distancia ao ponto (lat,lng) ASC. Requer lat+lng+radiusKm.
 */
export const listServicesQuerySchema = z.object({
  categoryId: z.coerce.number().int().positive().optional(),
  districtId: z.coerce.number().int().positive().optional(),
  municipalityId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(200).optional(),
  priceMin: z.coerce.number().int().nonnegative().optional(),
  priceMax: z.coerce.number().int().nonnegative().optional(),
  // Perfil do serviço: filtros por código da allowlist (um valor de cada vez,
  // como categoryId/districtId). Valores fora da allowlist → 400 VALIDATION_ERROR.
  language: z.enum(SERVICE_LANGUAGE_CODES, { message: 'Idioma inválido' }).optional(),
  amenity: z.enum(SERVICE_AMENITY_CODES, { message: 'Comodidade inválida' }).optional(),
  offered: z.enum(SERVICE_OFFERED_CODES, { message: 'Serviço oferecido inválido' }).optional(),
  // Raio geográfico opcional. Os três campos têm de ser fornecidos em conjunto.
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().positive().max(500).optional(),
  sort: z
    .enum(['recent', 'price_asc', 'price_desc', 'rating', 'distance'])
    .optional()
    .default('recent'),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(120).optional().default(20),
})

/**
 * Map view: lightweight payload with bounding box filter. No pagination.
 */
export const mapServicesQuerySchema = z.object({
  categoryId: z.coerce.number().int().positive().optional(),
  districtId: z.coerce.number().int().positive().optional(),
  municipalityId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(200).optional(),
  priceMin: z.coerce.number().int().nonnegative().optional(),
  priceMax: z.coerce.number().int().nonnegative().optional(),
  minLat: z.coerce.number().min(-90).max(90).optional(),
  maxLat: z.coerce.number().min(-90).max(90).optional(),
  minLng: z.coerce.number().min(-180).max(180).optional(),
  maxLng: z.coerce.number().min(-180).max(180).optional(),
  limit: z.coerce.number().int().positive().max(500).optional().default(200),
})

export const publishServiceSchema = z.object({}).strict()
export const pauseServiceSchema = z.object({}).strict()

/**
 * Reorder photos of a service. The client envia a ordem completa desejada.
 * Backend valida que photoIds correspondem exactamente \u00e0s fotos do servi\u00e7o
 * (mesmo conjunto, sem duplicados, sem extras) e aplica os novos sortOrder
 * em transac\u00e7\u00e3o.
 */
export const reorderServicePhotosSchema = z.object({
  photoIds: z
    .array(z.number().int().positive())
    .min(1, 'Indique pelo menos uma foto')
    .max(8, 'M\u00e1ximo 8 fotos'),
})

export const reportServiceSchema = z.object({
  reason: z.string().trim().min(20, 'Indique um motivo com pelo menos 20 caracteres').max(500),
})

export const contactServiceSchema = z.object({
  subject: z.string().trim().min(3, 'Assunto demasiado curto').max(200),
  body: z.string().trim().min(20, 'Escreva uma mensagem com pelo menos 20 caracteres').max(5000),
})

/**
 * Admin: resolve/dismiss service report.
 */
export const resolveServiceReportSchema = z.object({
  resolution: z
    .string()
    .trim()
    .min(15, 'Descreva a resolução com pelo menos 15 caracteres')
    .max(500),
})

export const suspendServiceSchema = z.object({
  reason: z.string().trim().min(15, 'Indique um motivo com pelo menos 15 caracteres').max(500),
})

export type CreateServiceInput = z.infer<typeof createServiceSchema>
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>
export type MapServicesQuery = z.infer<typeof mapServicesQuerySchema>
export type ReportServiceInput = z.infer<typeof reportServiceSchema>
export type ContactServiceInput = z.infer<typeof contactServiceSchema>
export type ResolveServiceReportInput = z.infer<typeof resolveServiceReportSchema>
export type SuspendServiceInput = z.infer<typeof suspendServiceSchema>
export type ReorderServicePhotosInput = z.infer<typeof reorderServicePhotosSchema>

/** Runtime status transitions (guard in service layer). */
export const SERVICE_STATUS_TRANSITIONS: Record<ServiceStatus, ServiceStatus[]> = {
  [ServiceStatus.DRAFT]: [ServiceStatus.ACTIVE],
  [ServiceStatus.ACTIVE]: [ServiceStatus.PAUSED, ServiceStatus.SUSPENDED],
  [ServiceStatus.PAUSED]: [ServiceStatus.ACTIVE, ServiceStatus.SUSPENDED],
  [ServiceStatus.SUSPENDED]: [],
}
