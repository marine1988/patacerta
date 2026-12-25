/**
 * Tabela central de rotas PT ↔ EN e utilitários de pathname.
 *
 * O locale é derivado do URL (fonte de verdade): `pt` no root (`/`) e `en`
 * com prefixo `/en`. As rotas EN usam caminhos ingleses equivalentes; os
 * params dinâmicos são preservados e a query string/hash viaja igual nos dois
 * idiomas (chaves de filtros/tabs não se traduzem).
 */

export type Locale = 'pt' | 'en'

export const LOCALES: readonly Locale[] = ['pt', 'en'] as const
export const DEFAULT_LOCALE: Locale = 'pt'

/** Chave de localStorage para lembrar a preferência (não força redirect). */
export const LOCALE_STORAGE_KEY = 'patacerta:locale'

/** Prefixo do locale não-default. */
export const EN_PREFIX = '/en'

/** Pares de rotas canónicos PT ↔ EN (com params `:nome` na mesma posição). */
export interface RoutePair {
  pt: string
  en: string
}

export const ROUTE_PAIRS: readonly RoutePair[] = [
  { pt: '/', en: '/en' },
  { pt: '/pesquisar', en: '/en/search' },
  { pt: '/simulador-raca', en: '/en/breed-simulator' },
  { pt: '/criador/:id', en: '/en/breeder/:id' },
  { pt: '/servicos/:id', en: '/en/services/:id' },
  { pt: '/servicos/:categoria/:distrito', en: '/en/services/:categoria/:distrito' },
  {
    pt: '/servicos/:categoria/:distrito/:municipio',
    en: '/en/services/:categoria/:distrito/:municipio',
  },
  { pt: '/blog', en: '/en/blog' },
  { pt: '/blog/:slug', en: '/en/blog/:slug' },
  { pt: '/feedback', en: '/en/feedback' },
  { pt: '/pedir-servico', en: '/en/request-service' },
  { pt: '/termos', en: '/en/terms' },
  { pt: '/politica-privacidade', en: '/en/privacy' },
  { pt: '/termos-pagamento', en: '/en/payment-terms' },
  { pt: '/perguntas-frequentes', en: '/en/faq' },
  { pt: '/sobre', en: '/en/about' },
  { pt: '/entrar', en: '/en/login' },
  { pt: '/registar', en: '/en/register' },
  { pt: '/recuperar-palavra-passe', en: '/en/reset-password' },
  { pt: '/verificar-email', en: '/en/verify-email' },
  { pt: '/area-pessoal', en: '/en/dashboard' },
  { pt: '/publicar', en: '/en/publish' },
  { pt: '/publicar/criador', en: '/en/publish/breeder' },
  { pt: '/publicar/servico', en: '/en/publish/service' },
  { pt: '/onboarding/criador', en: '/en/onboarding/breeder' },
  // Legacy PT `/servicos` (redirect → /pesquisar?tipo=servicos) tem espelho EN.
  { pt: '/servicos', en: '/en/services' },
] as const

/** Locale derivado do pathname (fonte de verdade). */
export function localeFromPath(pathname: string): Locale {
  if (typeof pathname === 'string') {
    if (pathname === EN_PREFIX || pathname.startsWith(`${EN_PREFIX}/`)) return 'en'
  }
  return 'pt'
}

/** `html[lang]` e valores de `hreflang` por locale. */
export const HTML_LANG: Record<Locale, string> = { pt: 'pt-PT', en: 'en' }

/** Valores de `og:locale` por locale. */
export const OG_LOCALE: Record<Locale, string> = { pt: 'pt_PT', en: 'en_GB' }

/** Locale para `Intl` (formatação de preços/datas). */
export const INTL_LOCALE: Record<Locale, string> = { pt: 'pt-PT', en: 'en-GB' }

function splitPathAndSuffix(input: string): { pathname: string; suffix: string } {
  const hashIndex = input.indexOf('#')
  const hash = hashIndex >= 0 ? input.slice(hashIndex) : ''
  const withoutHash = hashIndex >= 0 ? input.slice(0, hashIndex) : input
  const queryIndex = withoutHash.indexOf('?')
  const query = queryIndex >= 0 ? withoutHash.slice(queryIndex) : ''
  const pathname = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash
  return { pathname, suffix: query + hash }
}

