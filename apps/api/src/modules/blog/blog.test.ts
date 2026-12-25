import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'
import { cacheDelPrefix } from '../../lib/cache.js'
import { errorHandler } from '../../middleware/error-handler.js'
import {
  BLOG_SLUG_RE,
  countWords,
  isValidIsoDate,
  parseBlogPost,
  parseTags,
  readingMinutes,
  splitFrontmatter,
  getPublishedPosts,
  getPublishedPostBySlug,
} from './blog.content.js'

// ============================================
// Parser — funções puras
// ============================================

describe('splitFrontmatter', () => {
  it('separa frontmatter `chave: valor` do corpo e remove aspas', () => {
    const { frontmatter, contentMd } = splitFrontmatter(
      [
        '---',
        'title: "Um título: com dois pontos"',
        "author: 'Equipa'",
        'tags: [raças, treino]',
        'draft: false',
        '---',
        '',
        'Corpo do artigo.',
      ].join('\n'),
    )

    expect(frontmatter.title).toBe('Um título: com dois pontos')
    expect(frontmatter.author).toBe('Equipa')
    expect(frontmatter.tags).toBe('[raças, treino]')
    expect(frontmatter.draft).toBe('false')
    expect(contentMd).toBe('Corpo do artigo.')
  })

  it('sem frontmatter devolve o texto todo como corpo', () => {
    const { frontmatter, contentMd } = splitFrontmatter('# Só corpo\n\nTexto.')
    expect(frontmatter).toEqual({})
    expect(contentMd).toBe('# Só corpo\n\nTexto.')
  })

  it('tolera CRLF e BOM', () => {
    const { frontmatter, contentMd } = splitFrontmatter(
      '\uFEFF---\r\ntitle: Olá\r\ndate: 2026-01-02\r\n---\r\n\r\nCorpo\r\n',
    )
    expect(frontmatter.title).toBe('Olá')
    expect(contentMd).toBe('Corpo')
  })
})

describe('parseTags', () => {
  it('aceita lista com e sem parênteses rectos, ignora vazios', () => {
    expect(parseTags('[a, b, c]')).toEqual(['a', 'b', 'c'])
    expect(parseTags('a, b')).toEqual(['a', 'b'])
    expect(parseTags('["raças", \'treino\', ]')).toEqual(['raças', 'treino'])
    expect(parseTags(undefined)).toEqual([])
    expect(parseTags('')).toEqual([])
  })
})

describe('isValidIsoDate', () => {
  it('aceita datas reais e rejeita formatos/dias impossíveis', () => {
    expect(isValidIsoDate('2026-12-23')).toBe(true)
    expect(isValidIsoDate('2026-02-28')).toBe(true)
    expect(isValidIsoDate('2026-02-31')).toBe(false)
    expect(isValidIsoDate('2026-13-01')).toBe(false)
    expect(isValidIsoDate('23/12/2026')).toBe(false)
    expect(isValidIsoDate('2026-1-2')).toBe(false)
  })
})

describe('readingMinutes', () => {
  it('é ceil(palavras / 200) com mínimo 1', () => {
    expect(readingMinutes('uma duas três')).toBe(1)
    expect(countWords('uma duas três')).toBe(3)
    expect(readingMinutes(Array.from({ length: 200 }, () => 'palavra').join(' '))).toBe(1)
    expect(readingMinutes(Array.from({ length: 201 }, () => 'palavra').join(' '))).toBe(2)
    expect(readingMinutes(Array.from({ length: 400 }, () => 'palavra').join(' '))).toBe(2)
    expect(readingMinutes(Array.from({ length: 401 }, () => 'palavra').join(' '))).toBe(3)
  })
})

function md(post: Record<string, string>, body = 'Conteúdo do artigo.') {
  const lines = Object.entries(post).map(([k, v]) => `${k}: ${v}`)
  return ['---', ...lines, '---', '', body].join('\n')
}

