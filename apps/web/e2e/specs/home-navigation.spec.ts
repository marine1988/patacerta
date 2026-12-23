import { test, expect, type Page } from '../fixtures/test'
import { dismissConsentBanner } from '../fixtures/auth'
import { API_BASE_URL } from '../fixtures/demo-data'

/**
 * Tab de TIPO da página de pesquisa (`/pesquisar`).
 *
 * ⚠️ Não usar `page.getByRole('button', { name: 'Serviços', exact: true })`
 * sem âmbito: a homepage tem dois toggles com esse nome acessível
 * (`home-search` e `sticky-search`), e logo a seguir a `click()` num link da
 * homepage o DOM ainda pode conter os da página anterior → *strict mode
 * violation* instantânea (não é retried, ao contrário de um `toBeVisible`).
 * O `<nav aria-label="Tipo de pesquisa">` só existe em `/pesquisar`
 * (`pages/pesquisar/PesquisarPage.tsx`), pelo que ancora o assert na página
 * certa e mantém a mordida: sem `aria-current="page"` o teste falha.
 */
function tipoTab(page: Page, label: 'Criadores' | 'Serviços') {
  return page
    .getByRole('navigation', { name: 'Tipo de pesquisa' })
    .getByRole('button', { name: label, exact: true })
}

/**
 * Smoke / navegação core do site.
 */
