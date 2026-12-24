// ============================================
// PataCerta — Shared Constants
// ============================================

/**
 * Version of the Terms of Service / Privacy Policy currently in force.
 * Bump (ISO date) whenever legal text changes; ConsentLog rows record the
 * version the user accepted so we can prove specific consent.
 */
export const TERMS_VERSION = '2026-01-01'

/**
 * Consent types stored in `consent_logs.consent_type`.
 * Format: `<TYPE>:<version>` so we can prove user accepted a specific text.
 */
export const CONSENT_TYPE = {
  TERMS: 'TERMS',
  PRIVACY: 'PRIVACY',
  SERVICE_REQUEST: 'SERVICE_REQUEST',
} as const

export type ConsentType = (typeof CONSENT_TYPE)[keyof typeof CONSENT_TYPE]

/**
 * Version of the consent text shown in the «Pedir um serviço» wizard
 * ("Autorizo a PataCerta a usar estes dados…"). Bump (ISO date) whenever
 * that copy changes; each ServiceRequestConsent row records it.
 */
export const SERVICE_REQUEST_CONSENT_VERSION = '2026-12-24'

/**
 * Perfil do serviço (paridade Dogggo) — allowlists partilhadas entre API
 * (validação Zod) e Web (checkboxes do formulário, filtros e badges).
 *
 * Guardadas em `Service.languages` / `amenities` / `servicesOffered` como
 * `String[]`, para evitar texto livre e permitir filtro `has` no Postgres.
 * Os códigos são estáveis; as etiquetas pt-PT vivem na Web
 * (`apps/web/src/lib/serviceProfile.ts`).
 */
export const SERVICE_LANGUAGE_CODES = ['pt', 'en', 'es', 'fr'] as const
export type ServiceLanguageCode = (typeof SERVICE_LANGUAGE_CODES)[number]

export const SERVICE_AMENITY_CODES = [
  'casa',
  'jardim',
  'sem_outros_animais',
  'transporte',
  'supervisao_24h',
] as const
export type ServiceAmenityCode = (typeof SERVICE_AMENITY_CODES)[number]

export const SERVICE_OFFERED_CODES = [
  'passeio_individual',
  'passeio_grupo',
  'treino_basico',
  'treino_comportamento',
  'estadia_dia',
  'estadia_noite',
] as const
export type ServiceOfferedCode = (typeof SERVICE_OFFERED_CODES)[number]

/** Limites do `Service.maxDogs` (máximo de cães em simultâneo). */
export const SERVICE_MAX_DOGS_MIN = 1
export const SERVICE_MAX_DOGS_MAX = 20