describe('parseBlogPost', () => {
  it('faz o parse completo com defaults de author e slug do ficheiro', () => {
    const post = parseBlogPost(
      'primeiro-artigo.md',
      md({ title: 'Primeiro artigo', date: '2026-05-01', excerpt: 'Resumo curto.' }),
    )
    expect(post).not.toBeNull()
    expect(post!.slug).toBe('primeiro-artigo')
    expect(post!.author).toBe('Equipa PataCerta')
    expect(post!.tags).toEqual([])
    expect(post!.coverImage).toBeNull()
    expect(post!.draft).toBe(false)
  })

  it('usa o slug do frontmatter quando existe e detecta draft', () => {
    const post = parseBlogPost(
      'ficheiro.md',
      md({ title: 'T', slug: 'slug-do-frontmatter', date: '2026-05-01', draft: 'true' }),
    )
    expect(post!.slug).toBe('slug-do-frontmatter')
    expect(post!.draft).toBe(true)
  })

  it('rejeita posts sem título, sem data, data inválida, slug inválido ou sem corpo', () => {
    expect(parseBlogPost('a.md', md({ date: '2026-05-01' }))).toBeNull()
    expect(parseBlogPost('a.md', md({ title: 'T' }))).toBeNull()
    expect(parseBlogPost('a.md', md({ title: 'T', date: '2026-02-31' }))).toBeNull()
    expect(
      parseBlogPost('a.md', md({ title: 'T', date: '2026-05-01', slug: 'Mau Slug' })),
    ).toBeNull()
    expect(parseBlogPost('a.md', md({ title: 'T', date: '2026-05-01', slug: '../etc' }))).toBeNull()
    expect(parseBlogPost('a.md', md({ title: 'T', date: '2026-05-01' }, ''))).toBeNull()
  })

  it('deriva excerpt do primeiro parágrafo quando o frontmatter não traz', () => {
    const body =
      '# Título\n\nEste é o primeiro parágrafo com **negrito** e texto suficiente para servir de resumo.'
    const post = parseBlogPost('a.md', md({ title: 'T', date: '2026-05-01' }, body))
    expect(post!.excerpt).toBe(
      'Este é o primeiro parágrafo com negrito e texto suficiente para servir de resumo.',
    )
    expect(post!.excerpt.length).toBeLessThanOrEqual(200)
  })
})

describe('parseBlogPost — quickAnswer (GEO)', () => {
  it('lê o resumo "Resposta rápida" do frontmatter e normaliza espaços', () => {
    const post = parseBlogPost(
      'com-resposta.md',
      md({
        title: 'Com resposta',
        date: '2026-06-01',
        quickAnswer: 'Um resumo curto   com espaços a mais.',
      }),
    )
    expect(post).not.toBeNull()
    expect(post!.quickAnswer).toBe('Um resumo curto com espaços a mais.')
  })

  it('sem quickAnswer fica null — artigos antigos não mudam', () => {
    const post = parseBlogPost('sem-resposta.md', md({ title: 'Sem', date: '2026-06-01' }))
    expect(post!.quickAnswer).toBeNull()
  })

  it('quickAnswer vazio ou só espaços fica null', () => {
    const post = parseBlogPost(
      'vazio.md',
      md({ title: 'Vazio', date: '2026-06-01', quickAnswer: "''" }),
    )
    expect(post!.quickAnswer).toBeNull()
  })
})

describe('parseBlogPost — translationOf', () => {
  it('aceita translationOf válido em artigos EN', () => {
    const post = parseBlogPost(
      'hello.md',
      md({ title: 'Hello', date: '2026-06-01', lang: 'en', translationOf: 'ola-mundo' }),
    )
    expect(post).not.toBeNull()
    expect(post!.lang).toBe('en')
    expect(post!.translationOf).toBe('ola-mundo')
  })

  it('sem translationOf fica null', () => {
    const post = parseBlogPost('hello.md', md({ title: 'Hello', date: '2026-06-01', lang: 'en' }))
    expect(post!.translationOf).toBeNull()
  })

  it('formato inválido é ignorado com aviso sem descartar o post', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const post = parseBlogPost(
        'hello.md',
        md({
          title: 'Hello',
          date: '2026-06-01',
          lang: 'en',
          translationOf: 'Slug Inválido!',
        }),
      )
      expect(post).not.toBeNull()
      expect(post!.translationOf).toBeNull()
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('translationOf inválido'))
    } finally {
      warn.mockRestore()
    }
  })

  it('translationOf em artigo PT (só válido em lang: en) é ignorado com aviso', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const post = parseBlogPost(
        'ola.md',
        md({ title: 'Olá', date: '2026-06-01', translationOf: 'hello' }),
      )
      expect(post).not.toBeNull()
      expect(post!.translationOf).toBeNull()
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('só válido em artigos lang: en'))
    } finally {
      warn.mockRestore()
    }
  })
})

