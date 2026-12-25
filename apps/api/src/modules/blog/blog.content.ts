import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cacheGetOrSet } from '../../lib/cache.js'

/**
 * Fonte única do conteúdo do blog: ficheiros Markdown versionados em
 * `apps/api/content/blog/<slug>.md`.
 *
 * Este módulo é puro (sem Prisma, sem Express) para poder ser usado tanto
 * pelo router do blog como pelo `sitemap.router.ts` — e testado sem base de
 * dados. O frontmatter é deliberadamente um parser simples `chave: valor`
 * (sem dependência YAML): o contrato editorial é pequeno e fixo, ver
 * `docs/BLOG.md`.
 */

export const BLOG_SLUG_RE = /^[a-z0-9-]+$/

/** Idiomas do blog: artigos PT (default) e EN. */
export type BlogLang = 'pt' | 'en'
export const BLOG_LANGS: readonly BlogLang[] = ['pt', 'en'] as const
export const DEFAULT_BLOG_LANG: BlogLang = 'pt'

/**
 * Interpreta o campo `lang` do frontmatter: ausente/vazio → `pt`;
 * `pt`/`en` (case-insensitive) → valor; qualquer outro → `null` (post inválido).
 */
export function parseBlogLang(raw: string | undefined): BlogLang | null {
  const value = (raw ?? '').trim().toLowerCase()
  if (!value) return DEFAULT_BLOG_LANG
  if (value === 'pt' || value === 'en') return value
  return null
}

const DEFAULT_AUTHOR = 'Equipa PataCerta'
const WORDS_PER_MINUTE = 200
const BLOG_CACHE_TTL_MS = 60 * 1000
const MAX_EXCERPT_CHARS = 200

export interface BlogPostMeta {
  slug: string
  lang: BlogLang
  title: string
  excerpt: string
  date: string
  author: string
  tags: string[]
  coverImage: string | null
  readingMinutes: number
}

export interface BlogPost extends BlogPostMeta {
  contentMd: string
  /**
   * "Resposta rápida" (GEO §6.6): resumo de 40–60 palavras no frontmatter
   * `quickAnswer`, opcional. `null` quando ausente — os artigos antigos
   * ficam exactamente iguais (retrocompatível). O renderer do web mostra-o
   * numa caixa de destaque logo após o título e o `llms-full.txt` inclui-o.
   */
  quickAnswer: string | null
  /**
   * Slug PT do artigo original declarado no frontmatter `translationOf`
   * (só em posts `lang: en`; `null` se ausente ou inválido). Directiva
   * interna de pairing — não sai nas respostas públicas da API.
   */
  translationOf: string | null
}

/** Referência a uma versão traduzida (lançada no detalhe e no 404). */
export interface BlogTranslation {
  lang: BlogLang
  slug: string
}

/** Par de traduções PT↔EN (um dos lados pode faltar). */
export interface BlogPair {
  pt?: BlogPost
  en?: BlogPost
}

/** Resultado do parse de um ficheiro: `draft` fica visível para o loader filtrar. */
export interface ParsedBlogPost extends BlogPost {
  draft: boolean
}

const moduleDir = path.dirname(fileURLToPath(import.meta.url))

/**
 * Resolve o diretório de conteúdo em runtime.
 *
 * Ordem:
 *  1. `BLOG_CONTENT_DIR` (override explícito — testes e operações);
 *  2. caminho relativo ao módulo: `../../..` a partir de
 *     `apps/api/{src,dist}/modules/blog` → `apps/api/content/blog` (dev e
 *     imagem Docker `/app/apps/api/content/blog` têm a mesma profundidade);
 *  3. `apps/api/content/blog` / `content/blog` relativos ao cwd.
 */
export function resolveBlogContentDir(): string {
  const override = process.env.BLOG_CONTENT_DIR?.trim()
  if (override) return path.resolve(override)

  const candidates = [
    path.resolve(moduleDir, '../../../content/blog'),
    path.resolve(process.cwd(), 'apps/api/content/blog'),
    path.resolve(process.cwd(), 'content/blog'),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }
  return candidates[0]!
}

function stripQuotes(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'")
    }
  }
  return trimmed
}

export interface SplitMarkdown {
  frontmatter: Record<string, string>
  contentMd: string
}

