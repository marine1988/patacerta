/**
 * i18n PT/EN — descoberta: pesquisa, mapa, perfil de criador, detalhe de
 * serviço e avaliações (PATA-I18N-2) — @prod-safe (read-only).
 *
 * Contratos cobertos em `/en`:
 *  - `/en/search` (criadores e serviços): título, tabs, filtros, contagem e
 *    estados em inglês, sem português de UI;
 *  - filtros/paginação/mapa preservam os mesmos query params e o prefixo `/en`;
 *  - perfil de criador e detalhe de serviço em EN (H1, secções, avaliações,
 *    contacto, breadcrumbs) com canonical/hreflang/og:locale e JSON-LD EN;
 *  - 390px sem overflow e a11y básica.
 *
 * Só usa o fixture `page` (sem `caps`) para não gastar rate-limit da API em
 * produção. Quando o ambiente não tem criadores/serviços publicados, os
 * testes que dependem de dados fazem `test.skip` com motivo explícito.
 */

import { test, expect, type Page } from '../fixtures/test'
import { EXPECTED_PUBLIC_URL } from '../fixtures/env'

const HEAD_TIMEOUT = 20_000

function originFor(url: string): string {
  if (EXPECTED_PUBLIC_URL) return EXPECTED_PUBLIC_URL
  const u = new URL(url)
  // Stack local sem VITE_PUBLIC_URL: `seo.ts` usa o fallback de produção.
  if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return 'https://patacerta.pt'
  return u.origin
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function waitForMain(page: Page) {
  await expect(page.locator('main h1')).toBeVisible({ timeout: HEAD_TIMEOUT })
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true')
}

/** JSON-LD gerido por `usePageMeta` (exclui o JSON-LD global do site). */
async function pagePageJsonLd(page: Page): Promise<string> {
  return page
    .locator('script[type="application/ld+json"][data-managed="patacerta-page"]')
    .evaluateAll((els) => els.map((el) => el.textContent ?? '').join('\n'))
}

async function assertNoPortugueseUI(page: Page, forbidden: string[]) {
  const main = page.locator('main')
  for (const word of forbidden) {
    await expect(main, `texto PT inesperado em ${page.url()}: "${word}"`).not.toContainText(word)
  }
}

/** Devolve o primeiro href que casa com o prefixo, ou null se não houver dados. */
async function firstHref(page: Page, prefix: string): Promise<string | null> {
  const link = page.locator(`main a[href^="${prefix}"]`).first()
  try {
    await link.waitFor({ state: 'visible', timeout: 25_000 })
  } catch {
    return null
  }
  return link.getAttribute('href')
}

test.describe('i18n PT/EN — pesquisa e mapas @prod-safe', () => {
  test('/en/search: título, tabs, filtros e contagem em inglês', async ({ page }) => {
    await page.goto('/en/search')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page.locator('main h1')).toHaveText('Search')
    await expect(page.locator('main')).toContainText(
      'Find verified breeders and service providers in Portugal.',
    )

    const tabs = page.getByRole('navigation', { name: 'Search type' })
    await expect(tabs).toBeVisible()
    await expect(tabs.getByRole('button', { name: 'Breeders', exact: true })).toBeVisible()
    await expect(tabs.getByRole('button', { name: 'Services', exact: true })).toBeVisible()

    // Vista lista/mapa (tablist EN).
    const viewTabs = page.getByRole('tablist', { name: 'View' })
    await expect(viewTabs).toBeVisible()
    await expect(viewTabs.getByRole('tab', { name: 'List', exact: true })).toBeVisible()
    await expect(viewTabs.getByRole('tab', { name: 'Map', exact: true })).toBeVisible()

    // Filtros da barra de pesquisa.
    await expect(page.locator('input[placeholder="Breeder name…"]').first()).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'District' }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Search', exact: true }).first()).toBeVisible()

    // Contagem em EN (plural).
    await expect(page.locator('main')).toContainText(/breeders? found/, {
      timeout: HEAD_TIMEOUT,
    })

    await assertNoPortugueseUI(page, [
      'Criadores',
      'Pesquisar criadores',
      'Página de pesquisa',
      'criador encontrado',
      'criadores encontrados',
    ])

    // Breadcrumb EN.
    const crumb = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumb).toContainText('Home')
    await expect(crumb).toContainText('Breeders')
  })

  test('/en/search?tipo=servicos: filtros, ordenação e contagem em inglês', async ({ page }) => {
    await page.goto('/en/search?tipo=servicos')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page.locator('main h1')).toHaveText('Search')

    await expect(page.getByRole('combobox', { name: 'Category' }).first()).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Sort' }).first()).toBeVisible()
    const sort = page.getByRole('combobox', { name: 'Sort' }).first()
    const sortOptions = await sort.locator('option').allTextContents()
    expect(sortOptions).toEqual(
      expect.arrayContaining(['Most recent', 'Price: lowest first', 'Price: highest first']),
    )
    await expect(page.getByLabel('Minimum price (€)').first()).toBeVisible()
    await expect(page.getByLabel('Maximum price (€)').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Apply', exact: true }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Use my location' }).first()).toBeVisible()
    await expect(page.locator('main')).toContainText(/listings? found/, { timeout: HEAD_TIMEOUT })

    await assertNoPortugueseUI(page, [
      'Serviços',
      'Ordenar',
      'Mais recentes',
      'Preço mínimo',
      'Preço máximo',
      'Aplicar',
      'anúncio encontrado',
      'anúncios encontrados',
    ])
  })

  test('filtros e vista de mapa em EN mantêm query params e prefixo /en', async ({ page }) => {
    await page.goto('/en/search?tipo=servicos')
    await waitForMain(page)

    const district = page.getByRole('combobox', { name: 'District' }).first()
    const options = await district
      .locator('option')
      .evaluateAll((els) =>
        els.map((el) => (el as HTMLOptionElement).value).filter((v) => v !== ''),
      )
    test.skip(options.length === 0, 'sem distritos disponíveis para filtrar')

    await district.selectOption(options[0])
    await page.getByRole('button', { name: 'Apply', exact: true }).first().click()
    await expect(page).toHaveURL(/\/en\/search\?.*districtId=/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')

    // Mapa (vista) — mesmo query param `vista=mapa`, UI EN.
    await page.getByRole('tab', { name: 'Map', exact: true }).click()
    await expect(page).toHaveURL(/vista=mapa/)
    await expect(page).toHaveURL(/districtId=/)
    await expect(page.locator('main h1')).toHaveText('Search')
    await expect(page.getByRole('combobox', { name: 'Category' }).first()).toBeVisible()
    await expect(page.getByLabel('Minimum price (€)').first()).toBeVisible()
    await expect(page.locator('main')).toContainText(/on the map|listing|breeder/i, {
      timeout: HEAD_TIMEOUT,
    })
    await assertNoPortugueseUI(page, ['Categoria', 'Distrito', 'Preço mínimo', 'Limpar'])

    // Voltar a lista limpa `vista` mas preserva filtros.
    await page.getByRole('tab', { name: 'List', exact: true }).click()
    await expect(page).not.toHaveURL(/vista=mapa/)
    await expect(page).toHaveURL(/districtId=/)
  })

  test('mapa de criadores em EN: labels e contagem', async ({ page }) => {
    await page.goto('/en/search?vista=mapa')
    await waitForMain(page)

    await expect(page.locator('main')).toContainText(/breeders? on the map/, {
      timeout: HEAD_TIMEOUT,
    })
    await expect(page.getByPlaceholder('e.g. breeder name')).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'District' }).first()).toBeVisible()
    await assertNoPortugueseUI(page, ['Distrito', 'criador no mapa', 'criadores no mapa'])
  })
})

