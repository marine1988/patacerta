/**
 * Gerador do `llms-full.txt` (PT) e `/en/llms-full.txt` (EN) — GEO fase 1
 * (SEO-15, docs/SEO.md §13).
 *
 * Módulo PURO (sem `node:fs`, sem `import.meta.env`): recebe os posts já
 * lidos do disco, as FAQs e as categorias, e devolve o texto Markdown. O
 * plugin de build (`vite.config.ts`) é quem lê `apps/api/content/blog/**`
 * e escreve `dist/llms-full.txt` / `dist/en/llms-full.txt`; os testes
 * (`llmsFull.test.ts`) correm o mesmo gerador contra o conteúdo real do repo.
 *
 * Conteúdo:
 *  - descrição das 6 categorias de serviços activas;
 *  - os 34 artigos do blog (17 PT + 17 EN) com frontmatter resumido
 *    (título, URL, data, autor, tags, resumo, `quickAnswer` quando exista)
 *    e o corpo Markdown integral;
 *  - as perguntas frequentes (PT e EN) — fonte única em `lib/faq.ts`.
 */

import type { FaqEntry } from './faq'
import type { ServiceCategoryInfo } from './serviceCategories'

export type LlmsLang = 'pt' | 'en'

export interface LlmsBlogPost {
  slug: string
  lang: LlmsLang
  title: string
  excerpt: string
  /** Data ISO `YYYY-MM-DD` do frontmatter. */
  date: string
  author: string
  tags: string[]
  /** "Resposta rápida" opcional (GEO §6.6). */
  quickAnswer: string | null
  contentMd: string
}

export interface BuildLlmsFullInput {
  lang: LlmsLang
  /** Posts já filtrados (publicados: sem drafts, sem datas futuras). */
  posts: LlmsBlogPost[]
  faqs: FaqEntry[]
  categories: ServiceCategoryInfo[]
  /** Origem canónica do ambiente, sem trailing slash. */
  publicUrl: string
  /** Data de geração `YYYY-MM-DD` (UTC). */
  generatedDate: string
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

function parseTags(raw: string | undefined): string[] {
  if (!raw) return []
  let inner = raw.trim()
  if (inner.startsWith('[') && inner.endsWith(']')) inner = inner.slice(1, -1)
  return inner
    .split(',')
    .map((tag) => stripQuotes(tag))
    .filter((tag) => tag.length > 0)
}

/**
 * Parser mínimo de um `.md` do blog (espelha o contrato de
 * `apps/api/src/modules/blog/blog.content.ts`, mas sem dependências de
 * runtime da API). Devolve `null` para posts inválidos (sem título, data
 * inválida, slug fora de `[a-z0-9-]+` ou sem corpo).
 */
export function parseLlmsPost(filename: string, raw: string): LlmsBlogPost | null {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  let frontmatter: Record<string, string> = {}
  let contentMd = text.trim()

  if (text.startsWith('---')) {
    const lines = text.split('\n')
    let end = -1
    for (let i = 1; i < lines.length; i++) {
      if (lines[i]!.trim() === '---') {
        end = i
        break
      }
    }
    if (end !== -1) {
      frontmatter = {}
      for (const line of lines.slice(1, end)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const colon = trimmed.indexOf(':')
        if (colon <= 0) continue
        frontmatter[trimmed.slice(0, colon).trim()] = stripQuotes(trimmed.slice(colon + 1).trim())
      }
      contentMd = lines
        .slice(end + 1)
        .join('\n')
        .trim()
    }
  }

  const fileSlug = filename.replace(/\.md$/i, '').trim().toLowerCase()
  const slug = (frontmatter.slug ?? '').trim() || fileSlug
  if (!/^[a-z0-9-]+$/.test(slug)) return null

  const title = (frontmatter.title ?? '').trim()
  if (!title) return null

  const date = (frontmatter.date ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null

  // Drafts nunca são publicados (mesmo contrato da API) — não entram no llms-full.
  if (/^(true|1|yes)$/i.test((frontmatter.draft ?? '').trim())) return null

  const content = contentMd.trim()
  if (!content) return null

  const rawLang = (frontmatter.lang ?? '').trim().toLowerCase()
  const lang: LlmsLang = rawLang === 'en' ? 'en' : 'pt'
  const quickAnswerRaw = (frontmatter.quickAnswer ?? '').replace(/\s+/g, ' ').trim()

  return {
    slug,
    lang,
    title,
    excerpt: (frontmatter.excerpt ?? '').trim(),
    date,
    author:
      (frontmatter.author ?? '').trim() || (lang === 'en' ? 'PataCerta Team' : 'Equipa PataCerta'),
    tags: parseTags(frontmatter.tags),
    quickAnswer: quickAnswerRaw.length > 0 ? quickAnswerRaw : null,
    contentMd: content,
  }
}

function absolute(publicUrl: string, path: string): string {
  return `${publicUrl}${path.startsWith('/') ? '' : '/'}${path}`
}

const LABELS = {
  pt: {
    title: 'PataCerta — Conteúdo completo (Português)',
    intro:
      'Documento integral para motores de resposta (ChatGPT, Claude, Perplexity, Gemini): todos os artigos do blog, as perguntas frequentes e a descrição das categorias de serviços da PataCerta, em português de Portugal. O índice resumido está em `llms.txt`.',
    canonicalDomain: 'Domínio canónico',
    englishVersion: 'Versão inglesa',
    categories: 'Categorias de serviços',
    blog: (n: number) => `Artigos do blog (${n})`,
    faq: 'Perguntas frequentes',
    url: 'URL',
    date: 'Data',
    author: 'Autor',
    tags: 'Tags',
    summary: 'Resumo',
    quickAnswer: 'Resposta rápida',
    pattern: 'padrão de URL',
  },
  en: {
    title: 'PataCerta — Full content (English)',
    intro:
      'Full document for answer engines (ChatGPT, Claude, Perplexity, Gemini): every blog article, the frequently asked questions and the description of PataCerta’s service categories, in English. The short index is in `llms.txt`.',
    canonicalDomain: 'Canonical domain',
    englishVersion: 'Portuguese version',
    categories: 'Service categories',
    blog: (n: number) => `Blog articles (${n})`,
    faq: 'Frequently asked questions',
    url: 'URL',
    date: 'Date',
    author: 'Author',
    tags: 'Tags',
    summary: 'Summary',
    quickAnswer: 'Quick answer',
    pattern: 'URL pattern',
  },
} as const

/**
 * Constrói o `llms-full.txt` de um idioma. Determinístico: a ordem dos
 * artigos é `date` descendente e depois `slug` ascendente (igual ao índice
 * do blog), para o ficheiro ser estável entre builds.
 */
export function buildLlmsFull(input: BuildLlmsFullInput): string {
  const { lang, faqs, categories, publicUrl, generatedDate } = input
  const l = LABELS[lang]
  const prefix = lang === 'en' ? '/en/blog' : '/blog'
  const posts = [...input.posts]
    .filter((post) => post.lang === lang)
    .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug))