/**
 * Separa o bloco de frontmatter (`---` no topo, fechado por `---`) do corpo
 * Markdown. Sem frontmatter válido devolve `frontmatter: {}` e o texto todo
 * como conteúdo (o post falha na validação por falta de título/data).
 */
export function splitFrontmatter(raw: string): SplitMarkdown {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  if (!text.startsWith('---')) {
    return { frontmatter: {}, contentMd: text.trim() }
  }
  const lines = text.split('\n')
  let end = -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i]!.trim() === '---') {
      end = i
      break
    }
  }
  if (end === -1) {
    return { frontmatter: {}, contentMd: text.trim() }
  }

  const frontmatter: Record<string, string> = {}
  for (const line of lines.slice(1, end)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const colon = trimmed.indexOf(':')
    if (colon <= 0) continue
    const key = trimmed.slice(0, colon).trim()
    const value = trimmed.slice(colon + 1).trim()
    frontmatter[key] = stripQuotes(value)
  }

  return {
    frontmatter,
    contentMd: lines
      .slice(end + 1)
      .join('\n')
      .trim(),
  }
}

/** `tags: [a, b]` ou `tags: a, b` → `['a', 'b']`. */
export function parseTags(raw: string | undefined): string[] {
  if (!raw) return []
  let inner = raw.trim()
  if (inner.startsWith('[') && inner.endsWith(']')) inner = inner.slice(1, -1)
  return inner
    .split(',')
    .map((tag) => stripQuotes(tag))
    .filter((tag) => tag.length > 0)
}

/** Data ISO `YYYY-MM-DD` e dia real do calendário (rejeita 2026-02-31). */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map((n) => Number(n)) as [number, number, number]
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

export function countWords(contentMd: string): number {
  const words = contentMd.trim().split(/\s+/)
  return words.filter((word) => /[\p{L}\p{N}]/u.test(word)).length
}

/** `ceil(palavras / 200)`, mínimo 1. */
export function readingMinutes(contentMd: string): number {
  return Math.max(1, Math.ceil(countWords(contentMd) / WORDS_PER_MINUTE))
}

