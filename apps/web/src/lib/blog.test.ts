import { describe, expect, it } from 'vitest'
import {
  blogIndexPath,
  blogNotFoundTranslation,
  blogPostAlternatePaths,
  blogSwitchTargets,
  blogTranslationPath,
  type BlogPost,
} from './blog'

function makePost(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    slug: 'bem-vindo-ao-blog-patacerta',
    lang: 'pt',
    title: 'Bem-vindo ao Blog PataCerta',
    excerpt: 'Resumo.',
    date: '2026-12-23',
    author: 'Equipa PataCerta',
    tags: ['blog'],
    coverImage: null,
    readingMinutes: 2,
    contentMd: 'Corpo.',
    translations: [{ lang: 'en', slug: 'welcome-to-patacerta-blog' }],
    ...overrides,
  }
}

describe('blogPostAlternatePaths', () => {
  it('artigo PT com par EN declara os dois slugs reais', () => {
    expect(blogPostAlternatePaths(makePost())).toEqual({
      pt: '/blog/bem-vindo-ao-blog-patacerta',
      en: '/en/blog/welcome-to-patacerta-blog',
    })
  })

  it('artigo EN com par PT usa os slugs reais (EN não é o slug PT)', () => {
    const post = makePost({
      slug: 'welcome-to-patacerta-blog',
      lang: 'en',
      translations: [{ lang: 'pt', slug: 'bem-vindo-ao-blog-patacerta' }],
    })
    expect(blogPostAlternatePaths(post)).toEqual({
      pt: '/blog/bem-vindo-ao-blog-patacerta',
      en: '/en/blog/welcome-to-patacerta-blog',
    })
  })

  it('artigo sem par → self (só hreflang próprio)', () => {
    expect(blogPostAlternatePaths(makePost({ translations: [] }))).toBe('self')
    expect(
      blogPostAlternatePaths(makePost({ slug: 'solo-en', lang: 'en', translations: [] })),
    ).toBe('self')
  })
})

describe('blogSwitchTargets', () => {
  it('PT com par → slug EN do par; sem par → índice EN', () => {
    expect(blogSwitchTargets(makePost(), 'pt')).toEqual({
      en: '/en/blog/welcome-to-patacerta-blog',
    })
    expect(blogSwitchTargets(makePost({ translations: [] }), 'pt')).toEqual({
      en: '/en/blog',
    })
  })

  it('EN com par → slug PT do par; sem par → índice PT', () => {
    const en = makePost({
      slug: 'welcome-to-patacerta-blog',
      lang: 'en',
      translations: [{ lang: 'pt', slug: 'bem-vindo-ao-blog-patacerta' }],
    })
    expect(blogSwitchTargets(en, 'en')).toEqual({
      pt: '/blog/bem-vindo-ao-blog-patacerta',
    })
    expect(blogSwitchTargets({ ...en, translations: [] }, 'en')).toEqual({ pt: '/blog' })
  })

  it('sem post (carregamento/404) → índice do outro idioma', () => {
    expect(blogSwitchTargets(null, 'pt')).toEqual({ en: '/en/blog' })
    expect(blogSwitchTargets(null, 'en')).toEqual({ pt: '/blog' })
  })
})

describe('blogTranslationPath / blogIndexPath', () => {
  it('mapeia idioma para o path público', () => {
    expect(blogTranslationPath({ lang: 'pt', slug: 'ola' })).toBe('/blog/ola')
    expect(blogTranslationPath({ lang: 'en', slug: 'hello' })).toBe('/en/blog/hello')
    expect(blogIndexPath('pt')).toBe('/blog')
    expect(blogIndexPath('en')).toBe('/en/blog')
  })
})

describe('blogNotFoundTranslation', () => {
  it('lê translation de um 404 BLOG_POST_NOT_FOUND', () => {
    const error = {
      response: {
        status: 404,
        data: {
          error: 'Artigo não encontrado',
          code: 'BLOG_POST_NOT_FOUND',
          translation: { lang: 'en', slug: 'welcome-to-patacerta-blog' },
        },
      },
    }
    expect(blogNotFoundTranslation(error)).toEqual({
      lang: 'en',
      slug: 'welcome-to-patacerta-blog',
    })
  })

  it('sem translation, noutro código ou com slug inválido → null', () => {
    expect(
      blogNotFoundTranslation({
        response: { data: { code: 'BLOG_POST_NOT_FOUND', error: 'Artigo não encontrado' } },
      }),
    ).toBeNull()
    expect(
      blogNotFoundTranslation({
        response: {
          data: {
            code: 'BLOG_POST_NOT_FOUND',
            translation: { lang: 'fr', slug: 'ola' },
          },
        },
      }),
    ).toBeNull()
    expect(
      blogNotFoundTranslation({
        response: {
          data: { code: 'BLOG_POST_NOT_FOUND', translation: { lang: 'en', slug: 'Mau Slug' } },
        },
      }),
    ).toBeNull()
    expect(blogNotFoundTranslation({ response: { data: { code: 'OTHER' } } })).toBeNull()
    expect(blogNotFoundTranslation(null)).toBeNull()
    expect(blogNotFoundTranslation(new Error('rede'))).toBeNull()
  })
})
