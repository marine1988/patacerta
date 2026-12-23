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

export const SERVICE_LANGUAGE_LABELS_EN: Record<ServiceLanguageCode, string> = {
  pt: 'Portuguese',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
}

export const SERVICE_AMENITY_LABELS_EN: Record<ServiceAmenityCode, string> = {
  casa: 'At the provider’s home',
  jardim: 'Garden or yard',
  sem_outros_animais: 'No other animals at home',
  transporte: 'Transport included',
  supervisao_24h: '24 h supervision',
}

export const SERVICE_OFFERED_LABELS_EN: Record<ServiceOfferedCode, string> = {
  passeio_individual: 'Individual walk',
  passeio_grupo: 'Group walk',
  treino_basico: 'Basic training',
  treino_comportamento: 'Behavioural training',
  estadia_dia: 'Day stay',
  estadia_noite: 'Overnight stay',
}

export type ServiceProfileLocale = 'pt' | 'en'

/** Código desconhecido (ex.: valor de uma versão futura) cai no próprio código. */
export function languageLabel(code: string, locale: ServiceProfileLocale = 'pt'): string {
  const map = locale === 'en' ? SERVICE_LANGUAGE_LABELS_EN : SERVICE_LANGUAGE_LABELS
  return map[code as ServiceLanguageCode] ?? code
}

export function amenityLabel(code: string, locale: ServiceProfileLocale = 'pt'): string {
  const map = locale === 'en' ? SERVICE_AMENITY_LABELS_EN : SERVICE_AMENITY_LABELS
  return map[code as ServiceAmenityCode] ?? code
}

export function offeredLabel(code: string, locale: ServiceProfileLocale = 'pt'): string {
  const map = locale === 'en' ? SERVICE_OFFERED_LABELS_EN : SERVICE_OFFERED_LABELS
  return map[code as ServiceOfferedCode] ?? code
}

export function serviceLanguageOptions(locale: ServiceProfileLocale = 'pt') {
  return SERVICE_LANGUAGE_CODES.map((code) => ({ value: code, label: languageLabel(code, locale) }))
}

export function serviceAmenityOptions(locale: ServiceProfileLocale = 'pt') {
  return SERVICE_AMENITY_CODES.map((code) => ({ value: code, label: amenityLabel(code, locale) }))
}

export function serviceOfferedOptions(locale: ServiceProfileLocale = 'pt') {
  return SERVICE_OFFERED_CODES.map((code) => ({ value: code, label: offeredLabel(code, locale) }))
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