test.describe('i18n PT/EN — perfil de criador @prod-safe', () => {
  test('perfil EN: H1, secções, avaliações, contacto e breadcrumbs', async ({ page }) => {
    await page.goto('/en/search')
    await waitForMain(page)
    const href = await firstHref(page, '/en/breeder/')
    test.skip(!href, 'sem criadores publicados no ambiente')

    await page.goto(href!)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    // H1 é o nome do criador (dado da BD, não traduzido) e existe um único.
    await expect(page.locator('main h1')).toHaveCount(1)
    await expect(page.locator('main h1')).not.toBeEmpty()

    await expect(page.locator('main')).toContainText('Reviews')
    await expect(page.locator('main')).toContainText('Contact')
    await expect(page.locator('main')).toContainText('Send message')
    await expect(page.locator('main')).toContainText('Location')

    // Breadcrumb EN com "Home" e "Breeders".
    const crumb = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumb).toContainText('Home')
    await expect(crumb).toContainText('Breeders')

    await assertNoPortugueseUI(page, [
      'Avaliações',
      'Contactar',
      'Enviar mensagem',
      'Localização',
      'Criador não encontrado',
      'Verificado',
      'Escrever avaliação',
      'Denunciar',
    ])

    // head: canonical EN, hreflang PT⇄EN, og:locale EN.
    const origin = originFor(page.url())
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
    expect(canonical).toMatch(new RegExp(`^${escapeRe(origin)}/en/breeder/`))

    await expect
      .poll(async () => page.locator('meta[property="og:locale"]').getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe('en_GB')

    const alternates = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((els) =>
        Object.fromEntries(els.map((el) => [el.getAttribute('hreflang'), el.getAttribute('href')])),
      )
    expect(alternates.en).toMatch(/\/en\/breeder\//)
    expect(alternates['pt-PT']).toMatch(/\/criador\//)
    expect(alternates['x-default']).toMatch(/\/criador\//)

    // JSON-LD da página (LocalBusiness + BreadcrumbList): inLanguage EN e
    // URL /en/breeder. O JSON-LD do site (Organization/WebSite) fica fora
    // do âmbito — é global e mantém-se em pt-PT.
    const jsonLd = await pagePageJsonLd(page)
    expect(jsonLd).toContain('"inLanguage":"en"')
    expect(jsonLd).toContain('/en/breeder/')
    expect(jsonLd).not.toContain('"inLanguage":"pt-PT"')
  })

  test('perfil EN: 390px sem overflow e a11y básica', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/en/search')
    await waitForMain(page)
    const href = await firstHref(page, '/en/breeder/')
    test.skip(!href, 'sem criadores publicados no ambiente')

    await page.goto(href!)
    await waitForMain(page)

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)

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

test.describe('i18n PT/EN — detalhe de serviço @prod-safe', () => {
  test('serviço EN: H1, descrição, contacto, breadcrumbs, meta e JSON-LD', async ({ page }) => {
    await page.goto('/en/search?tipo=servicos')
    await waitForMain(page)
    const href = await firstHref(page, '/en/services/')
    test.skip(!href, 'sem serviços publicados no ambiente')

    await page.goto(href!)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page.locator('main h1')).toHaveCount(1)
    await expect(page.locator('main')).toContainText('Description')
    await expect(page.locator('main')).toContainText('Reviews')
    await expect(page.locator('main')).toContainText('Contact')
    await expect(page.locator('main')).toContainText('Send message')

    const crumb = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumb).toContainText('Home')
    await expect(crumb).toContainText('Services')

    await assertNoPortugueseUI(page, [
      'Descrição',
      'Avaliações',
      'Contactar',
      'Enviar mensagem',
      'Anunciante',
      'Anúncio não encontrado',
      'Denunciar anúncio',
      'Partilhar',
      'Localização',
    ])

    const origin = originFor(page.url())
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
    expect(canonical).toMatch(new RegExp(`^${escapeRe(origin)}/en/services/`))

    await expect
      .poll(async () => page.locator('meta[property="og:locale"]').getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe('en_GB')

    const alternates = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((els) =>
        Object.fromEntries(els.map((el) => [el.getAttribute('hreflang'), el.getAttribute('href')])),
      )
    expect(alternates.en).toMatch(/\/en\/services\//)
    expect(alternates['pt-PT']).toMatch(/\/servicos\//)
    expect(alternates['x-default']).toMatch(/\/servicos\//)

    const jsonLd = await pagePageJsonLd(page)
    expect(jsonLd).toContain('"inLanguage":"en"')
    expect(jsonLd).toContain('/en/services/')
    expect(jsonLd).not.toContain('"inLanguage":"pt-PT"')
  })

  test('serviço EN inexistente: 404 no idioma do URL', async ({ page }) => {
    await page.goto('/en/services/nao-existe-i18n-xyz')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main h1')).toContainText('Listing not found', {
      timeout: HEAD_TIMEOUT,
    })
    await expect(page.locator('main')).not.toContainText('Anúncio não encontrado')
    await expect(page.locator('main a[href="/en/search?tipo=servicos"]').first()).toContainText(
      'View other services',
    )
  })
})
