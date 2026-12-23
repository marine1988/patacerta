/**
 * i18n PT/EN — fundação (PATA-I18N-1) — @prod-safe (read-only).
 *
 * Cobre os contratos públicos da versão inglesa:
 *  - `/en` tem `html[lang=en]`, title/h1/CTAs/footer em inglês;
 *  - todos os links internos da home EN ficam em `/en/...` (nenhum perde o
 *    prefixo do locale);
 *  - o switcher PT ⇄ EN navega para a rota equivalente preservando query;
 *  - 404 resolve-se no idioma do URL (`/…` PT vs `/en/…` EN);
 *  - canonical/hreflang/og:locale por idioma no `<head>`;
 *  - 390px sem overflow horizontal e a11y básica em `/en`.
 *
 * Só usa o fixture `page` (sem `caps`) para não gastar rate-limit da API
 * em produção — são ~8 navegações.
 */

import { test, expect } from '../fixtures/test'
import { EXPECTED_PUBLIC_URL } from '../fixtures/env'

const HEAD_TIMEOUT = 20_000

function originMatcher(): (url: string) => string {
  return (url: string) => {
    if (EXPECTED_PUBLIC_URL) return EXPECTED_PUBLIC_URL
    const u = new URL(url)
    // Stack local (e2e.yml) sem VITE_PUBLIC_URL: o `seo.ts` usa o fallback
    // de produção `https://patacerta.pt` — o canonical não aponta ao dev server.
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return 'https://patacerta.pt'
    return u.origin
  }
}