// ============================================
// Router — GET /api/blog e /api/blog/:slug
// ============================================

const FIXTURES: Array<{ filename: string; raw: string }> = [
  {
    filename: 'artigo-antigo.md',
    raw: md(
      {
        title: 'Artigo antigo',
        excerpt: 'O mais antigo.',
        date: '2026-01-05',
        tags: '[raças]',
        coverImage: '/breeds/pastor-alemao.jpg',
      },
      'Palavras do artigo antigo.',
    ),
  },
  {
    filename: 'artigo-novo.md',
    raw: md(
      {
        title: 'Artigo novo',
        excerpt: 'O mais recente.',
        date: '2026-03-10',
        author: 'Ana Silva',
        tags: '[treino, raças]',
      },
      Array.from({ length: 250 }, () => 'palavra').join(' '),
    ),
  },
  {
    filename: 'rascunho.md',
    raw: md({ title: 'Rascunho', date: '2026-04-01', draft: 'true' }, 'Não publicado.'),
  },
  {
    filename: 'invalido.md',
    raw: md({ title: 'Sem data' }, 'Nunca aparece.'),
  },
  {
    filename: 'lang-invalido.md',
    raw: md({ title: 'Idioma desconhecido', date: '2026-05-02', lang: 'fr' }, 'Ignorado.'),
  },
  // Artigos EN vivem em `en/` — o mesmo slug pode existir nos dois idiomas.
  {
    filename: 'en/artigo-novo.md',
    raw: md(
      {
        title: 'New article',
        excerpt: 'The latest one.',
        date: '2026-03-11',
        lang: 'en',
        author: 'Ana Silva',
        tags: '[training, breeds]',
      },
      Array.from({ length: 250 }, () => 'word').join(' '),
    ),
  },
  {
    filename: 'en/en-only-post.md',
    raw: md(
      {
        title: 'English only',
        excerpt: 'Only in English.',
        date: '2026-04-02',
        lang: 'en',
      },
      'English body text only.',
    ),
  },
]

let server: Server
let baseUrl = ''
let rootDir = ''
let tmpDir = ''
const ORIGINAL_DIR = process.env.BLOG_CONTENT_DIR

