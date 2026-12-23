/**
 * Categorias de serviço — tosquia, pet hotel e visitas diárias @prod-safe.
 *
 * Cobre a mudança de produto PATA-CATEGORIES-1 (23/Dez): as categorias
 * `tosquia`, `pet-hotel` e `visitas-diarias` passaram a estar activas em
 * `service_categories` (migração 00005) e a aparecer em todo o site:
 *
 *  (a) filtro de categoria em `/pesquisar?tipo=servicos` lista as 3 novas
 *      (e continua a esconder as inactivas: veterinário, transporte,
 *      fotografia, outro);
 *  (b) seleccionar uma no filtro aplica `categoryId` ao pedido de listagem
 *      sem erro;
 *  (c) a homepage tem cartão para cada uma e o link `?categoria=<slug>`
 *      resolve para o `categoryId` numérico do filtro;
 *  (d) o formulário de criar/editar serviço no painel mostra as 3 opções;
 *
 * Read-only: não cria nem altera serviços (o formulário é aberto e fechado
 * com "Voltar à lista"). Só o caso (d) exige sessão (utilizador demo).
 */

import { test, expect, type Page } from '../fixtures/test'
import { seedSkipReason } from '../fixtures/env'
import { loginViaApi, dismissConsentBanner } from '../fixtures/auth'
import { DEMO_CLIENT_EMAILS, DEMO_PASSWORD } from '../fixtures/demo-data'

/** Rótulos exactos das 3 categorias novas (migração 00005 + seed). */
const NEW_CATEGORIES = [
  { slug: 'tosquia', label: 'Tosquia / Grooming' },
  { slug: 'pet-hotel', label: 'Pet Hotel / Hospedagem' },
  { slug: 'visitas-diarias', label: 'Visitas Diárias' },
] as const

/** Rótulos das categorias que TÊM de continuar inactivas/ausentes. */
const INACTIVE_LABELS = ['Veterinário', 'Transporte de Animais', 'Fotografia Animal'] as const

/** Select de categoria do filtro (ServicesListView, aria-label="Categoria"). */
function filtroCategoria(page: Page) {
  return page.getByLabel('Categoria', { exact: true })
}

/** Asserta que as 3 opções novas existem e as inactivas não aparecem. */
async function expectNovasOpcoesNoSelect(select: ReturnType<typeof filtroCategoria>) {
  await expect(select).toBeVisible({ timeout: 15_000 })
  for (const { label } of NEW_CATEGORIES) {
    await expect(
      select.locator('option', { hasText: label }),
      `opção '${label}' devia estar no select de categorias`,
    ).toHaveCount(1, { timeout: 15_000 })
  }
  for (const label of INACTIVE_LABELS) {
    await expect(
      select.locator('option', { hasText: label }),
      `categoria inactiva '${label}' não devia aparecer no filtro`,
    ).toHaveCount(0)
  }
}

test.describe('Categorias de serviço @prod-safe', () => {
  test('filtro de /pesquisar?tipo=servicos lista tosquia, pet hotel e visitas diárias', async ({
    page,
  }) => {
    await page.goto('/pesquisar?tipo=servicos')
    await expectNovasOpcoesNoSelect(filtroCategoria(page))
  })

  test('seleccionar pet hotel no filtro aplica o categoryId sem erro', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.goto('/pesquisar?tipo=servicos')

    const select = filtroCategoria(page)
    await expectNovasOpcoesNoSelect(select)

    const option = select.locator('option', { hasText: 'Pet Hotel / Hospedagem' })
    const value = await option.getAttribute('value')
    expect(value, 'a opção Pet Hotel devia ter um id numérico').toMatch(/^\d+$/)

    const [responses] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().includes('/api/services?') &&
          r.url().includes(`categoryId=${value}`) &&
          r.request().method() === 'GET',
        { timeout: 15_000 },
      ),
      select.selectOption(value!),
    ])

    // A listagem filtrada não pode rebentar (400/500) nem cair em erro de UI.
    expect(responses.status()).toBe(200)
    await expect(page).toHaveURL(new RegExp(`categoryId=${value}`))
    await expect(select).toHaveValue(value!)
    await expect(page.getByText(/Algo correu mal|Não foi possível carregar/i)).toHaveCount(0)
  })

  test('homepage tem cartão para as 3 novas categorias', async ({ page }) => {
    await page.goto('/')

    for (const { slug } of NEW_CATEGORIES) {
      await expect(
        page.locator(`a[href="/pesquisar?tipo=servicos&categoria=${slug}"]`),
        `cartão da categoria '${slug}' devia estar na homepage`,
      ).toBeVisible({ timeout: 15_000 })
    }

    // A copy antiga ("Mais categorias a chegar — banhos, …") já não faz sentido.
    await expect(page.getByText(/Em breve: veterinária, transporte e fotografia/i)).toBeVisible()
    await expect(page.getByText(/Mais categorias a chegar/i)).toHaveCount(0)
  })

  test('cartão da homepage (?categoria=slug) resolve para o filtro por categoryId', async ({
    page,
  }) => {
    await dismissConsentBanner(page)
    await page.goto('/')

    const card = page.locator('a[href="/pesquisar?tipo=servicos&categoria=pet-hotel"]')
    await expect(card).toBeVisible({ timeout: 15_000 })
    await card.click()

    await expect(page).toHaveURL(/\/pesquisar\?.*tipo=servicos/, { timeout: 15_000 })

    const select = filtroCategoria(page)
    await expectNovasOpcoesNoSelect(select)

    // O slug (?categoria=pet-hotel) é traduzido para o id numérico e o
    // filtro fica seleccionado — o link da homepage tem de filtrar de facto.
    await expect(select).toHaveValue(/^\d+$/, { timeout: 15_000 })
    await expect(page).toHaveURL(/categoryId=\d+/)
    await expect(page).not.toHaveURL(/categoria=pet-hotel/)
  })

  test('painel → Serviços → formulário de serviço mostra as 3 opções novas', async ({
    page,
    caps,
  }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)

    await loginViaApi(page.context().request, page, DEMO_CLIENT_EMAILS[0], DEMO_PASSWORD)
    await page.goto('/area-pessoal?tab=servicos')

    await expect(page.getByRole('heading', { name: 'Área pessoal', level: 1 })).toBeVisible({
      timeout: 20_000,
    })

    // Abre o formulário de criação (lista vazia → "Criar anúncio";
    // com anúncios → "Novo anúncio" no cabeçalho).
    const abrirForm = page.getByRole('button', { name: /^(Novo anúncio|Criar anúncio)$/ }).first()
    await expect(abrirForm).toBeVisible({ timeout: 15_000 })
    await abrirForm.click()

    await expect(
      page.getByRole('heading', { name: /Novo anúncio de serviço|Editar anúncio/ }),
    ).toBeVisible({ timeout: 15_000 })

    const select = page.getByLabel('Categoria', { exact: true })
    await expectNovasOpcoesNoSelect(select)

    // Edição: se o utilizador demo tiver anúncios, o mesmo formulário em
    // modo edição também tem de trazer as 3 opções.
    await page.getByRole('button', { name: /Voltar à lista/ }).click()
    const editar = page.getByRole('button', { name: 'Editar', exact: true }).first()
    if ((await editar.count()) > 0) {
      await editar.click()
      await expect(page.getByRole('heading', { name: 'Editar anúncio' })).toBeVisible({
        timeout: 15_000,
      })
      await expectNovasOpcoesNoSelect(page.getByLabel('Categoria', { exact: true }))
    }
  })
})
