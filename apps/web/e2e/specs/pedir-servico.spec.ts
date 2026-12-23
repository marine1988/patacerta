/**
 * "Pedir um serviço" (/pedir-servico) + tab de admin "Pedidos" — @prod-safe.
 *
 * Tudo read-only: nunca submete pedidos contra o ambiente alvo (a suite
 * também corre em produção e contra stage com dados partilhados). O wizard é
 * exercitado até ao passo 3 (resumo + validação) sem clicar em "Enviar
 * pedido". A tab Pedidos só é aberta com a conta admin (skip quando `caps`
 * não a tem, como em produção).
 */

import { test, expect } from '../fixtures/test'
import { loginViaApi, dismissConsentBanner } from '../fixtures/auth'
import { ADMIN_EMAIL, ADMIN_PASSWORD } from '../fixtures/demo-data'
import { seedSkipReason } from '../fixtures/env'

const STEP_1 = /Passo 1 de 3/
const STEP_2 = /Passo 2 de 3/
const STEP_3 = /Passo 3 de 3/

test.describe('Pedir um serviço @prod-safe', () => {
  test('página carrega com o wizard e as categorias activas', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.goto('/pedir-servico')

    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Diga-nos o que precisa/i)
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_1)
    await expect(page.getByText('Resposta em 24h', { exact: false }).first()).toBeVisible()
    // Categorias activas vindas de /api/services/categories.
    await expect(page.locator('input[name="categoryId"]').first()).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('button', { name: /Continuar/i })).toBeVisible()
  })

  test('CTA do hero e link no footer apontam para /pedir-servico', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.goto('/')

    const heroCta = page.locator('section a[href="/pedir-servico"]:visible').first()
    await expect(heroCta).toBeVisible({ timeout: 20_000 })
    await expect(heroCta).toHaveText(/Pedir um serviço/i)

    const footerLink = page.locator('footer a[href="/pedir-servico"]:visible').first()
    await expect(footerLink).toBeVisible()

    await heroCta.click()
    await expect(page).toHaveURL(/\/pedir-servico$/)
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_1)
  })

  test('validação impede avançar sem escolher o tipo de serviço', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.goto('/pedir-servico')
    await expect(page.locator('input[name="categoryId"]').first()).toBeVisible({ timeout: 20_000 })

    await page.getByRole('button', { name: /Continuar/i }).click()

    await expect(page.getByRole('alert')).toContainText(/Escolha o tipo de serviço/i)
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_1)
  })

  test('wizard passa de passo 1 a 3 com validação por passo e permite voltar', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.goto('/pedir-servico')

    // Passo 1 → 2
    const firstCategory = page.locator('input[name="categoryId"]').first()
    await expect(firstCategory).toBeVisible({ timeout: 20_000 })
    await firstCategory.check()
    await page.getByRole('button', { name: /Continuar/i }).click()
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_2)

    // Passo 2: sem distrito não avança
    await page.getByRole('button', { name: /Continuar/i }).click()
    await expect(page.getByRole('alert')).toContainText(/Escolha o distrito/i)
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_2)

    // Distrito + concelho → 3
    const district = page.locator('#pedir-distrito')
    const districtOptions = district.locator('option')
    await expect(districtOptions.nth(1)).toBeAttached({ timeout: 15_000 })
    const districtValue = await districtOptions.nth(1).getAttribute('value')
    expect(districtValue).toBeTruthy()
    await district.selectOption(districtValue!)

    const municipality = page.locator('#pedir-concelho')
    const municipalityOptions = municipality.locator('option')
    await expect(municipalityOptions.nth(1)).toBeAttached({ timeout: 15_000 })
    const municipalityValue = await municipalityOptions.nth(1).getAttribute('value')
    expect(municipalityValue).toBeTruthy()
    await municipality.selectOption(municipalityValue!)

    await page.getByRole('button', { name: /Continuar/i }).click()
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_3)
    await expect(page.getByText('Resumo do pedido')).toBeVisible()

    // Passo 3: validação impede enviar sem contacto/consentimento (sem POST).
    await page.getByRole('button', { name: /Enviar pedido/i }).click()
    await expect(page.getByRole('alert').filter({ hasText: /Indique o seu nome/i })).toBeVisible()
    await expect(page.getByRole('alert').filter({ hasText: /tratamento dos dados/i })).toBeVisible()
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_3)

    // Voltar navega sem perder o passo anterior.
    await page.getByRole('button', { name: /Voltar/i }).click()
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_2)
    await page.getByRole('button', { name: /Voltar/i }).click()
    await expect(page.getByTestId('pedir-servico-step')).toHaveText(STEP_1)
  })
})

test.describe('Admin — tab Pedidos @prod-safe', () => {
  test('admin vê a tab Pedidos e a lista de pedidos carrega', async ({ page, caps }) => {
    test.skip(!caps.hasAdmin, seedSkipReason(caps, 'conta de administrador'))
    await dismissConsentBanner(page)

    await loginViaApi(page.context().request, page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const listResponse = page.waitForResponse(
      (r) => r.url().includes('/api/admin/service-requests') && r.request().method() === 'GET',
      { timeout: 30_000 },
    )
    await page.goto('/admin?tab=pedidos')

    await expect(
      page.getByRole('heading', { name: /Painel de administração/i, level: 1 }),
    ).toBeVisible({ timeout: 25_000 })

    const tab = page.getByRole('tab', { name: /^Pedidos/ }).first()
    await expect(tab).toBeVisible({ timeout: 15_000 })
    await expect(tab).toHaveAttribute('aria-selected', 'true')

    const response = await listResponse
    expect(response.status(), 'GET /api/admin/service-requests').toBe(200)

    // Lista ou estado vazio (não se cria nenhum pedido contra o alvo).
    const empty = page.getByText('Ainda não há pedidos de serviço.')
    const rows = page.locator(
      '[data-testid^="service-request-row-"]:visible, [data-testid^="service-request-card-"]:visible',
    )
    await expect(empty.or(rows.first())).toBeVisible({ timeout: 15_000 })
  })
})
