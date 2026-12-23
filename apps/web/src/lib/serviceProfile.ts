// ============================================
// PataCerta — Perfil do serviço (etiquetas pt-PT + opções de UI)
// ============================================
//
// Os códigos das allowlists vivem em `@patacerta/shared`
// (SERVICE_LANGUAGE_CODES / SERVICE_AMENITY_CODES / SERVICE_OFFERED_CODES).
// Aqui ficam as etiquetas pt-PT usadas no formulário do dashboard, nos badges
// do detalhe e nos filtros da pesquisa — uma única fonte para não haver copy
// divergente entre ecrãs.

import {
  SERVICE_AMENITY_CODES,
  SERVICE_LANGUAGE_CODES,
  SERVICE_OFFERED_CODES,
  type ServiceAmenityCode,
  type ServiceLanguageCode,
  type ServiceOfferedCode,
} from '@patacerta/shared'

export const SERVICE_LANGUAGE_LABELS: Record<ServiceLanguageCode, string> = {
  pt: 'Português',
  en: 'Inglês',
  es: 'Espanhol',
  fr: 'Francês',
}

export const SERVICE_AMENITY_LABELS: Record<ServiceAmenityCode, string> = {
  casa: 'Em casa do prestador',
  jardim: 'Jardim ou quintal',
  sem_outros_animais: 'Sem outros animais em casa',
  transporte: 'Transporte incluído',
  supervisao_24h: 'Supervisão 24 h',
}

export const SERVICE_OFFERED_LABELS: Record<ServiceOfferedCode, string> = {
  passeio_individual: 'Passeio individual',
  passeio_grupo: 'Passeio em grupo',
  treino_basico: 'Treino básico',
  treino_comportamento: 'Treino comportamental',
  estadia_dia: 'Estadia durante o dia',
  estadia_noite: 'Estadia durante a noite',
}

/** Código desconhecido (ex.: valor de uma versão futura) cai no próprio código. */
export function languageLabel(code: string): string {
  return SERVICE_LANGUAGE_LABELS[code as ServiceLanguageCode] ?? code
}

export function amenityLabel(code: string): string {
  return SERVICE_AMENITY_LABELS[code as ServiceAmenityCode] ?? code
}

export function offeredLabel(code: string): string {
  return SERVICE_OFFERED_LABELS[code as ServiceOfferedCode] ?? code
}

export const SERVICE_LANGUAGE_OPTIONS = SERVICE_LANGUAGE_CODES.map((code) => ({
  value: code,
  label: SERVICE_LANGUAGE_LABELS[code],
}))

export const SERVICE_AMENITY_OPTIONS = SERVICE_AMENITY_CODES.map((code) => ({
  value: code,
  label: SERVICE_AMENITY_LABELS[code],
}))

export const SERVICE_OFFERED_OPTIONS = SERVICE_OFFERED_CODES.map((code) => ({
  value: code,
  label: SERVICE_OFFERED_LABELS[code],
}))