test.describe('i18n PT/EN — home + shell @prod-safe', () => {
  test('home EN: lang, título, h1, CTAs e footer em inglês', async ({ page }) => {
    await page.goto('/en')

    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page).toHaveTitle('Verified Dog Breeders and Services in Portugal — PataCerta', {
      timeout: HEAD_TIMEOUT,
    })

    const h1 = page.locator('main h1')
    await expect(h1).toHaveCount(1)
    await expect(h1).toContainText('The trusted portal for happy dogs in Portugal')

    // CTAs principais (hero) em EN com hrefs localizados.
    await expect(page.locator('main a[href="/en/search"]').first()).toContainText('Browse breeders')
    await expect(page.locator('main a[href="/en/search?tipo=servicos"]').first()).toContainText(
      'Explore services',
    )
    await expect(page.locator('main a[href="/en/request-service"]').first()).toContainText(
      'Request a service',
    )

    // Footer: colunas, links legais e copyright em inglês.
    const footer = page.locator('footer')
    await expect(footer).toContainText('Platform')
    await expect(footer).toContainText('All rights reserved')
    await expect(footer.locator('a[href="/en/privacy"]')).toContainText('Privacy Policy')
    await expect(footer.locator('a[href="/en/terms"]')).toContainText('Terms of Use')
    await expect(footer.locator('a[href="/en/feedback"]')).toContainText('Give feedback')

    // Nenhum texto-chave do shell PT fica exposto na versão EN.
    await expect(page.locator('header')).not.toContainText('Pesquisar')
    await expect(page.locator('header')).not.toContainText('Entrar')
  })

  test('todos os links internos da home EN mantêm o prefixo /en', async ({ page }) => {
    await page.goto('/en')
    await expect(page.locator('main h1')).toContainText('happy dogs')

    const internal = await page.locator('a[href^="/"]').evaluateAll((els) =>
      els
        .filter((el) => el.getAttribute('data-testid') !== 'lang-switcher-pt')
        .map((el) => ({
          href: el.getAttribute('href') ?? '',
          text: (el.textContent ?? '').trim().slice(0, 40),
        })),
    )
    expect(internal.length).toBeGreaterThan(10)

    const offenders = internal.filter(({ href }) => !href.startsWith('/en'))
    expect(offenders, `links sem prefixo /en: ${JSON.stringify(offenders, null, 2)}`).toEqual([])
  })

  test('switcher PT ⇄ EN preserva query string e persiste a preferência', async ({ page }) => {
    await page.goto('/pesquisar?tipo=servicos')
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')

    await page.locator('header [data-testid="lang-switcher-en"]:visible').click()
    await expect(page).toHaveURL(/\/en\/search\?tipo=servicos$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    expect(await page.evaluate(() => localStorage.getItem('patacerta:locale'))).toBe('en')

    await page.locator('header [data-testid="lang-switcher-pt"]:visible').click()
    await expect(page).toHaveURL(/\/pesquisar\?tipo=servicos$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    expect(await page.evaluate(() => localStorage.getItem('patacerta:locale'))).toBe('pt')
  })

  test('404 aparece no idioma certo em PT e EN', async ({ page }) => {
    await page.goto('/rota-inexistente-i18n-xyz')
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await expect(page.locator('main h1')).toHaveText('Página não encontrada', {
      timeout: HEAD_TIMEOUT,
    })
    await expect(page).toHaveTitle('Página não encontrada — PataCerta', { timeout: HEAD_TIMEOUT })
    await expect(page.locator('main a[href="/"]')).toContainText('Voltar ao início')

    await page.goto('/en/rota-inexistente-i18n-xyz')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main h1')).toHaveText('Page not found', { timeout: HEAD_TIMEOUT })
    await expect(page).toHaveTitle('Page not found — PataCerta', { timeout: HEAD_TIMEOUT })
    await expect(page.locator('main a[href="/en"]')).toContainText('Back to home')
  })

  test('head: canonical, hreflang e og:locale em EN e PT', async ({ page }) => {
    await page.goto('/en')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect
      .poll(async () => page.locator('meta[property="og:locale"]').getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe('en_GB')

    const expectedOrigin = originMatcher()(page.url())
    const canonicalEn = await page.locator('link[rel="canonical"]').getAttribute('href')
    expect(canonicalEn).toMatch(
      new RegExp(`^${expectedOrigin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/en$`),
    )

    const alternatesEn = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((els) =>
        Object.fromEntries(els.map((el) => [el.getAttribute('hreflang'), el.getAttribute('href')])),
      )
    expect(Object.keys(alternatesEn).sort()).toEqual(['en', 'pt-PT', 'x-default'])
    expect(alternatesEn.en).toBe(`${expectedOrigin}/en`)
    expect(alternatesEn['pt-PT']).toBe(`${expectedOrigin}/`)
    expect(alternatesEn['x-default']).toBe(`${expectedOrigin}/`)

    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await expect
      .poll(async () => page.locator('meta[property="og:locale"]').getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe('pt_PT')
    await expect
      .poll(async () => page.locator('link[rel="canonical"]').getAttribute('href'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe(`${expectedOrigin}/`)
    const alternatesPt = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((els) =>
        Object.fromEntries(els.map((el) => [el.getAttribute('hreflang'), el.getAttribute('href')])),
      )
    expect(Object.keys(alternatesPt).sort()).toEqual(['en', 'pt-PT', 'x-default'])
    expect(alternatesPt.en).toBe(`${expectedOrigin}/en`)
    expect(alternatesPt['pt-PT']).toBe(`${expectedOrigin}/`)
  })

  test('390px sem overflow horizontal e a11y básica em /en', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/en')
    await expect(page.locator('main h1')).toContainText('happy dogs')

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(
      overflow.scrollWidth,
      `overflow horizontal em /en: ${JSON.stringify(overflow)}`,
    ).toBeLessThanOrEqual(overflow.clientWidth + 1)

    await expect(page.locator('header [data-testid="lang-switcher-en"]:visible')).toBeVisible()
    await expect(page.locator('main')).toHaveCount(1)
    await expect(page.locator('h1')).toHaveCount(1)

    const a11y = await page.evaluate(() => {
      const missingAlt = [...document.querySelectorAll('img')]
        .filter((img) => !img.hasAttribute('alt'))
        .map((img) => img.outerHTML.slice(0, 120))
      const unnamed = [...document.querySelectorAll('a[href], button:not([disabled])')]
        .filter((el) => !el.closest('[aria-hidden="true"]'))
        .filter((el) => {
          const text = (el.textContent ?? '').trim()
          const label = el.getAttribute('aria-label')?.trim()
          const title = el.getAttribute('title')?.trim()
          const imgAlt = el.querySelector('img')?.getAttribute('alt')?.trim()
          return !text && !label && !title && !imgAlt
        })
        .map((el) => el.outerHTML.slice(0, 120))
      return { missingAlt, unnamed }
    })
    expect(a11y.missingAlt).toEqual([])
    expect(a11y.unnamed).toEqual([])
  })
})
