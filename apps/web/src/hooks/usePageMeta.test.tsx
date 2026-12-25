// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { usePageMeta, type PageMetaOptions } from './usePageMeta'

function Harness({ options }: { options: PageMetaOptions }) {
  usePageMeta(options)
  return null
}

let container: HTMLDivElement
let root: Root

  // React 18 `act` precisa desta flag global em ambiente jsdom.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function renderMeta(options: PageMetaOptions) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<Harness options={options} />)
  })
}

async function cleanup() {
  await act(async () => {
    root?.unmount()
  })
  container?.remove()
}

beforeEach(() => {
  document.head.innerHTML = ''
  document.title = ''
  window.history.replaceState({}, '', '/')
})

afterEach(async () => {
  await cleanup()
})

const meta = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')
const link = (selector: string) => document.head.querySelector(selector)?.getAttribute('href')
const alternates = () =>
  Array.from(
    document.head.querySelectorAll<HTMLLinkElement>(
      'link[rel="alternate"][data-managed="patacerta"]',
    ),
  ).map((el) => ({ hreflang: el.getAttribute('hreflang'), href: el.getAttribute('href') }))

describe('usePageMeta — OG/Twitter defaults (SEO-05/18)', () => {
  it('usa PNG 1200×630, alt e tipo website por omissão', async () => {
    await renderMeta({ title: 'Pedir um serviço', canonicalPath: '/pedir-servico' })

    expect(document.title).toBe('Pedir um serviço — PataCerta')
    expect(meta('meta[property="og:image"]')).toBe('https://patacerta.pt/og-image.png')
    expect(meta('meta[property="og:image:type"]')).toBe('image/png')
    expect(meta('meta[property="og:image:width"]')).toBe('1200')
    expect(meta('meta[property="og:image:height"]')).toBe('630')
    expect(meta('meta[property="og:image:alt"]')).toContain('PataCerta')
    expect(meta('meta[name="twitter:image:alt"]')).toContain('PataCerta')
    expect(meta('meta[property="og:type"]')).toBe('website')
    expect(meta('meta[name="twitter:image"]')).toBe('https://patacerta.pt/og-image.png')
    expect(link('link[rel="canonical"]')).toBe('https://patacerta.pt/pedir-servico')
    expect(meta('meta[property="og:url"]')).toBe('https://patacerta.pt/pedir-servico')
  })

  it('emite os 3 alternates PT/EN/x-default', async () => {
    await renderMeta({ title: 'Blog', canonicalPath: '/blog' })

    expect(alternates()).toEqual([
      { hreflang: 'pt-PT', href: 'https://patacerta.pt/blog' },
      { hreflang: 'en', href: 'https://patacerta.pt/en/blog' },
      { hreflang: 'x-default', href: 'https://patacerta.pt/blog' },
    ])
  })

  it('com imageUrl própria: alt acompanha, tipo deriva da extensão e width/height não são herdados', async () => {
    await renderMeta({
      title: 'Artigo',
      description: 'Descrição do artigo',
      canonicalPath: '/blog/artigo',
      imageUrl: '/patacerta-uploads/capa.jpg',
      imageAlt: 'Título do artigo',
      type: 'article',
    })

    expect(meta('meta[property="og:type"]')).toBe('article')
    expect(meta('meta[property="og:image"]')).toBe(
      'https://patacerta.pt/patacerta-uploads/capa.jpg',
    )
    expect(meta('meta[property="og:image:type"]')).toBe('image/jpeg')
    expect(meta('meta[property="og:image:alt"]')).toBe('Título do artigo')
    expect(meta('meta[name="twitter:image:alt"]')).toBe('Título do artigo')
    expect(document.head.querySelector('meta[property="og:image:width"]')).toBeNull()
    expect(document.head.querySelector('meta[property="og:image:height"]')).toBeNull()
  })
})

describe('usePageMeta — canonical da vista de serviços (SEO-06)', () => {
  it('preserva ?tipo=servicos no canonical e nos alternates', async () => {
    await renderMeta({ title: 'Serviços', canonicalPath: '/pesquisar?tipo=servicos' })

    expect(link('link[rel="canonical"]')).toBe('https://patacerta.pt/pesquisar?tipo=servicos')
    expect(meta('meta[property="og:url"]')).toBe('https://patacerta.pt/pesquisar?tipo=servicos')
    expect(alternates()).toEqual([
      { hreflang: 'pt-PT', href: 'https://patacerta.pt/pesquisar?tipo=servicos' },
      { hreflang: 'en', href: 'https://patacerta.pt/en/search?tipo=servicos' },
      { hreflang: 'x-default', href: 'https://patacerta.pt/pesquisar?tipo=servicos' },
    ])
  })

  it('em EN localiza path e mantém a query canónica', async () => {
    window.history.replaceState({}, '', '/en/search?tipo=servicos')
    await renderMeta({ title: 'Services', canonicalPath: '/pesquisar?tipo=servicos' })

    expect(link('link[rel="canonical"]')).toBe('https://patacerta.pt/en/search?tipo=servicos')
  })

  it('filtros extra não entram no canonical', async () => {
    await renderMeta({
      title: 'Pesquisar',
      canonicalPath: '/pesquisar?tipo=servicos&distrito=lisboa',
    })

    expect(link('link[rel="canonical"]')).toBe('https://patacerta.pt/pesquisar?tipo=servicos')
  })
})

describe('usePageMeta — JSON-LD sem script vazio (SEO-13)', () => {
  it('sem jsonLd não cria script ld+json', async () => {
    await renderMeta({ title: 'Feedback', canonicalPath: '/feedback', noIndex: true })

    expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0)
  })

  it('jsonLd undefined depois de uma página com JSON-LD remove o script anterior', async () => {
    await renderMeta({
      title: 'Com JSON-LD',
      canonicalPath: '/blog',
      jsonLd: { '@context': 'https://schema.org', '@type': 'BreadcrumbList' },
    })
    const first = document.head.querySelector('script[data-managed="patacerta-page"]')
    expect(first?.textContent?.length).toBeGreaterThan(0)

    await cleanup()
    await renderMeta({ title: 'Sem JSON-LD', canonicalPath: '/feedback' })

    expect(
      document.head.querySelectorAll(
        'script[type="application/ld+json"][data-managed="patacerta-page"]',
      ),
    ).toHaveLength(0)
    expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0)
  })

  it('com jsonLd cria script parseável (nunca vazio)', async () => {
    await renderMeta({
      title: 'Pesquisar',
      canonicalPath: '/pesquisar',
      jsonLd: [{ '@type': 'BreadcrumbList' }, { '@type': 'ItemList' }],
    })

    const scripts = document.head.querySelectorAll(
      'script[type="application/ld+json"][data-managed="patacerta-page"]',
    )
    expect(scripts).toHaveLength(1)
    const parsed = JSON.parse(scripts[0].textContent ?? '') as unknown[]
    expect(parsed).toHaveLength(2)
  })
})

describe('usePageMeta — 404 e noindex', () => {
  it('noCanonical remove o canonical (incluindo o estático do index.html)', async () => {
    const staticCanonical = document.createElement('link')
    staticCanonical.setAttribute('rel', 'canonical')
    staticCanonical.setAttribute('href', 'https://patacerta.pt/')
    document.head.appendChild(staticCanonical)

    await renderMeta({
      title: 'Página não encontrada',
      noIndex: true,
      noCanonical: true,
    })

    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull()
    expect(document.head.querySelectorAll('link[rel="alternate"]')).toHaveLength(0)
    expect(meta('meta[name="robots"]')).toBe('noindex,nofollow')
  })
})
