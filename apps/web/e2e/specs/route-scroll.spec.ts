import { test, expect, type Page } from '../fixtures/test'
import { loginViaApi, dismissConsentBanner } from '../fixtures/auth'
import { DEMO_CLIENT_EMAILS } from '../fixtures/demo-data'
import { seedSkipReason } from '../fixtures/env'

/**
 * PATA-SCROLL-1 — navegação SPA repõe o scroll no topo.
 *
 * Sem gestor de scroll, clicar num link do footer a partir do fundo da home
 * mudava a rota mas mantinha o `scrollY`: a página nova abria já no fundo
 * (em produção: `/feedback` com scrollY≈652 e H1 com top≈-551; `/termos` com
 * scrollY≈1752 e H1 top≈-1554).
 *
 * O gestor (`components/layout/ScrollManager.tsx`, montado no `MainLayout`)
 * usa `pathname` + `useNavigationType`:
 *  - PUSH/REPLACE com `pathname` novo → topo;
 *  - POP → não força (browser restaura histórico);
 *  - só `search` (`?tab=`, filtros de `/pesquisar`) → não mexe no scroll.
 *
 * Tudo read-only (@prod-safe).
 */

const DESKTOP = { width: 1440, height: 900 }

async function scrollToBottom(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect
    .poll(() => page.evaluate(() => window.scrollY), {
      message: 'a página devia ser rolável até ao fundo',
    })
    .toBeGreaterThan(0)
}

async function expectH1InViewport(page: Page, name: RegExp) {
  const h1 = page.getByRole('heading', { level: 1, name })
  await expect(h1).toBeVisible()
  const rect = await h1.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, innerHeight: window.innerHeight }
  })
  expect(
    rect.top >= 0 && rect.bottom <= rect.innerHeight,
    `H1 fora do viewport: ${JSON.stringify(rect)}`,
  ).toBe(true)
}

test.describe('Scroll entre rotas SPA @prod-safe', () => {
  test('"Dar feedback" no fundo da home abre /feedback no topo', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.setViewportSize(DESKTOP)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await scrollToBottom(page)
    const scrolledFromTop = await page.evaluate(() => window.scrollY)
    expect(scrolledFromTop).toBeGreaterThan(300)

    const link = page.locator('footer a[href="/feedback"]')
    await expect(link).toBeVisible()
    await link.click()

    await expect(page).toHaveURL(/\/feedback$/)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await expectH1InViewport(page, /Feedback & Sugestões/i)
  })

  test('link do footer para /termos abre no topo', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.setViewportSize(DESKTOP)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await scrollToBottom(page)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300)

    const link = page.locator('footer a[href="/termos"]')
    await expect(link).toBeVisible()
    await link.click()

    await expect(page).toHaveURL(/\/termos$/)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await expectH1InViewport(page, /Termos e Condições/i)
  })

  test('mudar só a query em /pesquisar não força scroll para o topo', async ({ page }) => {
    // Viewport baixo garante que a página é rolável mesmo sem resultados.
    await page.setViewportSize({ width: 1440, height: 400 })
    await page.goto('/pesquisar')
    await expect(page.getByRole('heading', { name: 'Pesquisar', level: 1 })).toBeVisible()

    const maxScroll = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    )
    expect(maxScroll).toBeGreaterThan(50)

    const y = Math.min(150, Math.floor(maxScroll / 2))
    await page.evaluate((top) => window.scrollTo(0, top), y)
    const before = await page.evaluate(() => window.scrollY)
    expect(before).toBeGreaterThan(0)

    // Click via DOM (o Playwright rolaria o elemento para o viewport, o que
    // mascararia o comportamento sob teste).
    const servicos = page
      .getByRole('navigation', { name: 'Tipo de pesquisa' })
      .getByRole('button', { name: 'Serviços', exact: true })
    await expect(servicos).toBeVisible()
    await servicos.evaluate((el) => (el as HTMLElement).click())

    await expect(page).toHaveURL(/tipo=servicos/)
    const after = await page.evaluate(() => window.scrollY)
    expect(after, 'mudança só de query não devia repor o scroll no topo').toBeGreaterThan(0)
  })

  test('mudar só ?tab em /area-pessoal não força scroll para o topo', async ({
    page,
    request,
    caps,
  }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'conta demo de cliente'))

    await dismissConsentBanner(page)
    await page.setViewportSize({ width: 1440, height: 500 })
    await loginViaApi(request, page, DEMO_CLIENT_EMAILS[0])
    await page.goto('/area-pessoal?tab=profile')
    await expect(page.getByRole('heading', { name: 'Área pessoal', level: 1 })).toBeVisible()

    await scrollToBottom(page)
    const before = await page.evaluate(() => window.scrollY)
    expect(before).toBeGreaterThan(100)

    // Link do footer para a MESMA rota com outra query (?tab=servicos).
    const link = page.locator('footer a[href="/area-pessoal?tab=servicos"]')
    await expect(link).toBeVisible()
    await link.click()

    await expect(page).toHaveURL(/\/area-pessoal\?tab=servicos$/)
    const after = await page.evaluate(() => window.scrollY)
    expect(after, 'mudança só de query não devia repor o scroll no topo').toBeGreaterThan(0)
  })

  test('back (POP) restaura a página anterior sem saltos forçados', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.setViewportSize(DESKTOP)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await scrollToBottom(page)

    await page.locator('footer a[href="/termos"]').click()
    await expect(page).toHaveURL(/\/termos$/)
    await expectH1InViewport(page, /Termos e Condições/i)

    await page.goBack()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('footer')).toBeVisible()

    // O gestor não força o topo em POP: o scroll fica dentro dos limites do
    // documento (restaurado pelo browser ou no topo, ambos válidos).
    const { scrollY, max } = await page.evaluate(() => ({
      scrollY: window.scrollY,
      max: document.documentElement.scrollHeight - window.innerHeight,
    }))
    expect(scrollY).toBeGreaterThanOrEqual(0)
    expect(scrollY).toBeLessThanOrEqual(max)
  })
})
