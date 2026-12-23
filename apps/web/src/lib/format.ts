// ============================================
// PataCerta — Formatação partilhada
// ============================================
//
// Helpers de formatação de preço (EUR pt-PT) usados em vários
// pontos do diretório, mapa e dashboard.

export type ServicePriceUnit = 'FIXED' | 'HOURLY' | 'PER_SESSION'

export type PriceLocale = 'pt' | 'en'

/** Sufixo a anexar ao valor consoante a unidade de preço (PT). */
export const priceUnitSuffix: Record<ServicePriceUnit, string> = {
  FIXED: '',
  HOURLY: '/ hora',
  PER_SESSION: '/ sessão',
}

const PRICE_SUFFIX_BY_LOCALE: Record<PriceLocale, Record<ServicePriceUnit, string>> = {
  pt: priceUnitSuffix,
  en: { FIXED: '', HOURLY: '/ hour', PER_SESSION: '/ session' },
}

/**
 * Formata um valor em cêntimos como preço em EUR, com sufixo de unidade
 * quando aplicável. PT mantém o formato pt-PT (ex.: "12,50€ / hora");
 * EN usa `Intl` en-GB (ex.: "€12.50 / hour").
 */
export function formatPrice(
  cents: number,
  unit: ServicePriceUnit,
  locale: PriceLocale = 'pt',
): string {
  if (locale === 'en') {
    const value = new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'EUR',
    }).format(cents / 100)
    const suffix = PRICE_SUFFIX_BY_LOCALE.en[unit]
    return suffix ? `${value} ${suffix}` : value
  }
  const value = (cents / 100).toLocaleString('pt-PT', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const suffix = priceUnitSuffix[unit]
  return suffix ? `${value}€ ${suffix}` : `${value}€`
}

/**
 * Converte uma string introduzida pelo utilizador (ex.: "12,50" ou "12.5")
 * em cêntimos. Devolve `null` se o valor for inválido ou não positivo.
 */
export function parsePriceToCents(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.')
  if (!trimmed) return null
  const n = Number(trimmed)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(n * 100)
}

/**
 * Formata uma avaliação média que pode chegar como `number` **ou** como
 * `string`: os campos `Decimal` do Prisma (`Service.avgRating`,
 * `@db.Decimal(3,2)`) são serializados em JSON como string ("4.50"), e chamar
 * `.toFixed()` directamente sobre eles rebenta o render com
 * `s.avgRating.toFixed is not a function` (error boundary "Algo correu mal").
 *
 * Coage, valida (NaN/Infinity → `null`) e arredonda a `digits` casas.
 */
export function formatAvgRating(
  value: number | string | null | undefined,
  digits = 2,
): string | null {
  if (value == null) return null
  if (typeof value === 'string' && value.trim() === '') return null
  const n = typeof value === 'string' ? Number(value) : value
  if (!Number.isFinite(n)) return null
  return n.toFixed(digits)
}
