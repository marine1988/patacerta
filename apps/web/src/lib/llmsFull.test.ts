import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FAQS, FAQS_EN } from './faq'
import { SERVICE_CATEGORIES } from './serviceCategories'
import {
  buildLlmsFull,
  parseLlmsPost,
  selectPublishedLlmsPosts,
  type LlmsBlogPost,
} from './llmsFull'

/**
 * GEO fase 1 — `llms-full.txt` (PT) e `/en/llms-full.txt` (EN).
 *
 * O teste corre o MESMO gerador do plugin de build contra o conteúdo real do
 * repo (`apps/api/content/blog/**`, `lib/faq.ts`, `lib/serviceCategories.ts`):
 * prova que os 34 artigos publicados (17 PT + 17 EN), as FAQs e as 6
 * categorias activas entram no ficheiro, com o host do ambiente resolvido.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url))
const BLOG_DIR = path.resolve(HERE, '../../../../apps/api/content/blog')
const PUBLIC_URL = 'https://stage.patacerta.pt'
/** Data fixa "hoje" para o teste ser determinístico (conteúdo actual ≤ 2026-12-25). */
const GENERATED_DATE = '2026-12-25'

function readPosts(): LlmsBlogPost[] {
  const readDir = (dir: string): LlmsBlogPost[] => {
    if (!fs.existsSync(dir)) return []
    return fs
      .readdirSync(dir)
      .filter((name) => /\.md$/i.test(name))
      .sort()
      .flatMap((name) => {
        const parsed = parseLlmsPost(name, fs.readFileSync(path.join(dir, name), 'utf8'))
        return parsed ? [parsed] : []
      })
  }
  return [...readDir(BLOG_DIR), ...readDir(path.join(BLOG_DIR, 'en'))]
}

const ALL_POSTS = readPosts()
const PUBLISHED = selectPublishedLlmsPosts(ALL_POSTS, GENERATED_DATE)
const PT_POSTS = PUBLISHED.filter((post) => post.lang === 'pt')
const EN_POSTS = PUBLISHED.filter((post) => post.lang === 'en')

const PT_MD = buildLlmsFull({
  lang: 'pt',
  posts: PUBLISHED,
  faqs: FAQS,
  categories: SERVICE_CATEGORIES,
  publicUrl: PUBLIC_URL,
  generatedDate: GENERATED_DATE,
})
const EN_MD = buildLlmsFull({
  lang: 'en',
  posts: PUBLISHED,
  faqs: FAQS_EN,
  categories: SERVICE_CATEGORIES,
  publicUrl: PUBLIC_URL,
  generatedDate: GENERATED_DATE,
})

describe('parseLlmsPost — conteúdo real do blog', () => {
  it('lê os 34 artigos publicados (17 PT + 17 EN) sem falhas', () => {
    expect(ALL_POSTS).toHaveLength(34)
    expect(PT_POSTS).toHaveLength(17)
    expect(EN_POSTS).toHaveLength(17)
  })

  it('lê o quickAnswer do frontmatter e ignora drafts', () => {
    const raw = [
      '---',
      'title: Artigo com resposta',
      'date: 2026-06-01',
      'quickAnswer: Resposta curta.',
      '---',
      '',
      'Corpo.',
    ].join('\n')
    expect(parseLlmsPost('a.md', raw)!.quickAnswer).toBe('Resposta curta.')

    const draft = [
      '---',
      'title: Rascunho',
      'date: 2026-06-01',
      'draft: true',
      '---',
      '',
      'Corpo.',
    ].join('\n')
    expect(parseLlmsPost('b.md', draft)).toBeNull()
  })

  it('descarta artigos com data futura (mesmo filtro da API, SEO-08)', () => {
    const future = { ...PT_POSTS[0]!, slug: 'futuro', date: '2027-01-03' }
    const selected = selectPublishedLlmsPosts([...ALL_POSTS, future], GENERATED_DATE)
    expect(selected.some((post) => post.slug === 'futuro')).toBe(false)
    expect(selected).toHaveLength(34)
  })
})

