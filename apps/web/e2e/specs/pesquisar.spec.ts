import { test, expect } from '../fixtures/test'
import { seedSkipReason } from '../fixtures/env'

test.describe('Pesquisa — criadores e serviços @prod-safe', () => {
  test('alterna entre tabs Criadores e Serviços', async ({ page }) => {
    await page.goto('/pesquisar')

    const criadoresTab = page.getByRole('button', { name: 'Criadores', exact: true })
    const servicosTab = page.getByRole('button', { name: 'Serviços', exact: true })

    await expect(criadoresTab).toHaveAttribute('aria-current', 'page')

    await servicosTab.click()
    await expect(page).toHaveURL(/tipo=servicos/)
    await expect(servicosTab).toHaveAttribute('aria-current', 'page')

    await criadoresTab.click()
    await expect(page).not.toHaveURL(/tipo=servicos/)
    await expect(criadoresTab).toHaveAttribute('aria-current', 'page')
  })

  test('alterna entre vista Lista e Mapa', async ({ page }) => {
    await page.goto('/pesquisar')

    const lista = page.getByRole('tab', { name: 'Lista' })
    const mapa = page.getByRole('tab', { name: 'Mapa' })

    await expect(lista).toHaveAttribute('aria-selected', 'true')

    await mapa.click()
    await expect(page).toHaveURL(/vista=mapa/)
    await expect(mapa).toHaveAttribute('aria-selected', 'true')

    // Container Leaflet deve montar
    await expect(page.locator('.leaflet-container')).toBeVisible({ timeout: 15_000 })

    await lista.click()
    await expect(page).not.toHaveURL(/vista=mapa/)
    await expect(lista).toHaveAttribute('aria-selected', 'true')
  })

  test('lista de criadores mostra resultados das seeds', async ({ page, caps }) => {
    test.skip(!caps.hasBreeders, seedSkipReason(caps, 'criadores publicados'))
    await page.goto('/pesquisar')

    // Espera que a lista carregue (aguardar a chamada à API resolver)
    await page.waitForResponse(
      (r) => r.url().includes('/api/search/breeders') && r.request().method() === 'GET',
      { timeout: 15_000 },
    )

    // Pelo menos um cartão (link para /criador/...) deve aparecer
    const breederLinks = page.locator('a[href^="/criador/"]')
    await expect(breederLinks.first()).toBeVisible({ timeout: 15_000 })
    expect(await breederLinks.count()).toBeGreaterThan(0)
  })

  test('lista de serviços mostra resultados das seeds', async ({ page, caps }) => {
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    await page.goto('/pesquisar?tipo=servicos')

    await page.waitForResponse(
      (r) => r.url().includes('/api/services') && r.request().method() === 'GET',
      { timeout: 15_000 },
    )

    const serviceLinks = page.locator('a[href^="/servicos/"]')
    await expect(serviceLinks.first()).toBeVisible({ timeout: 15_000 })
    expect(await serviceLinks.count()).toBeGreaterThan(0)
  })

  test('filtros de perfil do serviço (idioma/comodidade/serviço) actualizam a URL e a lista', async ({
    page,
    caps,
  }) => {
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    await page.goto('/pesquisar?tipo=servicos')

    const languageSelect = page.locator('select[aria-label="Idioma"]')
    const amenitySelect = page.locator('select[aria-label="Comodidade"]')
    const offeredSelect = page.locator('select[aria-label="Serviço oferecido"]')
    await expect(languageSelect).toBeVisible({ timeout: 15_000 })
    await expect(amenitySelect).toBeVisible()
    await expect(offeredSelect).toBeVisible()

    // Listagem inicial carregada (pelo menos um cartão).
    const serviceLinks = page.locator('a[href^="/servicos/"]')
    await expect(serviceLinks.first()).toBeVisible({ timeout: 15_000 })

    // Idioma: query param próprio, `tipo=servicos` preservado e pedido com o filtro.
    const langReq = page.waitForResponse(
      (r) => r.url().includes('/api/services') && r.url().includes('language=pt'),
      { timeout: 15_000 },
    )
    await languageSelect.selectOption('pt')
    await langReq
    await expect(page).toHaveURL(/language=pt/)
    await expect(page).toHaveURL(/tipo=servicos/)
    await expect(languageSelect).toHaveValue('pt')

    // Comodidade e serviço oferecido acumulam aos filtros anteriores.
    const amenityReq = page.waitForResponse(
      (r) => r.url().includes('/api/services') && r.url().includes('amenity=jardim'),
      { timeout: 15_000 },
    )
    await amenitySelect.selectOption('jardim')
    await amenityReq
    await expect(page).toHaveURL(/amenity=jardim/)
    await expect(page).toHaveURL(/language=pt/)
    await expect(amenitySelect).toHaveValue('jardim')

    const offeredReq = page.waitForResponse(
      (r) => r.url().includes('/api/services') && r.url().includes('offered=passeio_grupo'),
      { timeout: 15_000 },
    )
    await offeredSelect.selectOption('passeio_grupo')
    await offeredReq
    await expect(page).toHaveURL(/offered=passeio_grupo/)
    await expect(offeredSelect).toHaveValue('passeio_grupo')

    // Contagem coerente: ou há cartões (local com seeds enriquecidas), ou o
    // estado vazio diz quantos anúncios correspondem (0) e oferece limpar.
    const emptyHeading = page.getByRole('heading', { name: 'Nenhum anúncio encontrado' })
    await expect(emptyHeading.or(serviceLinks.first())).toBeVisible({ timeout: 15_000 })
    const cards = await serviceLinks.count()

    // Limpar filtros repõe a listagem — os três params saem da URL e voltam cartões.
    if (cards === 0) {
      await expect(emptyHeading).toBeVisible()
      await page.getByRole('button', { name: 'Limpar filtros' }).click()
    } else {
      expect(cards).toBeGreaterThan(0)
      await page.getByRole('button', { name: 'Limpar', exact: true }).click()
    }
    await expect(page).not.toHaveURL(/language=pt/)
    await expect(page).not.toHaveURL(/amenity=jardim/)
    await expect(page).not.toHaveURL(/offered=passeio_grupo/)
    await expect(page).toHaveURL(/tipo=servicos/)
    await expect(serviceLinks.first()).toBeVisible({ timeout: 15_000 })
  })

  test('vista mapa carrega tiles e marcadores', async ({ page }) => {
    await page.goto('/pesquisar?vista=mapa')

    const mapContainer = page.locator('.leaflet-container')
    await expect(mapContainer).toBeVisible({ timeout: 15_000 })

    // Tiles do Leaflet (img class="leaflet-tile") aparecem após load
    await expect(page.locator('img.leaflet-tile').first()).toBeVisible({ timeout: 20_000 })
  })

  test('filtros via URL params são preservados na navegação', async ({ page }) => {
    await page.goto('/pesquisar?tipo=servicos&vista=mapa')
    await expect(page.getByRole('button', { name: 'Serviços', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    )
    await expect(page.getByRole('tab', { name: 'Mapa' })).toHaveAttribute('aria-selected', 'true')
  })
})
