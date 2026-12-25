/**
 * GEO fase 1 — answer engines + E-E-A-T (PATA-SEO-GEO-LLMS-1) — @prod-safe.
 *
 * Cobre:
 *  - `/sobre` (PT) e `/en/about` (EN): 200, h1, título, breadcrumb, canonical,
 *    hreflang par, `AboutPage` + `BreadcrumbList` JSON-LD (mainEntity →
 *    `#organization`), link no footer;
 *  - `/llms.txt`: categorias reais activas, links para `/sobre`, `/blog`,
 *    `/perguntas-frequentes`, `/llms-full.txt`, sem placeholder;
 *  - `/llms-full.txt` (PT) e `/en/llms-full.txt` (EN): 200 `text/plain`, com
 *    artigos, FAQs e categorias, sem duplicação de idioma;
 *  - bloco "Resposta rápida" (`quickAnswer`): artigos sem campo ficam iguais;
 *    artigos com campo mostram a caixa entre o título e o corpo;
 *  - redirects de caixa 301 para `/sobre` e `/en/about` (nginx, só fora de local).
 */

import { test, expect } from '../fixtures/test'
import { EXPECTED_PUBLIC_URL } from '../fixtures/env'

const HEAD_TIMEOUT = 25_000

interface PageJsonLdBlock {
  '@type': string | string[]
  [key: string]: unknown
}

async function pageJsonLdBlocks(page: import('@playwright/test').Page): Promise<PageJsonLdBlock[]> {
  const scripts = page.locator('script[type="application/ld+json"][data-managed="patacerta-page"]')
  await expect(scripts.first()).toBeAttached({ timeout: HEAD_TIMEOUT })
  const raws = (await scripts.allTextContents()).filter((raw) => raw.trim().length > 0)
  // `serializeJsonLd` junta vários nós num só script como array JSON.
  return raws.flatMap((raw) => {
    const parsed = JSON.parse(raw) as PageJsonLdBlock | PageJsonLdBlock[]
    return Array.isArray(parsed) ? parsed : [parsed]
  })
}

function hasType(block: PageJsonLdBlock, type: string): boolean {
  return Array.isArray(block['@type']) ? block['@type'].includes(type) : block['@type'] === type
}

/**
 * Mocka `GET /api/blog/:slug` (e a listagem) no browser para testar o bloco
 * "Resposta rápida" sem depender de conteúdo real nem da API disponível em
 * `vite preview` local. `@prod-safe`: nada é escrito no alvo.
 */
async function mockBlogPost(
  page: import('@playwright/test').Page,
  post: { slug: string; quickAnswer: string | null },
) {
  await page.route(/\/api\/blog(?:\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: [], total: 0, lang: 'pt' }),
    }),
  )
  await page.route(new RegExp(`/api/blog/${post.slug}(?:\\?.*)?$`), (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        slug: post.slug,
        lang: 'pt',
        title: 'Exemplo de resposta rápida',
        excerpt: 'Resumo do exemplo.',
        date: '2026-06-01',
        author: 'Equipa PataCerta',
        tags: ['exemplo'],
        coverImage: null,
        readingMinutes: 1,
        contentMd: '## Secção\n\nCorpo do artigo de exemplo.',
        quickAnswer: post.quickAnswer,
        translations: [],
      }),
    }),
  )
}

