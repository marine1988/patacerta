/** Tipos do contrato `/api/blog` (ver apps/api/src/modules/blog). */

export interface BlogPostMeta {
  slug: string
  title: string
  excerpt: string
  /** Data ISO `YYYY-MM-DD`. */
  date: string
  author: string
  tags: string[]
  coverImage: string | null
  readingMinutes: number
}

export interface BlogPost extends BlogPostMeta {
  contentMd: string
}

export interface BlogListResponse {
  data: BlogPostMeta[]
  total: number
}

/** Data ISO `YYYY-MM-DD` → data longa pt-PT (12:00 local para nunca mudar de dia). */
export function formatBlogDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return isoDate
  return new Intl.DateTimeFormat('pt-PT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed)
}