test.describe('Homepage e navegação @prod-safe', () => {
  test('homepage carrega com hero, header e footer', async ({ page }) => {
    await page.goto('/')

    // Logo + wordmark
    await expect(page.getByRole('link', { name: /Pata.*Certa/i }).first()).toBeVisible()

    // Hero — texto característico
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/portal dos/i)

    // CTAs principais
    await expect(page.getByRole('link', { name: /Pesquisar criadores/i })).toBeVisible()
    await expect(page.getByRole('link', { name: /Ver serviços/i })).toBeVisible()

    // Manifesto e stats devem estar visíveis
    await expect(page.getByText('Manifesto', { exact: false })).toBeVisible()
  })

  test('navbar permite ir para /pesquisar e /simulador-raca', async ({ page }) => {
    await page.goto('/')

    await page.getByRole('link', { name: 'Pesquisar', exact: true }).first().click()
    await expect(page).toHaveURL(/\/pesquisar/)
    await expect(page.getByRole('heading', { name: 'Pesquisar', level: 1 })).toBeVisible()

    await page.locator('a[href="/simulador-raca"]').first().click()
    await expect(page).toHaveURL(/\/simulador-raca/)
  })

  test('CTAs do hero levam à pesquisa correta', async ({ page }) => {
    await page.goto('/')

    await page.getByRole('link', { name: /Pesquisar criadores/i }).click()
    await expect(page).toHaveURL(/\/pesquisar(\?|$)/)
    // Default = criadores → tab Criadores deve estar selecionada.
    // `tipoTab` ancora no `<nav aria-label="Tipo de pesquisa">`: sem âmbito,
    // `getByRole('button', { name: 'Criadores' })` também casa com os toggles
    // da homepage (`home-search`/`sticky-search`), que estão `aria-current`
    // null → falha intermitente conforme o timing da navegação.
    await expect(tipoTab(page, 'Criadores')).toHaveAttribute('aria-current', 'page')

    await page.goBack()
    await page.getByRole('link', { name: /Ver serviços/i }).click()
    await expect(page).toHaveURL(/\/pesquisar\?tipo=servicos/)
    await expect(tipoTab(page, 'Serviços')).toHaveAttribute('aria-current', 'page')
  })

  test('título do simulador é apelativo e orientado ao benefício', async ({ page }) => {
    await page.goto('/')
    const title = page.locator('[data-testid="home-simulator-cta"] h2')
    await expect(title).toContainText(/mais compatível consigo/i)
    await expect(title).not.toContainText(/Não sabe que raça/i)
  })

  test('slider do simulador mostra raças com percentagem de compatibilidade', async ({ page }) => {
    await page.goto('/')
    const slider = page.locator('[data-testid="breed-slider"]')
    await expect(slider).toBeVisible()
    // O card de exemplo mostra uma raça e uma percentagem
    await expect(slider).toContainText(/% de compatibilidade/)
    // Navegação por dots existe
    const dots = slider.locator('button[role="tab"]')
    await expect(dots).toHaveCount(5)
  })

  test('slider auto-play avança automaticamente após 5 segundos', async ({ page }) => {
    await page.goto('/')
    const slider = page.locator('[data-testid="breed-slider"]')
    // Lê o nome da raça activa inicial
    const initialBreed = await slider.locator('p.font-serif').first().textContent()
    // Espera 6s (auto-play é 5s) — a raça deve ter mudado
    await page.waitForTimeout(6000)
    const newBreed = await slider.locator('p.font-serif').first().textContent()
    expect(newBreed).not.toBe(initialBreed)
  })

  test('slider auto-play pausa quando utilizador interage manualmente', async ({ page }) => {
    await page.goto('/')
    const slider = page.locator('[data-testid="breed-slider"]')
    // Clica na 3ª dot para interagir manualmente
    const dots = slider.locator('button[role="tab"]')
    await dots.nth(2).click()
    // Lê a raça após o clique
    const breedAfterClick = await slider.locator('p.font-serif').first().textContent()
    // Espera 6s — o auto-play deve estar pausado, a raça não deve mudar
    await page.waitForTimeout(6000)
    const breedAfterWait = await slider.locator('p.font-serif').first().textContent()
    expect(breedAfterWait).toBe(breedAfterClick)
  })

  test('slider auto-play retoma após 10 segundos sem interacção', async ({ page }) => {
    await page.goto('/')
    const slider = page.locator('[data-testid="breed-slider"]')
    // Interage manualmente para pausar
    const dots = slider.locator('button[role="tab"]')
    await dots.nth(1).click()
    const breedAfterClick = await slider.locator('p.font-serif').first().textContent()
    // Espera 11s (resume delay é 10s) — o auto-play deve ter retomado
    await page.waitForTimeout(11000)
    const breedAfterResume = await slider.locator('p.font-serif').first().textContent()
    expect(breedAfterResume).not.toBe(breedAfterClick)
  })

  test('navbar mostra Entrar / Juntar-me quando não autenticado', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Entrar', exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Juntar-me', exact: true })).toBeVisible()
  })

  test('URL inválido devolve a página 404', async ({ page }) => {
    const res = await page.goto('/uma-rota-que-nao-existe-12345')
    // A SPA devolve sempre 200 — assertamos no conteúdo.
    expect(res?.status()).toBeLessThan(500)
    await expect(page.getByText('404', { exact: false })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Página não encontrada/i })).toBeVisible()
    await page.getByRole('link', { name: /Voltar ao início/i }).click()
    await expect(page).toHaveURL(/\/$/)
  })

  test('páginas legais (Termos e Política de Privacidade) carregam', async ({ page }) => {
    await page.goto('/termos')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await page.goto('/politica-privacidade')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('botão "Ver todos os criadores" leva à pesquisa de criadores', async ({ page }) => {
    await page.goto('/')
    const btn = page.getByRole('link', { name: 'Ver todos os criadores' })
    await expect(btn).toBeVisible()
    await btn.click()
    await expect(page).toHaveURL(/\/pesquisar(\?|$)/)
    // Ancorar na tab de TIPO da própria página de pesquisa: a homepage tem
    // toggles "Criadores"/"Serviços" com o mesmo nome acessível
    // (`home-search` + `sticky-search`), e no instante logo a seguir à
    // navegação o DOM ainda pode ter os da homepage → strict mode violation.
    await expect(tipoTab(page, 'Criadores')).toHaveAttribute('aria-current', 'page')
  })

  test('botão "Ver todos os serviços" leva à pesquisa de serviços', async ({ page }) => {
    await page.goto('/')
    // Escopo à secção "Serviços em foco" (home-featured-services): a homepage
    // tem um segundo link com o mesmo texto na secção editorial "Serviços
    // para patudos" — ambos legítimos, mas o teste é sobre o botão do card.
    const section = page.locator('[data-testid="home-featured-services"]')
    const btn = section.getByRole('link', { name: 'Ver todos os serviços' })
    await expect(btn).toBeVisible()
    await btn.click()
    await expect(page).toHaveURL(/\/pesquisar\?tipo=servicos/)
    await expect(tipoTab(page, 'Serviços')).toHaveAttribute('aria-current', 'page')
  })

  test('dark mode alterna e mantém a classe no <html>', async ({ page }) => {
    await page.goto('/')
    // Limpa qualquer preferência anterior
    await page.evaluate(() => localStorage.removeItem('patacerta:theme'))
    await page.reload()

    // Inicialmente sem classe dark (light mode)
    const hasDarkBefore = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    )
    expect(hasDarkBefore).toBe(false)

    // Clica no toggle de tema (botão no header)
    const toggle = page.locator('button[aria-label*="modo" i]').first()
    await toggle.click()

    // A classe dark deve estar presente
    await expect
      .poll(async () => page.evaluate(() => document.documentElement.classList.contains('dark')))
      .toBe(true)

    // Slider e pesquisa devem estar visíveis em dark mode
    await expect(page.locator('[data-testid="breed-slider"]')).toBeVisible()
    await expect(page.locator('[data-testid="home-search"]')).toBeVisible()

    // Recarregar mantém a preferência
    await page.reload()
    const hasDarkAfterReload = await page.evaluate(() =>
      document.documentElement.classList.contains('dark'),
    )
    expect(hasDarkAfterReload).toBe(true)
  })

  test('redirects legacy preservam query string', async ({ page }) => {
    await page.goto('/diretorio')
    await expect(page).toHaveURL(/\/pesquisar(\?|$)/)

    await page.goto('/servicos')
    await expect(page).toHaveURL(/\/pesquisar\?.*tipo=servicos/)

    await page.goto('/mapa')
    await expect(page).toHaveURL(/\/pesquisar\?.*vista=mapa/)

    await page.goto('/explorar?q=labrador')
    await expect(page).toHaveURL(/\/pesquisar\?.*q=labrador/)
  })

  test('hero tem CTA "Pedir um serviço" com microcopy de confiança e navega para /pedir-servico', async ({
    page,
  }) => {
    await dismissConsentBanner(page)
    await page.goto('/')

    const hero = page.locator('section').first()
    await expect(hero).toBeVisible()

    const cta = hero.getByRole('link', { name: 'Pedir um serviço', exact: true })
    await expect(cta).toBeVisible()
    await expect(cta).toHaveAttribute('href', '/pedir-servico')
    await expect(
      hero.getByText('Criadores verificados DGAV/LOP · Avaliações reais · Contacto directo', {
        exact: true,
      }),
    ).toBeVisible()

    await cta.click()
    await expect(page).toHaveURL(/\/pedir-servico$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Diga-nos o que precisa/i)
  })

  test('secção de avaliações reais aparece só quando a API devolve avaliações', async ({
    page,
    request,
    caps,
  }) => {
    test.skip(
      caps.authBlocked,
      'API fechada por HTTP basic auth e sem E2E_HTTP_USER/E2E_HTTP_PASS — não é possível confirmar o contrato.',
    )

    const res = await request.get(`${API_BASE_URL}/home/reviews`)
    expect(res.status(), 'GET /api/home/reviews tem de ser 200 público').toBe(200)
    const payload = (await res.json()) as {
      summary: { avgRating: number | null; count: number }
      items: Array<{
        id: number
        rating: number
        text: string
        authorFirstName: string
        targetType: 'breeder' | 'service'
        targetName: string
        targetSlug: string
        createdAt: string
      }>
    }
    expect(Array.isArray(payload.items)).toBe(true)
    expect(payload.items.length).toBeLessThanOrEqual(6)

    await dismissConsentBanner(page)
    await page.goto('/')
    const section = page.locator('[data-testid="home-reviews"]')

    if (payload.items.length === 0) {
      // Contrato do estado vazio (produção hoje): a secção não renderiza e a
      // homepage continua inteira.
      await expect(section).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      return
    }

    // Contrato do estado preenchido (stage): eyebrow + h2 + nota média +
    // um card por item real, cada um com autor, texto e link para o alvo.
    await expect(section).toBeVisible()
    await expect(section.locator('p.eyebrow')).toContainText(/Avaliações reais/i)
    await expect(section.getByRole('heading', { level: 2 })).toHaveText(
      'Avaliações de quem já usou o PataCerta',
    )
    await expect(section.locator('article')).toHaveCount(payload.items.length)

    const avgLabel = `${(payload.summary.avgRating ?? 0).toFixed(1).replace('.', ',')} de 5`
    const summary = section.locator('[data-testid="home-reviews-summary"]')
    await expect(summary).toContainText(avgLabel)
    await expect(summary).toContainText(
      payload.summary.count === 1 ? '1 avaliação' : `${payload.summary.count} avaliações`,
    )

    const first = payload.items[0]!
    const firstCard = section.locator('article').first()
    await expect(firstCard).toContainText(first.text)
    await expect(firstCard).toContainText(first.authorFirstName)
    await expect(firstCard).toContainText(first.targetName)
    await expect(
      firstCard.getByRole('img', { name: `${first.rating} de 5 estrelas` }),
    ).toBeVisible()

    const hrefs = await section
      .locator('article a')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''))
    expect(hrefs).toHaveLength(payload.items.length)
    for (const href of hrefs) {
      expect(href).toMatch(/^\/(criador|servicos)\//)
    }

    // O link do primeiro card navega para o perfil público do alvo.
    const expectedHref =
      first.targetType === 'breeder'
        ? `/criador/${first.targetSlug}`
        : `/servicos/${first.targetSlug}`
    await firstCard.locator(`a[href="${expectedHref}"]`).click()
    await expect(page).toHaveURL((url) => url.pathname === expectedHref)
  })
})