test.describe('GEO fase 1 @prod-safe', () => {
  // ── /sobre ↔ /en/about ────────────────────────────────────────────────
  const ABOUT_PAGES = [
    {
      path: '/sobre',
      title: 'Sobre a PataCerta',
      heading: 'Sobre a PataCerta',
      lang: 'pt-PT',
      h1: /Criadores verificados/i,
      otherPath: '/en/about',
    },
    {
      path: '/en/about',
      title: 'About PataCerta',
      heading: 'About PataCerta',
      lang: 'en',
      h1: /Verified breeders/i,
      otherPath: '/sobre',
    },
  ] as const

  for (const entry of ABOUT_PAGES) {
    test(`${entry.path}: 200, h1, breadcrumb e JSON-LD AboutPage`, async ({ page }) => {
      const response = await page.goto(entry.path)
      expect(response?.status(), `${entry.path} devia ser 200`).toBe(200)

      await expect.poll(() => page.title(), { timeout: HEAD_TIMEOUT }).toBe(entry.title)
      await expect(page.locator('h1')).toContainText(entry.h1, { timeout: HEAD_TIMEOUT })
      expect(await page.locator('html').getAttribute('lang')).toBe(entry.lang)

      // Canonical self e par hreflang PT↔EN.
      const canonical = await page.locator('link[rel="canonical"]').first().getAttribute('href')
      expect(canonical, `canonical em ${entry.path}`).toMatch(new RegExp(`${entry.path}$`))

      const alternates = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((links) =>
          links.map((link) => ({
            hreflang: link.getAttribute('hreflang'),
            href: link.getAttribute('href') ?? '',
          })),
        )
      const ptAlt = alternates.find((alt) => alt.hreflang === 'pt-PT')
      const enAlt = alternates.find((alt) => alt.hreflang === 'en')
      expect(ptAlt?.href, 'hreflang pt-PT').toMatch(/\/sobre$/)
      expect(enAlt?.href, 'hreflang en').toMatch(/\/en\/about$/)

      const blocks = await pageJsonLdBlocks(page)
      const about = blocks.find((block) => hasType(block, 'AboutPage'))
      expect(about, `AboutPage JSON-LD em falta em ${entry.path}`).toBeTruthy()
      expect(about!.name).toBe(entry.title)
      expect(about!.inLanguage).toBe(entry.lang)
      expect(String(about!.url)).toMatch(new RegExp(`${entry.path}$`))
      expect(about!.mainEntity).toEqual({ '@id': expect.stringMatching(/#organization$/) })

      const breadcrumb = blocks.find((block) => hasType(block, 'BreadcrumbList'))
      expect(breadcrumb, `BreadcrumbList em falta em ${entry.path}`).toBeTruthy()
      const items = breadcrumb!.itemListElement as Array<{ item: string }>
      expect(items.length).toBeGreaterThanOrEqual(2)
      expect(items[0]!.item).toMatch(
        EXPECTED_PUBLIC_URL ? new RegExp(`^${EXPECTED_PUBLIC_URL}`) : /^https?:\/\//,
      )
      expect(items[items.length - 1]!.item).toMatch(new RegExp(`${entry.path}$`))

      // Conteúdo de verificação visível (secção E-E-A-T).
      await expect(page.locator('[data-testid="about-verification"]')).toBeVisible()
    })
  }

  test('footer tem link para /sobre (PT) e /en/about (EN)', async ({ page }) => {
    await page.goto('/')
    const ptLink = page.locator('footer a[href="/sobre"]:visible').first()
    await expect(ptLink).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(ptLink).toHaveText(/Sobre a PataCerta/)

    await page.goto('/en')
    const enLink = page.locator('footer a[href="/en/about"]:visible').first()
    await expect(enLink).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(enLink).toHaveText(/About PataCerta/)
  })

  test('301: /Sobre → /sobre e /en/About → /en/about', async ({ request, caps }) => {
    test.skip(caps.env === 'local', 'redirects vivem no nginx (sem nginx em local)')

    for (const [from, to] of [
      ['/Sobre', '/sobre'],
      ['/en/About', '/en/about'],
    ] as Array<[string, string]>) {
      const res = await request.get(from, { maxRedirects: 0 })
      expect(res.status(), `${from} devia redireccionar`).toBe(301)
      // O nginx emite Location absoluto/relativo conforme o proxy à frente
      // (Traefik -> nginx http); o path tem de ser o canónico.
      const location = res.headers()['location'] ?? ''
      expect(new URL(location, 'https://example.test').pathname, `${from} → ${to}`).toBe(to)
    }
  })

  // ── llms.txt ──────────────────────────────────────────────────────────
  test('llms.txt tem categorias reais, /sobre e /llms-full.txt e sem placeholder', async ({
    request,
  }) => {
    const res = await request.get(`${EXPECTED_PUBLIC_URL ?? ''}/llms.txt`)
    expect(res.status()).toBe(200)
    expect((res.headers()['content-type'] ?? '').toLowerCase()).toContain('text/plain')

    const body = await res.text()
    for (const needle of [
      '/llms-full.txt',
      '/en/llms-full.txt',
      '/sobre',
      '/en/about',
      '/blog',
      '/en/blog',
      '/perguntas-frequentes',
      '/en/faq',
      '/simulador-raca',
      '/pesquisar',
      '/servicos/<categoria>/<distrito>',
    ]) {
      expect(body, `llms.txt sem ${needle}`).toContain(needle)
    }

    // As 6 categorias reais activas (não as antigas exportações do seed).
    for (const slug of [
      'passeio',
      'pet-sitting',
      'treino',
      'tosquia',
      'pet-hotel',
      'visitas-diarias',
    ]) {
      expect(body, `llms.txt sem a categoria ${slug}`).toContain(slug)
    }
    expect(body).not.toContain('__PUBLIC_URL__')
    expect(body).not.toContain('__BUILD_DATE__')
    // Identificadores são slugs, não `:id`.
    expect(body).not.toMatch(/\/criador\/:id/)
    expect(body).not.toMatch(/\/servicos\/:id/)
    // Política de bots e atribuição mantidas.
    expect(body).toContain('ChatGPT-User')
    expect(body).toContain('PerplexityBot')
    expect(body).toContain('Segundo a PataCerta')
  })

  // ── llms-full.txt ─────────────────────────────────────────────────────
  test('llms-full.txt (PT) e /en/llms-full.txt (EN): 200 text/plain com conteúdo integral', async ({
    request,
  }) => {
    for (const [path, lang] of [
      ['/llms-full.txt', 'pt'],
      ['/en/llms-full.txt', 'en'],
    ] as Array<[string, 'pt' | 'en']>) {
      const res = await request.get(`${EXPECTED_PUBLIC_URL ?? ''}${path}`)
      expect(res.status(), `${path}`).toBe(200)
      expect((res.headers()['content-type'] ?? '').toLowerCase(), `${path}`).toContain('text/plain')

      const body = await res.text()
      expect(body.length, `${path} demasiado curto`).toBeGreaterThan(20_000)
      expect(body, `${path} com placeholder`).not.toContain('__PUBLIC_URL__')
      expect(body, `${path} com placeholder de data`).not.toContain('__BUILD_DATE__')
      expect(body, `${path} sem data de geração`).toMatch(/<!-- generated \d{4}-\d{2}-\d{2} -->/)

      if (lang === 'pt') {
        expect(body).toContain('# PataCerta — Conteúdo completo (Português)')
        expect(body).toContain('## Categorias de serviços')
        expect(body).toContain('## Artigos do blog')
        expect(body).toContain('## Perguntas frequentes')
        expect(body).toContain('/blog/bem-vindo-ao-blog-patacerta')
        expect(body).toContain('O que é a PataCerta?')
        expect(body).toContain('Passeio de Cães')
        expect(body).not.toContain('What is PataCerta?')
        expect(body).not.toContain('/en/blog/')
      } else {
        expect(body).toContain('# PataCerta — Full content (English)')
        expect(body).toContain('## Service categories')
        expect(body).toContain('## Blog articles')
        expect(body).toContain('## Frequently asked questions')
        expect(body).toContain('/en/blog/welcome-to-patacerta-blog')
        expect(body).toContain('What is PataCerta?')
        expect(body).toContain('Dog Walking')
        expect(body).not.toContain('O que é a PataCerta?')
        expect(body).not.toContain('/blog/bem-vindo-ao-blog-patacerta')
      }
    }
  })

  // ── quickAnswer ───────────────────────────────────────────────────────
  test('artigo sem quickAnswer mantém-se sem caixa "Resposta rápida"', async ({ page }) => {
    await mockBlogPost(page, { slug: 'exemplo-sem-quick-answer', quickAnswer: null })

    const response = await page.goto('/blog/exemplo-sem-quick-answer')
    expect(response?.status()).toBe(200)
    await expect(page.locator('h1')).toContainText('Exemplo de resposta rápida', {
      timeout: HEAD_TIMEOUT,
    })
    await expect(page.locator('[data-testid="quick-answer"]')).toHaveCount(0)
  })

  test('artigo com quickAnswer mostra a caixa entre o título e o corpo', async ({ page }) => {
    const answer =
      'Um cão de porte médio precisa de dois passeios diários e de treino consistente para ficar equilibrado em casa.'
    await mockBlogPost(page, { slug: 'exemplo-com-quick-answer', quickAnswer: answer })

    const response = await page.goto('/blog/exemplo-com-quick-answer')
    expect(response?.status()).toBe(200)
    const box = page.locator('[data-testid="quick-answer"]')
    await expect(box).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(box).toContainText('Resposta rápida')
    await expect(box).toContainText(answer)

    // A caixa fica depois do h1 e antes do primeiro heading do corpo (H2).
    const order = await page.evaluate(() => {
      const h1 = document.querySelector('h1')
      const boxEl = document.querySelector('[data-testid="quick-answer"]')
      const firstH2 = document.querySelector('article h2, main h2')
      if (!h1 || !boxEl) return -1
      const afterH1 = Boolean(h1.compareDocumentPosition(boxEl) & Node.DOCUMENT_POSITION_FOLLOWING)
      const beforeH2 = firstH2
        ? Boolean(boxEl.compareDocumentPosition(firstH2) & Node.DOCUMENT_POSITION_FOLLOWING)
        : true
      return afterH1 && beforeH2 ? 1 : 0
    })
    expect(order, 'caixa tem de estar entre o h1 e o primeiro H2').toBe(1)
  })
})