function normalizePathname(pathname: string): string {
  let p = pathname.trim()
  if (!p) return '/'
  if (!p.startsWith('/')) p = `/${p}`
  // Remove duplicações e trailing slash (excepto root).
  p = p.replace(/\/{2,}/g, '/')
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1)
  return p
}

function matchPattern(pattern: string, pathname: string): string[] | null {
  const patternSegs = pattern.split('/').filter(Boolean)
  const pathSegs = pathname.split('/').filter(Boolean)
  if (patternSegs.length !== pathSegs.length) return null
  const params: string[] = []
  for (let i = 0; i < patternSegs.length; i++) {
    const pSeg = patternSegs[i]!
    const pathSeg = pathSegs[i]!
    if (pSeg.startsWith(':')) {
      params.push(pathSeg)
    } else if (pSeg !== pathSeg) {
      return null
    }
  }
  return params
}

function fillPattern(pattern: string, params: string[]): string {
  let index = 0
  return pattern
    .split('/')
    .map((seg) => (seg.startsWith(':') ? (params[index++] ?? '') : seg))
    .join('/')
}

/**
 * Converte um path para o equivalente no locale indicado.
 *
 * - Aceita paths em qualquer um dos idiomas (é idempotente: `localizePath(x, locale)`
 *   devolve um path desse locale; reaplicar devolve o mesmo path).
 * - Preserva query string e hash.
 * - Rotas desconhecidas: em EN levam prefixo `/en` (excepto `/admin*`, que é
 *   só PT); em PT é removido o prefixo `/en`.
 */
export function localizePath(path: string, locale: Locale): string {
  if (!path) return locale === 'en' ? EN_PREFIX : '/'
  // URLs absolutas e âncoras passam intactas.
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('#')) return path

  const { pathname: rawPathname, suffix } = splitPathAndSuffix(path)
  const pathname = normalizePathname(rawPathname)

  for (const pair of ROUTE_PAIRS) {
    const ptParams = matchPattern(pair.pt, pathname)
    if (ptParams) return `${fillPattern(pair[locale], ptParams)}${suffix}`
    const enParams = matchPattern(pair.en, pathname)
    if (enParams) return `${fillPattern(pair[locale], enParams)}${suffix}`
  }

  // Fallback: prefixar/retirar `/en` (admin fica sempre PT).
  if (locale === 'en') {
    if (pathname === EN_PREFIX || pathname.startsWith(`${EN_PREFIX}/`))
      return `${pathname}${suffix}`
    if (pathname === '/admin' || pathname.startsWith('/admin/')) return `${pathname}${suffix}`
    return `${EN_PREFIX}${pathname === '/' ? '' : pathname}${suffix}`
  }

  if (pathname === EN_PREFIX) return `/${suffix}`
  if (pathname.startsWith(`${EN_PREFIX}/`)) {
    const stripped = pathname.slice(EN_PREFIX.length)
    return `${stripped || '/'}${suffix}`
  }
  return `${pathname}${suffix}`
}

/** Pathname normalizado para a forma PT (para comparar rotas activas). */
export function normalizeToPtPath(pathname: string): string {
  const localized = localizePath(pathname, 'pt')
  const { pathname: clean } = splitPathAndSuffix(localized)
  return normalizePathname(clean)
}

/** Prefixo de idioma para links internos (ex.: `''` ou `/en`). */
export function localePrefix(locale: Locale): string {
  return locale === 'en' ? EN_PREFIX : ''
}

/**
 * Lê a preferência persistida (usada apenas ao decidir para onde o switcher
 * aponta; nunca provoca redirect automático no `/`).
 */
export function readStoredLocale(): Locale | null {
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    return raw === 'en' || raw === 'pt' ? raw : null
  } catch {
    return null
  }
}

/** Persiste a preferência de idioma escolhida pelo utilizador. */
export function rememberLocale(locale: Locale): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    // localStorage indisponível (modo privado restrito) — ignorar.
  }
}