  const out: string[] = []
  out.push(`# ${l.title}`)
  out.push('')
  out.push(`> ${l.intro}`)
  out.push('')
  out.push(`${l.canonicalDomain}: \`${publicUrl}\``)
  out.push(
    `${l.englishVersion}: ${absolute(publicUrl, lang === 'en' ? '/llms-full.txt' : '/en/llms-full.txt')}`,
  )
  out.push(`<!-- generated ${generatedDate} -->`)
  out.push('')

  out.push(`## ${l.categories}`)
  out.push('')
  for (const category of categories) {
    const name = lang === 'en' ? category.nameEn : category.namePt
    const description = lang === 'en' ? category.descriptionEn : category.descriptionPt
    const base = lang === 'en' ? '/en/services' : '/servicos'
    out.push(
      `- **${name}** (\`${base}/${category.slug}/<${lang === 'en' ? 'district' : 'distrito'}>\`): ${description}`,
    )
  }
  out.push('')
  out.push(
    lang === 'en'
      ? 'Landing URL pattern: `/en/services/<category>/<district>` and `/en/services/<category>/<district>/<municipality>`; individual listings live at `/en/services/<slug>`.'
      : 'Padrão das landings: `/servicos/<categoria>/<distrito>` e `/servicos/<categoria>/<distrito>/<concelho>`; cada anúncio vive em `/servicos/<slug>`.',
  )
  out.push('')

  out.push(`## ${l.blog(posts.length)}`)
  out.push('')
  for (const post of posts) {
    out.push(`### ${post.title}`)
    out.push('')
    out.push(`- ${l.url}: ${absolute(publicUrl, `${prefix}/${post.slug}`)}`)
    out.push(`- ${l.date}: ${post.date}`)
    out.push(`- ${l.author}: ${post.author}`)
    if (post.tags.length > 0) out.push(`- ${l.tags}: ${post.tags.join(', ')}`)
    if (post.excerpt) out.push(`- ${l.summary}: ${post.excerpt}`)
    out.push('')
    if (post.quickAnswer) {
      out.push(`**${l.quickAnswer}:** ${post.quickAnswer}`)
      out.push('')
    }
    out.push(post.contentMd)
    out.push('')
    out.push('---')
    out.push('')
  }

  out.push(`## ${l.faq}`)
  out.push('')
  for (const item of faqs) {
    out.push(`### ${item.question}`)
    out.push('')
    out.push(item.answer)
    out.push('')
  }

  return (
    out
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd() + '\n'
  )
}

/**
 * Junta os posts PT (raiz) e EN (`en/`) já parseados, filtrando drafts e
 * datas futuras (`date > generatedDate`), como faz `getPublishedPosts` na API
 * (SEO-08). Ordena de forma determinística.
 */
export function selectPublishedLlmsPosts(
  posts: LlmsBlogPost[],
  generatedDate: string,
): LlmsBlogPost[] {
  const seen = new Set<string>()
  const out: LlmsBlogPost[] = []
  for (const post of posts) {
    if (post.date > generatedDate) continue
    const key = `${post.lang}:${post.slug}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(post)
  }
  return out.sort(
    (a, b) =>
      a.lang.localeCompare(b.lang) || b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug),
  )
}