async function getJson<T>(urlPath: string): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${urlPath}`)
  const body = (await res.json()) as T
  return { status: res.status, body }
}

interface BlogListResponse {
  data: Array<{
    slug: string
    lang: string
    title: string
    excerpt: string
    date: string
    author: string
    tags: string[]
    coverImage: string | null
    readingMinutes: number
    contentMd?: string
  }>
  total: number
}

interface BlogPostResponse {
  slug: string
  title: string
  excerpt: string
  date: string
  author: string
  tags: string[]
  coverImage: string | null
  readingMinutes: number
  contentMd: string
}

beforeAll(async () => {
  const { blogRouter } = await import('./blog.router.js')
  const app = express()
  app.use('/api/blog', blogRouter)
  app.use(errorHandler)
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', () => resolve()))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server?.close()
})

beforeEach(async () => {
  await cacheDelPrefix('blog:posts:')
  rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patacerta-blog-'))
  tmpDir = path.join(rootDir, 'blog')
  fs.mkdirSync(tmpDir)
  for (const fixture of FIXTURES) {
    const target = path.join(tmpDir, fixture.filename)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, fixture.raw, 'utf8')
  }
  process.env.BLOG_CONTENT_DIR = tmpDir
})

afterEach(() => {
  if (ORIGINAL_DIR === undefined) delete process.env.BLOG_CONTENT_DIR
  else process.env.BLOG_CONTENT_DIR = ORIGINAL_DIR
  fs.rmSync(rootDir, { recursive: true, force: true })
})

function expectNotFound(result: { status: number; body: unknown }) {
  expect(result.status).toBe(404)
  expect(result.body).toEqual({ error: 'Artigo não encontrado', code: 'BLOG_POST_NOT_FOUND' })
}

describe('GET /api/blog', () => {
  it('lista só publicados, ordenados por date desc, sem contentMd', async () => {
    const { status, body } = await getJson<BlogListResponse>('/api/blog')

    expect(status).toBe(200)
    expect(body.total).toBe(2)
    expect(body.data.map((p) => p.slug)).toEqual(['artigo-novo', 'artigo-antigo'])

    for (const post of body.data) {
      expect(post).not.toHaveProperty('contentMd')
      expect(typeof post.title).toBe('string')
      expect(typeof post.excerpt).toBe('string')
      expect(typeof post.readingMinutes).toBe('number')
      expect(post.readingMinutes).toBeGreaterThanOrEqual(1)
      expect(Array.isArray(post.tags)).toBe(true)
      expect(typeof post.author).toBe('string')
      expect(post.coverImage === null || typeof post.coverImage === 'string').toBe(true)
    }
  })

  it('exclui drafts e ficheiros inválidos', async () => {
    const { body } = await getJson<BlogListResponse>('/api/blog')
    const slugs = body.data.map((p) => p.slug)
    expect(slugs).not.toContain('rascunho')
    expect(slugs).not.toContain('invalido')
  })

  it('devolve os metadados e readingMinutes correctos do post novo', async () => {
    const { body } = await getJson<BlogListResponse>('/api/blog')
    const novo = body.data.find((p) => p.slug === 'artigo-novo')!
    expect(novo.author).toBe('Ana Silva')
    expect(novo.tags).toEqual(['treino', 'raças'])
    expect(novo.coverImage).toBeNull()
    // 250 palavras → ceil(250/200) = 2
    expect(novo.readingMinutes).toBe(2)

    const antigo = body.data.find((p) => p.slug === 'artigo-antigo')!
    expect(antigo.coverImage).toBe('/breeds/pastor-alemao.jpg')
    expect(antigo.readingMinutes).toBe(1)
  })

  it('serve da cache na segunda chamada (não relê o disco)', async () => {
    const first = await getJson<BlogListResponse>('/api/blog')
    expect(first.body.total).toBe(2)

    // Alterar o conteúdo em disco não muda a resposta dentro do TTL (60s).
    fs.writeFileSync(
      path.join(tmpDir, 'artigo-novo.md'),
      md({ title: 'Título alterado', date: '2026-03-10' }),
      'utf8',
    )
    const second = await getJson<BlogListResponse>('/api/blog')
    expect(second.body).toEqual(first.body)
  })

  it('diretório inexistente devolve lista vazia (não 500)', async () => {
    process.env.BLOG_CONTENT_DIR = path.join(tmpDir, 'nao-existe')
    const { status, body } = await getJson<BlogListResponse>('/api/blog')
    expect(status).toBe(200)
    expect(body).toEqual({ data: [], total: 0, lang: 'pt' })
  })
})

describe('GET /api/blog — lang (pt/en)', () => {
  it('default e ?lang=pt listam só artigos PT', async () => {
    for (const query of ['', '?lang=pt']) {
      const { status, body } = await getJson<
        Omit<BlogListResponse, 'data'> & {
          lang: string
          data: Array<{ slug: string; lang: string }>
        }
      >(`/api/blog${query}`)
      expect(status).toBe(200)
      expect(body.lang).toBe('pt')
      expect(body.total).toBe(2)
      expect(body.data.map((p) => p.slug)).toEqual(['artigo-novo', 'artigo-antigo'])
      expect(body.data.every((p) => p.lang === 'pt')).toBe(true)
    }
  })

  it('?lang=en lista só artigos EN (da subpasta en/) por date desc', async () => {
    const { status, body } = await getJson<
      Omit<BlogListResponse, 'data'> & { lang: string; data: Array<{ slug: string; lang: string }> }
    >('/api/blog?lang=en')
    expect(status).toBe(200)
    expect(body.lang).toBe('en')
    expect(body.total).toBe(2)
    expect(body.data.map((p) => p.slug)).toEqual(['en-only-post', 'artigo-novo'])
    expect(body.data.every((p) => p.lang === 'en')).toBe(true)
  })

  it('?lang inválido → 400 INVALID_LANG (não cai noutro idioma em silêncio)', async () => {
    const { status, body } = await getJson<{ code?: string }>('/api/blog?lang=fr')
    expect(status).toBe(400)
    expect(body.code).toBe('INVALID_LANG')
    const detail = await getJson<{ code?: string }>('/api/blog/artigo-novo?lang=xx')
    expect(detail.status).toBe(400)
    expect(detail.body.code).toBe('INVALID_LANG')
  })

  it('detalhe só serve o idioma pedido: slug só PT → 404 em EN e vice-versa', async () => {
    expectNotFound(await getJson('/api/blog/en-only-post'))
    expectNotFound(await getJson('/api/blog/artigo-antigo?lang=en'))

    const enOnly = (await getJson('/api/blog/en-only-post?lang=en')) as {
      status: number
      body: { slug: string; lang: string; translations: unknown[] }
    }
    expect(enOnly.status).toBe(200)
    expect(enOnly.body.slug).toBe('en-only-post')
    expect(enOnly.body.lang).toBe('en')
    expect(enOnly.body.translations).toEqual([])
  })

  it('par same-slug declara a tradução no outro idioma; readingMinutes igual', async () => {
    const pt = (await getJson('/api/blog/artigo-novo')) as {
      status: number
      body: { lang: string; readingMinutes: number; translations: unknown[] }
    }
    expect(pt.status).toBe(200)
    expect(pt.body.lang).toBe('pt')
    expect(pt.body.readingMinutes).toBe(2)
    expect(pt.body.translations).toEqual([{ lang: 'en', slug: 'artigo-novo' }])

    const en = (await getJson('/api/blog/artigo-novo?lang=en')) as {
      status: number
      body: { lang: string; readingMinutes: number; translations: unknown[] }
    }
    expect(en.status).toBe(200)
    expect(en.body.lang).toBe('en')
    expect(en.body.readingMinutes).toBe(2)
    expect(en.body.translations).toEqual([{ lang: 'pt', slug: 'artigo-novo' }])
  })

  it('frontmatter `lang` inválido torna o post inválido (ignorado nas listas)', async () => {
    const { body } = await getJson<BlogListResponse>('/api/blog?lang=pt')
    const { body: en } = await getJson<BlogListResponse>('/api/blog?lang=en')
    const slugs = [...body.data.map((p) => p.slug), ...en.data.map((p) => p.slug)]
    expect(slugs).not.toContain('lang-invalido')
  })
})

describe('GET /api/blog/:slug', () => {
  it('devolve o artigo completo com contentMd', async () => {
    const { status, body } = await getJson<BlogPostResponse>('/api/blog/artigo-novo')
    expect(status).toBe(200)
    expect(body.slug).toBe('artigo-novo')
    expect(body.title).toBe('Artigo novo')
    expect(body.contentMd).toContain('palavra palavra')
    expect(body.readingMinutes).toBe(2)
  })

  it('slug inexistente → 404 JSON com code BLOG_POST_NOT_FOUND', async () => {
    expectNotFound(await getJson('/api/blog/nao-existe'))
  })

  it('draft não é acessível directamente → 404', async () => {
    expectNotFound(await getJson('/api/blog/rascunho'))
  })

  it('slug inválido ou tentativa de path traversal → 404 sem tocar no filesystem', async () => {
    // Cria um ficheiro fora do diretório de conteúdo: o pedido nunca o pode ler.
    fs.writeFileSync(path.join(rootDir, 'segredo-patacerta.md'), 'SEGREDO', 'utf8')

    const invalidSlugs = [
      '..%2F..%2Fsegredo-patacerta',
      '..%2Fsegredo-patacerta',
      '%2e%2e%2fsegredo-patacerta',
      'Artigo-Novo',
      'artigo_novo',
      'artigo.novo',
      'artigo%20novo',
    ]
    // `..` literal é normalizado pelo fetch/browser antes de chegar ao router
    // (vira `/api/`), por isso valida-se aqui só contra o regex.
    expect(BLOG_SLUG_RE.test('..')).toBe(false)
    for (const slug of invalidSlugs) {
      expect(BLOG_SLUG_RE.test(decodeURIComponent(slug))).toBe(false)
      const result = await getJson(`/api/blog/${slug}`)
      expectNotFound(result)
      expect(JSON.stringify(result.body)).not.toContain('SEGREDO')
    }
  })

  it('o conteúdo real do repo tem pelo menos um artigo publicado', async () => {
    delete process.env.BLOG_CONTENT_DIR
    await cacheDelPrefix('blog:posts:')
    const { status, body } = await getJson<BlogListResponse>('/api/blog')
    expect(status).toBe(200)
    expect(body.total).toBeGreaterThanOrEqual(1)
    expect(body.data.every((p) => BLOG_SLUG_RE.test(p.slug))).toBe(true)
  })
})

// ============================================
// Pairing de traduções via `translationOf`
// ============================================

function makeBlogDir(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'patacerta-blog-pairs-'))
  for (const [name, raw] of Object.entries(files)) {
    const target = path.join(dir, name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, raw, 'utf8')
  }
  return dir
}

function ptPost(slug: string, title = 'Artigo PT') {
  return {
    [`${slug}.md`]: md(
      { title, date: '2026-06-01', excerpt: 'Resumo PT.' },
      `Corpo do artigo ${title}.`,
    ),
  }
}

function enPost(slug: string, translationOf?: string) {
  const fields: Record<string, string> = {
    title: 'English article',
    date: '2026-06-02',
    lang: 'en',
    excerpt: 'EN excerpt.',
  }
  if (translationOf) fields.translationOf = translationOf
  return { [`en/${slug}.md`]: md(fields, `Body of ${slug}.`) }
}

interface DetailBody {
  slug: string
  lang: string
  translations: Array<{ lang: string; slug: string }>
  translationOf?: unknown
}

describe('GET /api/blog — pairing via translationOf', () => {
  it('par com slugs diferentes: translations traz o slug real nos dois sentidos', async () => {
    const dir = makeBlogDir({
      ...ptPost('ola-mundo', 'Olá mundo'),
      ...ptPost('so-pt', 'Só PT'),
      ...enPost('hello-world', 'ola-mundo'),
      ...enPost('only-en'),
    })
    try {
      process.env.BLOG_CONTENT_DIR = dir
      await cacheDelPrefix('blog:posts:')

      const pt = await getJson<DetailBody>('/api/blog/ola-mundo?lang=pt')
      expect(pt.status).toBe(200)
      expect(pt.body.slug).toBe('ola-mundo')
      expect(pt.body.translations).toEqual([{ lang: 'en', slug: 'hello-world' }])
      // Directiva interna nunca sai na resposta pública.
      expect(pt.body).not.toHaveProperty('translationOf')

      const en = await getJson<DetailBody>('/api/blog/hello-world?lang=en')
      expect(en.status).toBe(200)
      expect(en.body.slug).toBe('hello-world')
      expect(en.body.translations).toEqual([{ lang: 'pt', slug: 'ola-mundo' }])
      expect(en.body).not.toHaveProperty('translationOf')

      // Listagem não ganha campos de tradução nem perde artigos.
      const ptList = await getJson<BlogListResponse>('/api/blog?lang=pt')
      const enList = await getJson<BlogListResponse>('/api/blog?lang=en')
      expect(ptList.body.total).toBe(2)
      expect(enList.body.total).toBe(2)
      expect(ptList.body.data.map((p) => p.slug)).toEqual(['ola-mundo', 'so-pt'])
      expect(enList.body.data.map((p) => p.slug)).toEqual(['hello-world', 'only-en'])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('404 no idioma errado inclui translation com o slug real do par; sem par fica igual ao actual', async () => {
    const dir = makeBlogDir({
      ...ptPost('ola-mundo', 'Olá mundo'),
      ...ptPost('so-pt', 'Só PT'),
      ...enPost('hello-world', 'ola-mundo'),
      ...enPost('only-en'),
    })
    try {
      process.env.BLOG_CONTENT_DIR = dir
      await cacheDelPrefix('blog:posts:')

      // Slug PT pedido em EN → par EN real.
      expect(await getJson('/api/blog/ola-mundo?lang=en')).toEqual({
        status: 404,
        body: {
          error: 'Artigo não encontrado',
          code: 'BLOG_POST_NOT_FOUND',
          translation: { lang: 'en', slug: 'hello-world' },
        },
      })
      // Slug EN pedido em PT → par PT real.
      expect(await getJson('/api/blog/hello-world?lang=pt')).toEqual({
        status: 404,
        body: {
          error: 'Artigo não encontrado',
          code: 'BLOG_POST_NOT_FOUND',
          translation: { lang: 'pt', slug: 'ola-mundo' },
        },
      })

      // Sem par em nenhum dos sentidos → 404 sem `translation`.
      expect(await getJson('/api/blog/so-pt?lang=en')).toEqual({
        status: 404,
        body: { error: 'Artigo não encontrado', code: 'BLOG_POST_NOT_FOUND' },
      })
      expect(await getJson('/api/blog/only-en?lang=pt')).toEqual({
        status: 404,
        body: { error: 'Artigo não encontrado', code: 'BLOG_POST_NOT_FOUND' },
      })
      expect(await getJson('/api/blog/nao-existe?lang=en')).toEqual({
        status: 404,
        body: { error: 'Artigo não encontrado', code: 'BLOG_POST_NOT_FOUND' },
      })
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('translationOf ganha à regra same-slug; sem translationOf o fallback same-slug mantém-se', async () => {
    const dir = makeBlogDir({
      ...ptPost('pt-a', 'PT A'),
      ...ptPost('pt-b', 'PT B'),
      // EN com o slug do PT B mas que declara tradução do PT A.
      ...enPost('pt-b', 'pt-a'),
      // Par same-slug legado (sem translationOf).
      ...ptPost('mesmo-slug', 'Mesmo slug'),
      ...enPost('mesmo-slug'),
    })
    try {
      process.env.BLOG_CONTENT_DIR = dir
      await cacheDelPrefix('blog:posts:')

      const ptA = await getJson<DetailBody>('/api/blog/pt-a?lang=pt')
      expect(ptA.body.translations).toEqual([{ lang: 'en', slug: 'pt-b' }])

      // PT B ficou sem par (o EN homónimo foi para o PT A, por translationOf).
      const ptB = await getJson<DetailBody>('/api/blog/pt-b?lang=pt')
      expect(ptB.status).toBe(200)
      expect(ptB.body.translations).toEqual([])

      // O EN `pt-b` declara o PT A como par.
      const enB = await getJson<DetailBody>('/api/blog/pt-b?lang=en')
      expect(enB.status).toBe(200)
      expect(enB.body.translations).toEqual([{ lang: 'pt', slug: 'pt-a' }])

      // Fallback same-slug continua a funcionar quando não há translationOf.
      const samePt = await getJson<DetailBody>('/api/blog/mesmo-slug?lang=pt')
      expect(samePt.body.translations).toEqual([{ lang: 'en', slug: 'mesmo-slug' }])
      const sameEn = await getJson<DetailBody>('/api/blog/mesmo-slug?lang=en')
      expect(sameEn.body.translations).toEqual([{ lang: 'pt', slug: 'mesmo-slug' }])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('translationOf para slug PT inexistente: aviso, post continua publicado e sem par (não cai para same-slug)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const dir = makeBlogDir({
      ...ptPost('real', 'Real'),
      // Existe PT com o mesmo slug, mas o translationOf aponta para outro
      // lado que não existe: não pode emparelhar por same-slug.
      ...ptPost('orfao', 'Órfão PT'),
      ...enPost('orfao', 'fantasma'),
    })
    try {
      process.env.BLOG_CONTENT_DIR = dir
      await cacheDelPrefix('blog:posts:')

      const list = await getJson<BlogListResponse>('/api/blog?lang=en')
      expect(list.status).toBe(200)
      expect(list.body.total).toBe(1)
      expect(list.body.data.map((p) => p.slug)).toEqual(['orfao'])

      const en = await getJson<DetailBody>('/api/blog/orfao?lang=en')
      expect(en.status).toBe(200)
      expect(en.body.translations).toEqual([])

      const pt = await getJson<DetailBody>('/api/blog/orfao?lang=pt')
      expect(pt.status).toBe(200)
      expect(pt.body.translations).toEqual([])

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('PT inexistente'))
    } finally {
      warn.mockRestore()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('GET /api/blog — conteúdo real do repo (pares translationOf)', () => {
  it('17 PT + 17 EN e o par bem-vindo ↔ welcome funciona nos dois sentidos', async () => {
    delete process.env.BLOG_CONTENT_DIR
    await cacheDelPrefix('blog:posts:')

    const ptList = await getJson<BlogListResponse>('/api/blog')
    const enList = await getJson<BlogListResponse>('/api/blog?lang=en')
    expect(ptList.status).toBe(200)
    expect(enList.status).toBe(200)
    expect(ptList.body.total).toBe(17)
    expect(enList.body.total).toBe(17)
    expect(ptList.body.data.every((p) => p.lang === 'pt')).toBe(true)
    expect(enList.body.data.every((p) => p.lang === 'en')).toBe(true)

    const pt = await getJson<DetailBody>('/api/blog/bem-vindo-ao-blog-patacerta')
    expect(pt.status).toBe(200)
    expect(pt.body.translations).toEqual([{ lang: 'en', slug: 'welcome-to-patacerta-blog' }])

    const en = await getJson<DetailBody>('/api/blog/welcome-to-patacerta-blog?lang=en')
    expect(en.status).toBe(200)
    expect(en.body.translations).toEqual([{ lang: 'pt', slug: 'bem-vindo-ao-blog-patacerta' }])

    // Slug PT pedido em EN → 404 com o slug EN real.
    const wrongLang = await getJson<{
      code: string
      translation?: { lang: string; slug: string }
    }>('/api/blog/bem-vindo-ao-blog-patacerta?lang=en')
    expect(wrongLang.status).toBe(404)
    expect(wrongLang.body.code).toBe('BLOG_POST_NOT_FOUND')
    expect(wrongLang.body.translation).toEqual({
      lang: 'en',
      slug: 'welcome-to-patacerta-blog',
    })
  })
})

// ============================================
// SEO-08 — posts com data futura não são publicados
// ============================================
describe('SEO-08 — filtro de datas futuras (UTC)', () => {
  it('getPublishedPosts exclui posts com date > hoje e mantém os de hoje/passado', async () => {
    const today = new Date().toISOString().slice(0, 10)
    const dir = makeBlogDir({
      'passado.md': md({ title: 'Passado', date: '2026-01-10' }, 'Corpo passado.'),
      'hoje.md': md({ title: 'Hoje', date: today }, 'Corpo hoje.'),
      'futuro.md': md({ title: 'Futuro', date: '2099-01-01' }, 'Corpo futuro.'),
    })
    try {
      process.env.BLOG_CONTENT_DIR = dir
      await cacheDelPrefix('blog:posts:')

      const posts = await getPublishedPosts()
      expect(posts.map((p) => p.slug).sort()).toEqual(['hoje', 'passado'])
      expect(posts.some((p) => p.slug === 'futuro')).toBe(false)
      expect(await getPublishedPosts('pt')).toHaveLength(2)
      expect(await getPublishedPostBySlug('futuro')).toBeNull()
      expect(await getPublishedPostBySlug('passado')).not.toBeNull()
    } finally {
      delete process.env.BLOG_CONTENT_DIR
      await cacheDelPrefix('blog:posts:')
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('API /api/blog e /api/blog/:slug não expõem o post futuro', async () => {
    const today = new Date().toISOString().slice(0, 10)
    const dir = makeBlogDir({
      'visivel.md': md({ title: 'Visível', date: today }, 'Corpo visível.'),
      'agendado.md': md({ title: 'Agendado', date: '2099-01-01' }, 'Corpo agendado.'),
    })
    try {
      process.env.BLOG_CONTENT_DIR = dir
      await cacheDelPrefix('blog:posts:')

      const list = await getJson<BlogListResponse>('/api/blog?lang=pt')
      expect(list.status).toBe(200)
      expect(list.body.total).toBe(1)
      expect(list.body.data.map((p) => p.slug)).toEqual(['visivel'])

      const detail = await getJson('/api/blog/agendado?lang=pt')
      expect(detail.status).toBe(404)
    } finally {
      delete process.env.BLOG_CONTENT_DIR
      await cacheDelPrefix('blog:posts:')
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
