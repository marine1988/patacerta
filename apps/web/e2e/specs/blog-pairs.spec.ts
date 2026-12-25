/**
 * Blog PT↔EN — pairing de traduções via `translationOf` — @prod-safe.
 *
 * Cobre o que o card PATA-BLOG-PAIRS-1 promete para artigos com slugs
 * diferentes (ex.: `bem-vindo-ao-blog-patacerta` ↔ `welcome-to-patacerta-blog`):
 *  - alternates hreflang no `<head>` a apontar para os slugs reais
 *    (`pt-PT`, `en`, `x-default` → PT) e canonical do idioma corrente;
 *  - language switcher PT→EN vai para o slug EN do par e EN→PT volta ao
 *    slug PT (não ao mesmo slug);
 *  - visitar o slug de um idioma no URL do outro redirecciona (replace) para
 *    o slug do par no idioma certo;
 *  - slug inexistente mostra "não encontrado" com `noindex`, sem redirect;
 *  - `/blog` e `/en/blog` listam 17 artigos cada;
 *  - 390px sem overflow horizontal e 0 erros de consola/página.
 *
 * Só leitura (fixture `page`, sem chamadas de escrita) — seguro contra
 * stage/produção. Os pares usados vêm do conteúdo real do repo
 * (`apps/api/content/blog`).
 */

import { test, expect, type Page } from '../fixtures/test'
import { EXPECTED_PUBLIC_URL } from '../fixtures/env'
import { dismissConsentBanner } from '../fixtures/auth'

const HEAD_TIMEOUT = 20_000

interface PairCase {
  pt: string
  en: string
  enTitle: string | RegExp
}

const PAIRS: PairCase[] = [
  {
    pt: 'bem-vindo-ao-blog-patacerta',
    en: 'welcome-to-patacerta-blog',
    enTitle: 'Welcome to the PataCerta Blog',
  },
  {
    pt: 'quanto-custa-ter-um-cao-portugal',
    en: 'how-much-does-a-dog-cost-portugal',
    enTitle: /How Much Does a Dog Cost/i,
  },
]

/** Origem canónica esperada dos hrefs absolutos (`usePageMeta`/`seo.ts`). */
function originFor(page: Page): string {
  if (EXPECTED_PUBLIC_URL) return EXPECTED_PUBLIC_URL
  const url = new URL(page.url())
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return 'https://patacerta.pt'
  return url.origin
}

function abs(page: Page, path: string): string {
  return `${originFor(page)}${path}`
}

/** Alternates geridos pelo `usePageMeta` (`data-managed="patacerta"`). */
async function headAlternates(page: Page): Promise<Record<string, string>> {
  return page
    .locator('link[rel="alternate"][hreflang][data-managed="patacerta"]')
    .evaluateAll((els) =>
      Object.fromEntries(
        els.map((el) => [el.getAttribute('hreflang') ?? '', el.getAttribute('href') ?? '']),
      ),
    )
}

async function waitForAlternates(page: Page, expected: Record<string, string>): Promise<void> {
  await expect
    .poll(async () => await headAlternates(page), { timeout: HEAD_TIMEOUT })
    .toEqual(expected)
}

/**
 * Erros de consola/página. Ignora o único ruído pré-existente conhecido em
 * stage: violação CSP do `eval` do zod (`validation-vendor-*.js`) — herdado e
 * alheio a esta funcionalidade — e o 404 de rede propositado do redirect.
 */
function trackErrors(page: Page): () => string[] {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    if (/securitypolicyviolation|script-src|validation-vendor/i.test(text)) return
    if (/Failed to load resource.*404/i.test(text)) return
    errors.push(`console: ${text}`)
  })
  return () => errors
}

