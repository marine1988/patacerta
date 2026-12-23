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
  /** Versões no outro idioma com o mesmo slug (vazio → sem alternates). */
  translations: BlogTranslation[]
}

/** Forma aceite por `usePageMeta({ alternatePaths })` para artigos de blog. */
export type BlogMetaAlternatesInput = { pt?: string; en?: string; xDefault?: string } | 'self'

export interface BlogListResponse {
  data: BlogPostMeta[]
  total: number
  lang: BlogLang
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
