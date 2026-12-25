/**
 * Quick wins técnicos de SEO (PATA-SEO-QUICKWINS-1) — @prod-safe (read-only).
 *
 * Cobre o que os specs existentes ainda não guardavam:
 *  - SEO-04: rota desconhecida devolve HTTP 404 real (nginx), mantendo o shell
 *    da SPA; rotas válidas continuam 200;
 *  - SEO-05/18a: OG image é PNG 1200×630 com `og:image:alt` e `twitter:image:alt`;
 *  - SEO-06: `/pesquisar?tipo=servicos` tem canonical próprio self;
 *  - SEO-07: landings homónimas distrito vs concelho distinguem title/H1;
 *  - SEO-13: nenhum `<script type="application/ld+json">` vazio;
 *  - SEO-16: respostas `/api/*` levam `X-Robots-Tag: noindex`;
 *  - SEO-17: sitemap sem `changefreq`/`priority` e com lastmod em todas as urls;
 *  - SEO-18f: redirects 301 (`/blog/`, `/Pesquisar`, `/index.html`);
 *  - SEO-18g/h: `/feedback` é noindex e sai da sitemap; 404 sem canonical.
 *
 * O 404 HTTP e os 301 são responsabilidade do nginx: em `caps.env === 'local'`
 * (`vite preview`) fazem skip com razão explícita — no stack local não há
 * nginx. O resto corre em qualquer alvo (@prod-safe).
 */

import { test, expect, type APIRequestContext } from '../fixtures/test'
import { API_BASE_URL } from '../fixtures/demo-data'
import { EXPECTED_PUBLIC_URL } from '../fixtures/env'
import { slugify } from '@patacerta/shared'

const HEAD_TIMEOUT = 20_000

interface ApiService {
  id: number
  slug: string | null
  category: { nameSlug: string; namePt: string }
  district: { namePt: string }
  municipality: { namePt: string }
}

async function fetchServices(request: APIRequestContext): Promise<ApiService[]> {
  const res = await request.get(`${API_BASE_URL}/services?limit=100`)
  if (!res.ok()) return []
  const json = (await res.json()) as { data?: ApiService[] }
  return json.data ?? []
}