/** Primeiro parágrafo útil, truncado — fallback quando o frontmatter não traz excerpt. */
function deriveExcerpt(contentMd: string): string {
  const paragraph = contentMd
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split('\n')
        .filter((line) => !/^\s*(#{1,6}\s|```|>|[-*+]\s|\d+[.)]\s)/.test(line))
        .map((line) => line.replace(/[*_`\[\]]/g, ''))
        .join(' '),
    )
    .map((block) => block.replace(/\s+/g, ' ').trim())
    .find((block) => block.length > 0)

  if (!paragraph) return ''
  if (paragraph.length <= MAX_EXCERPT_CHARS) return paragraph
  const cut = paragraph.slice(0, MAX_EXCERPT_CHARS - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/**
 * Faz o parse de um ficheiro `.md` do blog. Devolve `null` se o post for
 * inválido (sem título, data inválida, slug fora de `[a-z0-9-]+`, sem corpo)
 * — o loader ignora-o com um aviso em vez de rebentar a listagem inteira.
 *
 * O `slug` do frontmatter ganha ao nome do ficheiro; se faltar, deriva-se do
 * nome (`bem-vindo.md` → `bem-vindo`).
 */
export function parseBlogPost(filename: string, raw: string): ParsedBlogPost | null {
  const { frontmatter: fm, contentMd } = splitFrontmatter(raw)

  const fileSlug = filename.replace(/\.md$/i, '').trim().toLowerCase()
  const slug = (fm.slug ?? '').trim() || fileSlug
  if (!BLOG_SLUG_RE.test(slug)) return null

  const title = (fm.title ?? '').trim()
  if (!title) return null

  const date = (fm.date ?? '').trim()
  if (!isValidIsoDate(date)) return null

  const lang = parseBlogLang(fm.lang)
  if (!lang) return null

  // `translationOf` só é válido em artigos EN e aponta para o slug PT do
  // original. Valor inválido/em PT é ignorado (aviso) sem descartar o post.
  const translationRaw = (fm.translationOf ?? '').trim()
  let translationOf: string | null = null
  if (translationRaw) {
    if (lang !== 'en') {
      console.warn(`[blog] translationOf ignorado (só válido em artigos lang: en): ${filename}`)
    } else if (!BLOG_SLUG_RE.test(translationRaw)) {
      console.warn(`[blog] translationOf inválido (esperado [a-z0-9-]+): ${filename}`)
    } else {
      translationOf = translationRaw
    }
  }

  const content = contentMd.trim()
  if (!content) return null

  const excerpt = (fm.excerpt ?? '').trim() || deriveExcerpt(content)
  const author = (fm.author ?? '').trim() || DEFAULT_AUTHOR
  const tags = parseTags(fm.tags)
  const coverRaw = (fm.coverImage ?? '').trim()
  const coverImage = coverRaw.length > 0 ? coverRaw : null
  const quickAnswerRaw = (fm.quickAnswer ?? '').replace(/\s+/g, ' ').trim()
  const quickAnswer = quickAnswerRaw.length > 0 ? quickAnswerRaw : null
  const draft = /^(true|1|yes)$/i.test((fm.draft ?? '').trim())

  return {
    slug,
    lang,
    title,
    excerpt,
    date,
    author,
    tags,
    coverImage,
    readingMinutes: readingMinutes(content),
    contentMd: content,
    quickAnswer,
    draft,
    translationOf,
  }
}

/** Lê os `.md` de um diretório (não recursivo) e devolve os posts válidos. */
function readPostsFromDir(dir: string): ParsedBlogPost[] {
  let entries: string[]
  try {
    entries = fs.readdirSync(dir)
  } catch {
    return []
  }

  const posts: ParsedBlogPost[] = []
  for (const filename of entries.filter((name) => /\.md$/i.test(name)).sort()) {
    let raw: string
    try {
      raw = fs.readFileSync(path.join(dir, filename), 'utf8')
    } catch (err) {
      console.warn(`[blog] não foi possível ler ${filename}:`, err)
      continue
    }
    const parsed = parseBlogPost(filename, raw)
    if (!parsed) {
      console.warn(`[blog] post ignorado (frontmatter inválido): ${filename}`)
      continue
    }
    posts.push(parsed)
  }
  return posts
}

/**
 * Lê todos os posts publicados de um diretório: os `.md` na raiz (PT por
 * omissão) e os de `en/` (artigos EN, com `lang: en` no frontmatter — a
 * subpasta permite o mesmo `slug` nos dois idiomas para os pares hreflang).
 * Exclui drafts e inválidos, e ordena por `date` descendente (empate: slug e
 * idioma ascendentes — determinístico entre deploys/ambientes).
 */
export function loadPublishedPostsFromDir(dir: string): BlogPost[] {
  const parsed = [...readPostsFromDir(dir), ...readPostsFromDir(path.join(dir, 'en'))]
  const seen = new Set<string>()
  const posts: BlogPost[] = []
  for (const p of parsed) {
    if (p.draft) continue
    const key = `${p.lang}:${p.slug}`
    if (seen.has(key)) {
      console.warn(`[blog] slug duplicado para ${p.lang} ignorado: ${p.slug}`)
      continue
    }
    seen.add(key)
    const { draft: _draft, ...post } = p
    posts.push(post)
  }

  const sorted = posts.sort(
    (a, b) =>
      b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug) || a.lang.localeCompare(b.lang),
  )
  // Valida `translationOf` órfãos uma vez por carregamento (não por pedido):
  // o aviso sai no log mas o artigo continua publicado e listado.
  resolveBlogPairs(sorted, { warn: true })
  return sorted
}

/**
 * Resolve os pares de tradução PT↔EN a partir dos posts publicados.
 *
 * - EN com `translationOf` → par com o PT desse slug (`translationOf` ganha
 *   à regra same-slug, mesmo que exista um PT com o slug do EN).
 * - EN sem `translationOf` → par same-slug se existir PT com o mesmo slug.
 * - `translationOf` que aponta para um PT inexistente → artigo sem par (não
 *   cai para same-slug) + aviso quando `warn`.
 * - Cada PT emparelha no máximo com um EN (primeiro EN por `slug`; os
 *   restantes ficam isolados + aviso quando `warn`).
 *
 * Ordem determinística: pares com PT (por slug PT) e depois EN isolados
 * (por slug EN) — não depende da ordem de leitura do filesystem.
 */
export function resolveBlogPairs(posts: BlogPost[], opts?: { warn?: boolean }): BlogPair[] {
  const warn = opts?.warn ? console.warn.bind(console) : null
  const ptPosts = posts
    .filter((post) => post.lang === 'pt')
    .sort((a, b) => a.slug.localeCompare(b.slug))
  const enPosts = posts
    .filter((post) => post.lang === 'en')
    .sort((a, b) => a.slug.localeCompare(b.slug))

  const pairs: BlogPair[] = ptPosts.map((pt) => ({ pt }))
  const pairByPtSlug = new Map(pairs.map((pair) => [pair.pt!.slug, pair]))
  const ptBySlug = new Map(ptPosts.map((post) => [post.slug, post]))
  const isolatedEn: BlogPost[] = []

  for (const en of enPosts) {
    let target: BlogPost | undefined
    if (en.translationOf) {
      target = ptBySlug.get(en.translationOf)
      if (!target) {
        warn?.(
          `[blog] translationOf aponta para um artigo PT inexistente: ${en.slug} → ${en.translationOf}`,
        )
        isolatedEn.push(en)
        continue
      }
    } else {
      target = ptBySlug.get(en.slug)
    }

    if (!target) {
      isolatedEn.push(en)
      continue
    }

    const pair = pairByPtSlug.get(target.slug)!
    if (pair.en) {
      warn?.(`[blog] artigo PT já tem tradução EN (${pair.en.slug}); ignorado: ${en.slug}`)
      isolatedEn.push(en)
      continue
    }
    pair.en = en
  }

  return [...pairs, ...isolatedEn.map((en) => ({ en }))]
}

/** Par de um post publicado (ou `null` se não tiver tradução). */
export function findBlogTranslation(posts: BlogPost[], post: BlogPost): BlogTranslation | null {
  const pairs = resolveBlogPairs(posts)
  for (const pair of pairs) {
    if (post.lang === 'pt') {
      if (pair.pt?.slug === post.slug) {
        return pair.en ? { lang: 'en', slug: pair.en.slug } : null
      }
    } else if (pair.en?.slug === post.slug) {
      return pair.pt ? { lang: 'pt', slug: pair.pt.slug } : null
    }
  }
  return null
}

/**
 * Data de hoje em UTC no formato `YYYY-MM-DD` — comparável lexicalmente com
 * o campo `date` (ISO) do frontmatter. SEO-08: posts com data futura não são
 * publicados (nem no índice/API, nem na sitemap), para o `<lastmod>` e o
 * `datePublished` nunca serem datas inválidas para o Google. Uma data futura
 * é tratada como agendada, não como publicada.
 */
export function todayUtcIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

/**
 * Lista publicada (com cache TTL 60s). A chave inclui o diretório resolvido
 * para que testes/overrides com `BLOG_CONTENT_DIR` não partilhem entradas.
 * `lang` filtra o idioma (default: todos — o router pede sempre um idioma).
 *
 * SEO-08: exclui posts com `date` posterior a hoje (UTC). O filtro é aplicado
 * depois do cache (o conjunto em cache são todos os posts válidos em disco),
 * para que a passagem do dia seja reflectida sem esperar pelo TTL.
 */
export async function getPublishedPosts(lang?: BlogLang): Promise<BlogPost[]> {
  const dir = resolveBlogContentDir()
  const all = await cacheGetOrSet(`blog:posts:v1:${dir}`, BLOG_CACHE_TTL_MS, async () =>
    loadPublishedPostsFromDir(dir),
  )
  const today = todayUtcIso()
  const published = all.filter((post) => post.date <= today)
  return lang ? published.filter((post) => post.lang === lang) : published
}

export async function getPublishedPostBySlug(
  slug: string,
  lang?: BlogLang,
): Promise<BlogPost | null> {
  if (!BLOG_SLUG_RE.test(slug)) return null
  const posts = await getPublishedPosts(lang)
  return posts.find((post) => post.slug === slug) ?? null
}

/** Metadados públicos (listagem) — nunca expõe `contentMd`. */
export function toBlogPostMeta(post: BlogPost): BlogPostMeta {
  return {
    slug: post.slug,
    lang: post.lang,
    title: post.title,
    excerpt: post.excerpt,
    date: post.date,
    author: post.author,
    tags: post.tags,
    coverImage: post.coverImage,
    readingMinutes: post.readingMinutes,
  }
}
