import type { Locale } from '../i18n/routes'
import { INTL_LOCALE } from '../i18n/routes'

/** Tipos do contrato `/api/blog` (ver apps/api/src/modules/blog). */

export type BlogLang = 'pt' | 'en'

export interface BlogPostMeta {
  slug: string
  lang: BlogLang
  title: string
  excerpt: string
  /** Data ISO `YYYY-MM-DD`. */
  date: string
  author: string
  tags: string[]
  coverImage: string | null
  readingMinutes: number
}

export interface BlogTranslation {
  lang: BlogLang
  slug: string
}

export interface BlogPost extends BlogPostMeta {
  contentMd: string
  /**
   * "Resposta rápida" opcional (GEO §6.6) — 40–60 palavras no frontmatter do
   * artigo. `null`/ausente nos artigos antigos: o renderer não mostra a caixa.
   */
  quickAnswer?: string | null
  /** Versões no outro idioma com o slug REAL do par (vazio → sem alternates). */
  translations: BlogTranslation[]
}

/** Forma aceite por `usePageMeta({ alternatePaths })` para artigos de blog. */
export type BlogMetaAlternatesInput = { pt?: string; en?: string; xDefault?: string } | 'self'

/** Corpo de erro 404 de `GET /api/blog/:slug`. */
export interface BlogNotFoundBody {
  error?: string
  code?: string
  /** Slug real do par no idioma pedido, quando existe tradução. */
  translation?: BlogTranslation
}

export interface BlogListResponse {
  data: BlogPostMeta[]
  total: number
  lang: BlogLang
}

/** Path público de um artigo na sua língua (`/blog/<slug>` ou `/en/blog/<slug>`). */
export function blogTranslationPath(translation: BlogTranslation): string {
  return translation.lang === 'en' ? `/en/blog/${translation.slug}` : `/blog/${translation.slug}`
}

/** Path do índice do blog nesse idioma. */
export function blogIndexPath(lang: BlogLang): string {
  return lang === 'en' ? '/en/blog' : '/blog'
}

/**
 * Alternates hreflang de um artigo do blog a partir do par real devolvido
 * pela API (`translations`): um par PT↔EN declara os dois slugs (podem ser
 * diferentes via `translationOf`); sem par → `'self'` (só hreflang próprio).
 * `x-default` fica a cargo do `usePageMeta` (→ PT quando existe).
 */
export function blogPostAlternatePaths(post: BlogPost): BlogMetaAlternatesInput {
  const otherLang: BlogLang = post.lang === 'pt' ? 'en' : 'pt'
  const translation = post.translations.find((item) => item.lang === otherLang)
  if (!translation) return 'self'
  const ptSlug = post.lang === 'pt' ? post.slug : translation.slug
  const enSlug = post.lang === 'en' ? post.slug : translation.slug
  return { pt: `/blog/${ptSlug}`, en: `/en/blog/${enSlug}` }
}

/** Destinos do language switcher num artigo (idioma oposto → slug do par ou índice). */
export function blogSwitchTargets(
  post: BlogPost | null,
  locale: BlogLang,
): Partial<Record<BlogLang, string>> {
  const otherLang: BlogLang = locale === 'pt' ? 'en' : 'pt'
  const translation = post?.translations.find((item) => item.lang === otherLang)
  return {
    [otherLang]: translation ? blogTranslationPath(translation) : blogIndexPath(otherLang),
  }
}

/**
 * Extrai `translation` de um erro 404 `BLOG_POST_NOT_FOUND` (axios ou
 * objecto com `response.data`). Devolve `null` se não houver tradução válida
 * — nesse caso a página mostra o estado "artigo não encontrado".
 */
export function blogNotFoundTranslation(error: unknown): BlogTranslation | null {
  const data = (error as { response?: { data?: BlogNotFoundBody } } | null)?.response?.data
  if (!data || data.code !== 'BLOG_POST_NOT_FOUND') return null
  const translation = data.translation
  if (
    !translation ||
    typeof translation.slug !== 'string' ||
    !/^[a-z0-9-]+$/.test(translation.slug) ||
    (translation.lang !== 'pt' && translation.lang !== 'en')
  ) {
    return null
  }
  return { lang: translation.lang, slug: translation.slug }
}

/** Data ISO `YYYY-MM-DD` → data longa no locale (`pt-PT` / `en-GB`), 12:00 local. */
export function formatBlogDate(isoDate: string, locale: Locale = 'pt'): string {
  const parsed = new Date(`${isoDate}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed)
}
