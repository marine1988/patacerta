import { test, expect } from '../fixtures/test'

/**
 * PATA-UX-1 — persistência do shell (Navbar, Footer, ConsentBanner) durante o
 * carregamento de rotas lazy.
 *
 * Contexto medido antes do fix (`react-router-dom@7.18.5`):
 *  - **Navegação SPA** (`<Link>`): o `BrowserRouter` embrulha a mudança de
 *    location em `React.startTransition` (`chunk-6KYCQHYJ.mjs:7073`), pelo que
 *    o React mantém a árvore anterior no ecrã enquanto o chunk resolve — não
 *    há fallback nem desmontagem do layout. É por isso que a sonda de
 *    identidade do DOM (1.º teste) também passava ANTES do fix: fica como
 *    guarda de regressão (apanha quem remover a transition ou fizer a
 *    navegação síncrona), não como controlo RED.
 *  - **Carregamento DIRECTO** de uma rota lazy (`page.goto('/termos')`, F5,
 *    link partilhado): não há árvore anterior e o `<Suspense>` de `App.tsx`
 *    envolvia `<Routes>`, logo o fallback substituía TUDO — medido em `HEAD`:
 *    header=false footer=false main=false spinner=true (fora do `<main>`)
 *    durante ~1500 ms. É este o controlo RED.
 */

const BANNER = '[role="dialog"][aria-labelledby="consent-banner-title"]'

/** Marca um nó como vivo. Sobrevive apenas se o React não o remontar. */
async function probe(page: import('@playwright/test').Page, selector: string) {
  const el = page.locator(selector)
  await expect(el).toBeVisible()
  await el.evaluate((node) => node.setAttribute('data-probe', 'alive'))
}

test.describe('Persistência do layout entre rotas @prod-safe', () => {
  test('sonda de identidade: header, footer e banner sobrevivem a navegação SPA', async ({
    page,
  }) => {
    await page.goto('/')

    await probe(page, 'header')
    await probe(page, 'footer')
    await probe(page, BANNER)

    // `/termos` é uma página lazy. Com o layout persistente o `data-probe`
    // (atributo escrito por JS) tem de continuar no mesmo nó depois da
    // navegação; se o React remontasse o layout, o atributo desaparecia.
    await page.getByRole('link', { name: 'Termos de Utilização', exact: true }).click()
    await expect(page).toHaveURL(/\/termos$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await expect(page.locator('header')).toHaveAttribute('data-probe', 'alive')
    await expect(page.locator('footer')).toHaveAttribute('data-probe', 'alive')
    await expect(page.locator(BANNER)).toHaveAttribute('data-probe', 'alive')
  })

  test('carregamento direto de rota lazy mantém o shell montado e o spinner em <main>', async ({
    page,
  }) => {
    // Atrasa os chunks de `/assets/`: a app monta, mas o chunk de `/termos`
    // demora o suficiente para observar o estado de Suspense.
    await page.route(/\/assets\/.*\.js$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1200))
      await route.continue()
    })

    await page.goto('/termos')

    // ANTES do fix: a árvore inteira era o fallback — sem header, sem footer,
    // sem <main>. Spinner solto no topo, sem navegação possível.
    const spinner = page.locator('main [role="status"]')
    await expect(spinner).toBeVisible({ timeout: 4_000 })
    await expect(page.locator('header')).toBeVisible()
    await expect(page.locator('footer')).toBeVisible()
    await probe(page, 'footer')

    // Quando o chunk resolve, a página monta DENTRO do mesmo `<main>` e o
    // footer continua a ser o mesmo nó (sem remount).
    await expect(page.getByRole('heading', { name: /Termos e Condições/i, level: 1 })).toBeVisible()
    await expect(spinner).toHaveCount(0)
    await expect(page.locator('footer')).toHaveAttribute('data-probe', 'alive')
  })

  test('menu mobile fecha ao navegar', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/termos')

    await page.getByRole('button', { name: 'Abrir menu' }).click()
    await expect(page.getByRole('button', { name: 'Fechar menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )

    // Navega pelo logo do header (não pelo menu): o `onClick` dos links do
    // menu já o fechava, este link não. Sem fecho explícito em mudança de
    // rota o painel ficava aberto — antes era o unmount do layout que o
    // limpava, e esse unmount já não existe. Medido em HEAD: o botão
    // «Fechar menu» com `[expanded]` continuava presente na página nova.
    await page.locator('header a[href="/"]').click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await expect(page.locator('header button[aria-expanded="true"]')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Abrir menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })
})
