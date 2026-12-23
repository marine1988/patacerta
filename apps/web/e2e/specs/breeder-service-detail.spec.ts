import { test, expect } from '../fixtures/test'
import { getFirstBreeder, getFirstService } from '../fixtures/api'
import { dismissConsentBanner, loginViaApi } from '../fixtures/auth'
import { API_BASE_URL, DEMO_BREEDER_EMAILS, DEMO_PASSWORD } from '../fixtures/demo-data'
import { TARGET_ENV, seedSkipReason } from '../fixtures/env'

test.beforeEach(async ({ page }) => {
  await dismissConsentBanner(page)
})

test.describe('Detalhe de criador @prod-safe', () => {
  test('abre perfil a partir da pesquisa', async ({ page, caps }) => {
    test.skip(!caps.hasBreeders, seedSkipReason(caps, 'criadores publicados'))
    await page.goto('/pesquisar')

    const firstBreederLink = page.locator('a[href^="/criador/"]').first()
    await expect(firstBreederLink).toBeVisible({ timeout: 15_000 })

    const href = await firstBreederLink.getAttribute('href')
    await firstBreederLink.click()

    await expect(page).toHaveURL(new RegExp(href!.replace(/\//g, '\\/')))
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('carrega perfil de criador via URL direto', async ({ request, page, caps }) => {
    test.skip(!caps.hasBreeders, seedSkipReason(caps, 'criadores publicados'))
    const breeder = await getFirstBreeder(request)
    await page.goto(`/criador/${breeder.id}`)

    await expect(page.getByRole('heading', { level: 1 })).toContainText(breeder.businessName)
  })

  test('ID inválido mostra mensagem "Criador não encontrado"', async ({ page }) => {
    await page.goto('/criador/999999')
    await expect(page.getByRole('heading', { name: /Criador não encontrado/i })).toBeVisible({
      timeout: 15_000,
    })
  })
})

test.describe('Detalhe de serviço @prod-safe', () => {
  test('abre serviço a partir da pesquisa', async ({ page, caps }) => {
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    await page.goto('/pesquisar?tipo=servicos')

    const firstServiceLink = page.locator('a[href^="/servicos/"]').first()
    await expect(firstServiceLink).toBeVisible({ timeout: 15_000 })

    await firstServiceLink.click()
    // Pode ser id numérico ou slug (front prefere slug quando existe).
    await expect(page).toHaveURL(/\/servicos\/[\w-]+/)
    // O h1 do título do serviço aparece após o detalhe carregar — dar
    // tempo extra (cold start API + render).
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
  })

  test('carrega serviço via URL direto', async ({ request, page, caps }) => {
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    const service = await getFirstService(request)
    await page.goto(`/servicos/${service.id}`)

    await expect(page.getByRole('heading', { level: 1 })).toContainText(service.title)
  })

  test('ID inválido mostra mensagem "Anúncio não encontrado"', async ({ page }) => {
    await page.goto('/servicos/999999')
    await expect(page.getByRole('heading', { name: /Anúncio não encontrado/i })).toBeVisible({
      timeout: 15_000,
    })
  })

  test('detalhe mostra o perfil do serviço quando o anunciante o preencheu', async ({
    page,
    request,
    caps,
  }) => {
    // Escreve (PATCH idempotente) no anúncio da conta demo — nunca em produção.
    test.skip(TARGET_ENV === 'prod', 'não escrever em produção (PATCH do perfil do serviço)')
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    test.skip(!caps.hasDemoBreeder, seedSkipReason(caps, 'conta demo de prestador'))

    // O anúncio demo recebe o perfil via API, para o detalhe ter dados mesmo
    // num ambiente cujos serviços nasceram antes desta feature (stage).
    const { accessToken } = await loginViaApi(
      page.context().request,
      page,
      DEMO_BREEDER_EMAILS[0],
      DEMO_PASSWORD,
    )
    const headers = { 'X-Access-Token': accessToken }
    const mineRes = await request.get(`${API_BASE_URL}/services/mine`, { headers })
    expect(mineRes.ok(), `GET /services/mine devolveu ${mineRes.status()}`).toBe(true)
    const mine = (await mineRes.json()) as {
      data: Array<{ id: number; slug: string | null; status: string }>
    }
    const target = mine.data.find((s) => s.status === 'ACTIVE' && !!s.slug)
    test.skip(!target, 'Conta demo sem anúncio ACTIVE com slug')

    const patchRes = await request.patch(`${API_BASE_URL}/services/${target!.id}`, {
      headers,
      data: {
        languages: ['pt', 'en'],
        amenities: ['casa', 'jardim'],
        servicesOffered: ['passeio_individual', 'passeio_grupo'],
        maxDogs: 3,
      },
    })
    expect(patchRes.ok(), `PATCH /services/${target!.id} devolveu ${patchRes.status()}`).toBe(true)

    await page.goto(`/servicos/${target!.slug}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })

    await expect(page.getByTestId('service-profile')).toBeVisible()
    await expect(page.getByTestId('service-languages')).toContainText('Português')
    await expect(page.getByTestId('service-languages')).toContainText('Inglês')
    await expect(page.getByTestId('service-amenities')).toContainText('Em casa do prestador')
    await expect(page.getByTestId('service-amenities')).toContainText('Jardim ou quintal')
    await expect(page.getByTestId('service-offered')).toContainText('Passeio individual')
    await expect(page.getByTestId('service-offered')).toContainText('Passeio em grupo')
    await expect(page.getByTestId('service-max-dogs')).toContainText('Até 3 cães')
  })
})