describe('buildLlmsFull — PT', () => {
  it('tem o título, domínio canónico, data de geração e link para a versão EN', () => {
    expect(PT_MD.startsWith('# PataCerta — Conteúdo completo (Português)')).toBe(true)
    expect(PT_MD).toContain(`Domínio canónico: \`${PUBLIC_URL}\``)
    expect(PT_MD).toContain(`<!-- generated ${GENERATED_DATE} -->`)
    expect(PT_MD).toContain(`${PUBLIC_URL}/en/llms-full.txt`)
    expect(PT_MD).not.toContain('__PUBLIC_URL__')
    expect(PT_MD).not.toContain('__BUILD_DATE__')
  })

  it('inclui todos os artigos PT (títulos, slugs, datas e corpo integral)', () => {
    for (const post of PT_POSTS) {
      expect(PT_MD, `título em falta: ${post.title}`).toContain(`### ${post.title}`)
      expect(PT_MD).toContain(`${PUBLIC_URL}/blog/${post.slug}`)
      expect(PT_MD).toContain(`- Data: ${post.date}`)
      expect(PT_MD, `corpo em falta: ${post.slug}`).toContain(post.contentMd)
    }
    expect(PT_MD).toContain('## Artigos do blog (17)')
    // Não mistura os artigos EN.
    for (const post of EN_POSTS) {
      expect(PT_MD).not.toContain(`${PUBLIC_URL}/en/blog/${post.slug}`)
    }
  })

  it('inclui as 6 categorias reais e as FAQs PT', () => {
    for (const category of SERVICE_CATEGORIES) {
      expect(PT_MD).toContain(`**${category.namePt}**`)
      expect(PT_MD).toContain(`/servicos/${category.slug}/`)
      expect(PT_MD).toContain(category.descriptionPt)
    }
    for (const faq of FAQS) {
      expect(PT_MD).toContain(`### ${faq.question}`)
      expect(PT_MD).toContain(faq.answer)
    }
  })

  it('só emite URL absolutas do domínio do ambiente', () => {
    const urls = PT_MD.match(/https?:\/\/[^\s<>()[\]"'`]+/g) ?? []
    expect(urls.length).toBeGreaterThanOrEqual(PT_POSTS.length + 2)
    const origins = new Set(urls.map((url) => new URL(url).origin))
    expect([...origins]).toEqual([PUBLIC_URL])
  })
})

describe('buildLlmsFull — EN', () => {
  it('tem título EN, domínio canónico e os 17 artigos EN', () => {
    expect(EN_MD.startsWith('# PataCerta — Full content (English)')).toBe(true)
    expect(EN_MD).toContain(`Canonical domain: \`${PUBLIC_URL}\``)
    expect(EN_MD).toContain(`<!-- generated ${GENERATED_DATE} -->`)
    for (const post of EN_POSTS) {
      expect(EN_MD).toContain(`### ${post.title}`)
      expect(EN_MD).toContain(`${PUBLIC_URL}/en/blog/${post.slug}`)
      expect(EN_MD).toContain(post.contentMd)
    }
    expect(EN_MD).toContain('## Blog articles (17)')
  })

  it('inclui categorias EN e FAQs EN', () => {
    for (const category of SERVICE_CATEGORIES) {
      expect(EN_MD).toContain(`**${category.nameEn}**`)
      expect(EN_MD).toContain(category.descriptionEn)
    }
    for (const faq of FAQS_EN) {
      expect(EN_MD).toContain(`### ${faq.question}`)
      expect(EN_MD).toContain(faq.answer)
    }
    // As FAQs PT não vazam para o ficheiro EN.
    expect(EN_MD).not.toContain('O que é a PataCerta?')
  })
})

describe('buildLlmsFull — quickAnswer (GEO §6.6)', () => {
  const base: LlmsBlogPost = {
    slug: 'exemplo',
    lang: 'pt',
    title: 'Exemplo',
    excerpt: 'Resumo.',
    date: '2026-06-01',
    author: 'Equipa PataCerta',
    tags: ['treino'],
    quickAnswer: null,
    contentMd: '## Secção\n\nCorpo.',
  }

  it('inclui a "Resposta rápida" quando existe e omite-a quando é null', () => {
    const withoutAnswer = buildLlmsFull({
      lang: 'pt',
      posts: [base],
      faqs: [],
      categories: [],
      publicUrl: PUBLIC_URL,
      generatedDate: GENERATED_DATE,
    })
    expect(withoutAnswer).not.toContain('Resposta rápida')

    const withAnswer = buildLlmsFull({
      lang: 'pt',
      posts: [{ ...base, quickAnswer: 'Um cão que precisa de passeios longos e treino diário.' }],
      faqs: [],
      categories: [],
      publicUrl: PUBLIC_URL,
      generatedDate: GENERATED_DATE,
    })
    expect(withAnswer).toContain(
      '**Resposta rápida:** Um cão que precisa de passeios longos e treino diário.',
    )
  })

  it('usa o rótulo EN no ficheiro inglês', () => {
    const en = buildLlmsFull({
      lang: 'en',
      posts: [
        {
          ...base,
          lang: 'en',
          title: 'Example',
          author: 'PataCerta Team',
          quickAnswer: 'A dog that needs long walks and daily training.',
        },
      ],
      faqs: [],
      categories: [],
      publicUrl: PUBLIC_URL,
      generatedDate: GENERATED_DATE,
    })
    expect(en).toContain('**Quick answer:** A dog that needs long walks and daily training.')
  })
})