test.describe('SEO quick wins @prod-safe', () => {
  // ── SEO-04: 404 HTTP real ────────────────────────────────────────────
  test('rota desconhecida → HTTP 404 com o shell da SPA; rotas válidas → 200', async ({
    request,
    caps,
  }) => {
    test.skip(
      caps.env === 'local',
      'stack local (vite preview) não tem nginx — 404 real testa-se em stage/prod',
    )

    const missing = await request.get('/rota-inexistente-xyz', { maxRedirects: 0 })
    expect(missing.status(), '/rota-inexistente-xyz devia ser 404').toBe(404)
    const body = await missing.text()
    // O corpo continua a ser o shell da SPA (o utilizador vê o NotFound).
    expect(body).toContain('<div id="root">')

    for (const path of ['/', '/en', '/pesquisar', '/blog', '/pedir-servico']) {
      const res = await request.get(path, { maxRedirects: 0 })
      expect(res.status(), `${path} devia ser 200`).toBe(200)
    }
  })

  // ── SEO-18f: redirects canónicos ─────────────────────────────────────
  test('301: /blog/ → /blog, /Pesquisar → /pesquisar, /index.html → /', async ({
    request,
    caps,
  }) => {
    test.skip(caps.env === 'local', 'redirects vivem no nginx (sem nginx em local)')

    const cases: Array<[string, string]> = [
      ['/blog/', '/blog'],
      ['/Pesquisar', '/pesquisar'],
      ['/index.html', '/'],
      ['/en/Search', '/en/search'],
    ]
    for (const [from, to] of cases) {
      const res = await request.get(from, { maxRedirects: 0 })
      expect(res.status(), `${from} devia ser 301`).toBe(301)
      expect(res.headers()['location'], `Location de ${from}`).toContain(to)
    }
  })

  // ── SEO-05/18a: OG PNG + alt ─────────────────────────────────────────
  test('OG image é PNG 1200×630 servido com 200 e alt presente', async ({ page, request }) => {
    await page.goto('/')
    await expect
      .poll(() => page.locator('meta[property="og:image"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toMatch(/\/og-image\.png$/)

    expect(
      await page.locator('meta[property="og:image:type"]').first().getAttribute('content'),
    ).toBe('image/png')
    expect(
      await page.locator('meta[property="og:image:width"]').first().getAttribute('content'),
    ).toBe('1200')
    expect(
      await page.locator('meta[property="og:image:height"]').first().getAttribute('content'),
    ).toBe('630')
    const alt = await page.locator('meta[property="og:image:alt"]').first().getAttribute('content')
    expect(alt?.trim().length ?? 0).toBeGreaterThan(10)
    const twitterAlt = await page
      .locator('meta[name="twitter:image:alt"]')
      .first()
      .getAttribute('content')
    expect(twitterAlt?.trim().length ?? 0).toBeGreaterThan(10)

    // O PNG existe e é servido como imagem.
    const img = await request.get('/og-image.png', { maxRedirects: 0 })
    expect(img.status()).toBe(200)
    expect(img.headers()['content-type']).toContain('image/png')
  })

  // ── SEO-06: canonical da vista de serviços ───────────────────────────
  test('/pesquisar?tipo=servicos tem canonical próprio self', async ({ page }) => {
    await page.goto('/pesquisar?tipo=servicos')
    const origin = EXPECTED_PUBLIC_URL ?? new URL(page.url()).origin
    await expect
      .poll(() => page.locator('link[rel="canonical"]').first().getAttribute('href'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe(`${origin}/pesquisar?tipo=servicos`)
    await expect
      .poll(() => page.locator('meta[property="og:url"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe(`${origin}/pesquisar?tipo=servicos`)
  })

  // ── SEO-07: landings homónimas distinguem-se ─────────────────────────
  test('landing de distrito e de concelho têm title e H1 diferentes', async ({ page, request }) => {
    const services = await fetchServices(request)
    const sample = services.find((s) => s.category && s.district && s.municipality)
    test.skip(!sample, 'sem serviços publicados neste alvo')

    const cat = sample!.category.nameSlug
    const dist = slugify(sample!.district.namePt)
    const mun = slugify(sample!.municipality.namePt)

    await page.goto(`/servicos/${cat}/${dist}`)
    const distH1 = (await page.locator('main h1').first().textContent()) ?? ''
    expect(distH1).toContain('no distrito de')

    await page.goto(`/servicos/${cat}/${dist}/${mun}`)
    await expect(page.locator('main h1').first()).toContainText('(concelho)')
    const munH1 = (await page.locator('main h1').first().textContent()) ?? ''
    expect(munH1).not.toBe(distH1)
  })

  // ── SEO-13: nenhum JSON-LD vazio ─────────────────────────────────────
  test('/ e /pedir-servico sem scripts JSON-LD vazios (todos parseáveis)', async ({ page }) => {
    for (const path of ['/', '/pedir-servico']) {
      await page.goto(path)
      // Espera pelos scripts globais do SiteJsonLd.
      await expect
        .poll(
          () =>
            page.evaluate(
              () => document.querySelectorAll('script[type="application/ld+json"]').length,
            ),
          { timeout: HEAD_TIMEOUT },
        )
        .toBeGreaterThan(0)

      const raw = await page.evaluate(() =>
        Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(
          (s) => s.textContent ?? '',
        ),
      )
      expect(raw.length, `sem JSON-LD em ${path}`).toBeGreaterThan(0)
      for (const text of raw) {
        expect(text.trim().length, `script JSON-LD vazio em ${path}`).toBeGreaterThan(0)
        expect(() => JSON.parse(text)).not.toThrow()
      }
    }
  })

  // ── SEO-16: X-Robots-Tag na API ──────────────────────────────────────
  test('respostas da API levam X-Robots-Tag: noindex', async ({ request }) => {
    const res = await request.get(`${API_BASE_URL}/status`)
    // Em stage há ainda o `ROBOTS_HEADER` do nginx (noindex, nofollow), que
    // se junta ao da API — ambos contêm noindex. Em produção só vem o da API.
    expect(res.headers()['x-robots-tag'] ?? '').toContain('noindex')
  })

  // ── SEO-17 + 18g: sitemap ────────────────────────────────────────────
  test('sitemap sem changefreq/priority, sem /feedback e com lastmod em todas as urls', async ({
    request,
  }) => {
    const res = await request.get(`${API_BASE_URL.replace(/\/api$/, '')}/sitemap.xml`)
    expect(res.status()).toBe(200)
    const xml = await res.text()

    expect(xml).not.toContain('<changefreq>')
    expect(xml).not.toContain('<priority>')
    expect(xml).not.toContain('/feedback</loc>')
    const urlCount = (xml.match(/<url>/g) ?? []).length
    const lastmodCount = (xml.match(/<lastmod>/g) ?? []).length
    expect(urlCount).toBeGreaterThan(0)
    expect(lastmodCount, 'cada <url> deve ter <lastmod>').toBe(urlCount)
  })

  // ── SEO-18g/h: feedback noindex, 404 sem canonical ───────────────────
  test('/feedback é noindex e a 404 não emite canonical', async ({ page }) => {
    await page.goto('/feedback')
    await expect
      .poll(() => page.locator('meta[name="robots"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toContain('noindex')

    await page.goto('/rota-inexistente-xyz')
    await expect(page.locator('main')).toContainText('404', { timeout: HEAD_TIMEOUT })
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0)
    await expect
      .poll(() => page.locator('meta[name="robots"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toContain('noindex')
  })
})