async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    innerWidth: window.innerWidth,
  }))
  expect(
    metrics.scrollWidth,
    `${label}: overflow horizontal (scrollWidth ${metrics.scrollWidth} > innerWidth ${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1)
}

test.describe('Blog PT↔EN — pairing translationOf @prod-safe', () => {
  test('artigo PT: hreflang reais, canonical e switcher EN→PT', async ({ page }) => {
    const errors = trackErrors(page)
    const pair = PAIRS[0]!
    const ptPath = `/blog/${pair.pt}`
    const enPath = `/en/blog/${pair.en}`

    await page.goto(ptPath)
    const h1 = page.locator('main h1')
    await expect(h1).toBeVisible({ timeout: HEAD_TIMEOUT })
    const ptTitle = (await h1.innerText()).trim()
    expect(ptTitle.length).toBeGreaterThan(0)

    // Canonical PT + alternates com os slugs reais (PT e EN diferem).
    await expect
      .poll(() => page.locator('link[rel="canonical"]').first().getAttribute('href'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe(abs(page, ptPath))
    await waitForAlternates(page, {
      'pt-PT': abs(page, ptPath),
      en: abs(page, enPath),
      'x-default': abs(page, ptPath),
    })

    // Switcher EN aponta directamente para o slug EN do par.
    const enSwitcher = page.locator('header [data-testid="lang-switcher-en"]:visible').first()
    await expect(enSwitcher).toHaveAttribute('href', enPath)
    await enSwitcher.click()

    await expect(page).toHaveURL(new RegExp(`${enPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main h1')).toHaveText(pair.enTitle, { timeout: HEAD_TIMEOUT })

    // No artigo EN: canonical EN e alternates continuam a apontar para o par.
    await expect
      .poll(() => page.locator('link[rel="canonical"]').first().getAttribute('href'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe(abs(page, enPath))
    await waitForAlternates(page, {
      'pt-PT': abs(page, ptPath),
      en: abs(page, enPath),
      'x-default': abs(page, ptPath),
    })

    // Switcher PT volta ao slug PT (não a `/en/blog/<slug-pt>`).
    const ptSwitcher = page.locator('header [data-testid="lang-switcher-pt"]:visible').first()
    await expect(ptSwitcher).toHaveAttribute('href', ptPath)
    await ptSwitcher.click()
    await expect(page).toHaveURL(new RegExp(`${ptPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await expect(page.locator('main h1')).toHaveText(ptTitle, { timeout: HEAD_TIMEOUT })

    expect(errors(), `erros de consola/página: ${JSON.stringify(errors())}`).toEqual([])
  })

  test('slug no idioma errado redirecciona (replace) para o slug do par nos dois sentidos', async ({
    page,
  }) => {
    const errors = trackErrors(page)
    const [first, second] = PAIRS as [PairCase, PairCase]

    // /en/blog/<slug-pt> → /en/blog/<slug-en> (replace: não deixa histórico extra)
    await page.goto(`/en/blog/${first.pt}`)
    await expect(page).toHaveURL(new RegExp(`/en/blog/${first.en}$`), { timeout: HEAD_TIMEOUT })
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main h1')).toHaveText(first.enTitle, { timeout: HEAD_TIMEOUT })
    const historyLen = await page.evaluate(() => window.history.length)
    expect(historyLen, 'redirect não usou replace (history.length inesperado)').toBeLessThanOrEqual(
      2,
    )

    // /blog/<slug-en> → /blog/<slug-pt>
    await page.goto(`/blog/${first.en}`)
    await expect(page).toHaveURL(new RegExp(`/blog/${first.pt}$`), { timeout: HEAD_TIMEOUT })
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await expect(page.locator('main h1')).not.toHaveText(first.enTitle, { timeout: HEAD_TIMEOUT })

    // Segundo par: EN→PT pelo switcher e redirect directo PT→EN.
    await page.goto(`/blog/${second.pt}`)
    await expect(page.locator('main h1')).toBeVisible({ timeout: HEAD_TIMEOUT })
    const enSwitcher = page.locator('header [data-testid="lang-switcher-en"]:visible').first()
    await expect(enSwitcher).toHaveAttribute('href', `/en/blog/${second.en}`)
    await enSwitcher.click()
    await expect(page).toHaveURL(new RegExp(`/en/blog/${second.en}$`))
    await expect(page.locator('main h1')).toHaveText(second.enTitle, { timeout: HEAD_TIMEOUT })

    await page.goto(`/en/blog/${second.pt}`)
    await expect(page).toHaveURL(new RegExp(`/en/blog/${second.en}$`), { timeout: HEAD_TIMEOUT })
    await expect(page.locator('main h1')).toHaveText(second.enTitle, { timeout: HEAD_TIMEOUT })

    expect(errors(), `erros de consola/página: ${JSON.stringify(errors())}`).toEqual([])
  })

  test('slug inexistente: "não encontrado" com noindex, sem redirect', async ({ page }) => {
    const missing = 'artigo-inexistente-pairs-xyz'

    await page.goto(`/en/blog/${missing}`)
    await expect(page).toHaveURL(new RegExp(`/en/blog/${missing}$`))
    await expect(page.locator('main h1')).toContainText('Article not found', {
      timeout: HEAD_TIMEOUT,
    })
    await expect
      .poll(() => page.locator('meta[name="robots"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toContain('noindex')

    await page.goto(`/blog/${missing}`)
    await expect(page).toHaveURL(new RegExp(`/blog/${missing}$`))
    await expect(page.locator('main h1')).toContainText('Artigo não encontrado', {
      timeout: HEAD_TIMEOUT,
    })
    await expect
      .poll(() => page.locator('meta[name="robots"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toContain('noindex')
  })

  test('índices: /blog e /en/blog listam 17 artigos cada', async ({ page }) => {
    await page.goto('/blog')
    await expect(page.locator('main h1')).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(page.locator('[data-testid="blog-card"]')).toHaveCount(17, {
      timeout: HEAD_TIMEOUT,
    })
    expect(new URL(page.url()).pathname).toBe('/blog')

    await page.goto('/en/blog')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main h1')).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(page.locator('[data-testid="blog-card"]')).toHaveCount(17, {
      timeout: HEAD_TIMEOUT,
    })
    expect(new URL(page.url()).pathname).toBe('/en/blog')
  })

  test('390px: artigo PT e EN sem overflow horizontal e switcher visível', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.setViewportSize({ width: 390, height: 844 })
    const pair = PAIRS[0]!

    await page.goto(`/blog/${pair.pt}`)
    await expect(page.locator('main h1')).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(
      page.locator('header [data-testid="lang-switcher-en"]:visible').first(),
    ).toBeVisible()
    await expectNoHorizontalOverflow(page, `/blog/${pair.pt} (390px)`)

    await page.goto(`/en/blog/${pair.en}`)
    await expect(page.locator('main h1')).toHaveText(pair.enTitle, { timeout: HEAD_TIMEOUT })
    await expect(
      page.locator('header [data-testid="lang-switcher-pt"]:visible').first(),
    ).toBeVisible()
    await expectNoHorizontalOverflow(page, `/en/blog/${pair.en} (390px)`)
  })
})
