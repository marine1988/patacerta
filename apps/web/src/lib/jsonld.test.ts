import { describe, expect, it } from 'vitest'
import { blogJsonLd, blogPostingJsonLd, organizationJsonLd } from './jsonld'
import { SOCIAL_LINKS } from './social'

/**
 * `Organization` JSON-LD (PATA-SOCIAL-2).
 *
 * O `sameAs` tem de vir de `lib/social.ts` — se alguém voltar a escrever os
 * URLs à mão neste ficheiro, o footer e o structured data divergem em
 * silêncio (Google deixa de associar os perfis ao domínio).
 */
describe('organizationJsonLd', () => {
  it('expõe exactamente os 3 perfis oficiais em sameAs, na ordem de social.ts', () => {
    const { sameAs } = organizationJsonLd() as { sameAs: string[] }

    expect(sameAs).toEqual([
      'https://www.instagram.com/patacerta.pt/',
      'https://www.youtube.com/@patacerta-pt',
      'https://www.tiktok.com/@patacerta.pt',
    ])
    // Prova da fonte única: é literalmente o mapa de `SOCIAL_LINKS`.
    expect(sameAs).toEqual(SOCIAL_LINKS.map((link) => link.url))
  })

  it('mantém o resto do nó Organization intacto', () => {
    const org = organizationJsonLd() as Record<string, unknown>

    expect(org['@context']).toBe('https://schema.org')
    expect(org['@type']).toBe('Organization')
    expect(org.name).toBe('PataCerta')
    expect(org.knowsLanguage).toEqual(['pt-PT', 'en'])
    expect(org.areaServed).toEqual({ '@type': 'Country', name: 'Portugal' })
    expect(String(org.url)).toMatch(/^https?:\/\//)
    // SEO-18d: logo raster PNG 512×512 (não SVG) em ImageObject.
    expect(org.logo).toMatchObject({
      '@type': 'ImageObject',
      width: 512,
      height: 512,
    })
    expect(String((org.logo as { url: string }).url)).toMatch(/^https?:\/\/.+\/icon-512\.png$/)
    expect(org.contactPoint).toMatchObject({
      '@type': 'ContactPoint',
      email: 'info@patacerta.pt',
      contactType: 'customer support',
    })
    expect(typeof org.description).toBe('string')
    expect((org.description as string).length).toBeGreaterThan(20)
  })

  it('não inclui URLs a mais nem duplicados no sameAs', () => {
    const { sameAs } = organizationJsonLd() as { sameAs: string[] }

    expect(sameAs).toHaveLength(SOCIAL_LINKS.length)
    expect(new Set(sameAs).size).toBe(sameAs.length)
    for (const url of sameAs) {
      expect(new URL(url).protocol).toBe('https:')
    }
  })
})

describe('websiteJsonLd (SEO-18c)', () => {
  it('declara os dois idiomas e um SearchAction por idioma', async () => {
    const { websiteJsonLd } = await import('./jsonld')
    const site = websiteJsonLd() as {
      inLanguage: string[]
      potentialAction: Array<{ target: string; inLanguage: string }>
    }

    expect(site.inLanguage).toEqual(['pt-PT', 'en'])
    expect(site.potentialAction).toHaveLength(2)
    expect(site.potentialAction[0]).toMatchObject({
      target: expect.stringMatching(/\/pesquisar\?q=\{search_term_string\}$/),
      inLanguage: 'pt-PT',
    })
    expect(site.potentialAction[1]).toMatchObject({
      target: expect.stringMatching(/\/en\/search\?q=\{search_term_string\}$/),
      inLanguage: 'en',
    })
  })
})

describe('blogJsonLd', () => {
  it('constrói um Blog com blogPost absolutos no domínio canónico', () => {
    const node = blogJsonLd({
      path: '/blog',
      name: 'Blog PataCerta',
      description: 'Descrição do blog.',
      posts: [
        {
          path: '/blog/primeiro',
          name: 'Primeiro',
          datePublished: '2026-05-01',
          author: 'Equipa PataCerta',
        },
      ],
    }) as Record<string, unknown>

    expect(node['@context']).toBe('https://schema.org')
    expect(node['@type']).toBe('Blog')
    expect(node.inLanguage).toBe('pt-PT')
    expect(String(node.url)).toMatch(/^https?:\/\/.+\/blog$/)
    const posts = node.blogPost as Array<Record<string, unknown>>
    expect(posts).toHaveLength(1)
    expect(posts[0]!['@type']).toBe('BlogPosting')
    expect(posts[0]!.headline).toBe('Primeiro')
    expect(posts[0]!.datePublished).toBe('2026-05-01')
    expect(String(posts[0]!.url)).toMatch(/^https?:\/\/.+\/blog\/primeiro$/)
    expect((posts[0]!.author as Record<string, unknown>)['@type']).toBe('Organization')
  })
})

describe('blogPostingJsonLd', () => {
  const base = {
    path: '/blog/primeiro',
    headline: 'Primeiro artigo',
    description: 'Resumo.',
    datePublished: '2026-05-01',
    author: 'Ana Silva',
    image: '/breeds/pastor-alemao.jpg',
    tags: ['raças', 'treino'],
  }

  it('preenche headline, datas, autor, publisher, mainEntityOfPage e imagem', () => {
    const node = blogPostingJsonLd(base) as Record<string, unknown>

    expect(node['@context']).toBe('https://schema.org')
    expect(node['@type']).toBe('BlogPosting')
    expect(node.headline).toBe('Primeiro artigo')
    expect(node.description).toBe('Resumo.')
    expect(node.datePublished).toBe('2026-05-01')
    expect(node.dateModified).toBe('2026-05-01')
    expect(node.inLanguage).toBe('pt-PT')
    expect((node.author as Record<string, unknown>)['@type']).toBe('Person')
    expect((node.author as Record<string, unknown>).name).toBe('Ana Silva')
    const publisher = node.publisher as Record<string, unknown>
    expect(publisher['@type']).toBe('Organization')
    expect(publisher.name).toBe('PataCerta')
    const main = node.mainEntityOfPage as Record<string, unknown>
    expect(main['@type']).toBe('WebPage')
    expect(String(main['@id'])).toMatch(/^https?:\/\/.+\/blog\/primeiro$/)
    const image = node.image as string[]
    expect(image).toHaveLength(1)
    expect(image[0]).toMatch(/^https?:\/\/.+\/breeds\/pastor-alemao\.jpg$/)
    expect(node.keywords).toBe('raças, treino')
  })

  it('omite imagem e keywords quando ausentes e usa Organization para a equipa', () => {
    const node = blogPostingJsonLd({
      ...base,
      image: null,
      tags: [],
      author: 'Equipa PataCerta',
    }) as Record<string, unknown>

    expect(node).not.toHaveProperty('image')
    expect(node).not.toHaveProperty('keywords')
    expect((node.author as Record<string, unknown>)['@type']).toBe('Organization')
  })
})
