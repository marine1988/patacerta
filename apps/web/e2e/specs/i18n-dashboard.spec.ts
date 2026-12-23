/**
 * i18n PT/EN — área pessoal (dashboard) e fluxos de publicação (PATA-I18N-4)
 * — @prod-safe (read-only, sem escritas persistentes).
 *
 * Cobre em `/en`:
 *  - ProtectedRoute sem sessão: `/en/dashboard` e `/en/publish` aterram em
 *    `/en/login` (nunca `/entrar`);
 *  - login via formulário em `/en/login` (vindo de `/en/dashboard`) aterra em
 *    `/en/dashboard` com heading EN;
 *  - todas as tabs existentes aparecem em EN (Perfil, Matilha, Criador,
 *    Serviços, Mensagens, Avaliações, Avaliações recebidas, Definições) e
 *    clicar em cada uma abre a tab certa sem copy PT de UI, mantendo o path
 *    `/en/dashboard?tab=...`;
 *  - deep-link `?tab=matilha` e `?tab=inválido` em EN;
 *  - `/en/publish` em EN com links para `/en/publish/breeder` e
 *    `/en/publish/service`, e os redirects legacy EN a manter o prefixo;
 *  - logout em EN repõe a navbar pública (`Log in` / `Join`) e volta a
 *    proteger `/en/dashboard`.
 *
 * Usa `caps.hasDemoClient` (seeds demo); em produção sem seeds faz skip.
 * Sem chamadas de escrita: o perfil, serviços, mensagens e avaliações do
 * cliente demo são apenas lidos.
 */

import { test, expect, type Page } from '../fixtures/test'
import { loginViaApi, dismissConsentBanner } from '../fixtures/auth'
import { DEMO_BREEDER_EMAILS, DEMO_CLIENT_EMAILS, DEMO_PASSWORD } from '../fixtures/demo-data'
import { seedSkipReason } from '../fixtures/env'

const CLIENT_EMAIL = DEMO_CLIENT_EMAILS[0]!
const HEAD_TIMEOUT = 20_000

/** Copy PT de UI do dashboard que NUNCA deve aparecer em `/en`. */
const FORBIDDEN_PT = [
  'Área pessoal',
  'A minha matilha',
  'Adicionar cão',
  'Os meus anúncios',
  'Pesquisar nas suas conversas',
  'Editar perfil',
  'Alterar palavra-passe',
  'Eliminar conta',
  'Ainda não tem',
  'Definições',
] as const

async function waitForMain(page: Page) {
  await expect(page.locator('main h1')).toBeVisible({ timeout: HEAD_TIMEOUT })
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true')
}

async function assertNoPortugueseUI(page: Page) {
  const main = page.locator('main')
  for (const phrase of FORBIDDEN_PT) {
    await expect(main, `copy PT inesperada em ${page.url()}: "${phrase}"`).not.toContainText(phrase)
  }
}

/**
 * Login programático + navegação para uma rota EN, sem a corrida de refresh.
 *
 * O mount do AuthContext dispara `POST /api/auth/refresh` (rotação atómica do
 * cookie) depois do `loginViaApi`. Sair logo para outra rota aborta esse
 * pedido DEPOIS de o servidor já ter rotacionado o token → o refresh seguinte
 * é lido como reutilização e a cadeia é revogada (aterra em /en/login).
 * Esperar pela resposta do refresh antes de navegar elimina a corrida.
 */
async function loginAndGoto(
  page: Page,
  request: Parameters<typeof loginViaApi>[0],
  email: string,
  path: string,
) {
  let refreshDone!: () => void
  const refresh = new Promise<void>((resolve) => {
    refreshDone = resolve
  })
  const onResponse = (res: { url(): string; request(): { method(): string } }) => {
    if (res.url().includes('/api/auth/refresh') && res.request().method() === 'POST') refreshDone()
  }
  page.on('response', onResponse)
  try {
    await loginViaApi(request, page, email)
    await Promise.race([refresh, page.waitForTimeout(5_000)])
  } finally {
    page.off('response', onResponse)
  }
  await page.goto(path)
}

test.describe('i18n PT/EN — área pessoal e publicação @prod-safe', () => {
  test('sem sessão, /en/dashboard e /en/publish redireccionam para /en/login', async ({ page }) => {
    await page.goto('/en/dashboard')
    await expect(page).toHaveURL(/\/en\/login(\?|$)/, { timeout: HEAD_TIMEOUT })
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('heading', { name: 'Log in to PataCerta', level: 1 })).toBeVisible({
      timeout: HEAD_TIMEOUT,
    })
    await expect(page.locator('main')).not.toContainText('Entrar na PataCerta')

    await page.goto('/en/publish')
    await expect(page).toHaveURL(/\/en\/login(\?|$)/, { timeout: HEAD_TIMEOUT })
    await expect(page.getByRole('heading', { name: 'Log in to PataCerta', level: 1 })).toBeVisible({
      timeout: HEAD_TIMEOUT,
    })
  })

  test.describe('com sessão demo', () => {
    test.beforeEach(async ({ page, caps }) => {
      test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
      await dismissConsentBanner(page)
    })

    test('login em /en/login aterra em /en/dashboard em inglês', async ({ page }) => {
      // Entrar pela rota protegida: o ProtectedRoute guarda `from` e depois do
      // login o utilizador volta ao dashboard EN (não a `/area-pessoal`).
      await page.goto('/en/dashboard')
      await expect(page).toHaveURL(/\/en\/login(\?|$)/, { timeout: HEAD_TIMEOUT })
      await expect(
        page.getByRole('heading', { name: 'Log in to PataCerta', level: 1 }),
      ).toBeVisible({ timeout: HEAD_TIMEOUT })

      await page.getByLabel('Email', { exact: true }).fill(CLIENT_EMAIL)
      await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD)
      await page.getByRole('button', { name: 'Log in', exact: true }).click()

      await expect(page).toHaveURL(/\/en\/dashboard(\?|$)/, { timeout: HEAD_TIMEOUT })
      await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible({
        timeout: HEAD_TIMEOUT,
      })
      await expect(page.locator('html')).toHaveAttribute('lang', 'en')
      await assertNoPortugueseUI(page)
    })

    test('todas as tabs aparecem em EN e cada uma abre em /en/dashboard?tab=...', async ({
      page,
      request,
    }) => {
      await loginAndGoto(page, request, CLIENT_EMAIL, '/en/dashboard')
      await waitForMain(page)
      await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible({
        timeout: HEAD_TIMEOUT,
      })

      // Tabs universais (cliente demo com servicos e sem perfil de criador).
      const tabs = [
        { label: 'Profile', id: 'profile' },
        { label: 'My pack', id: 'matilha' },
        { label: 'Become a breeder', id: 'criador' },
        { label: 'Services', id: 'servicos' },
        { label: 'Messages', id: 'mensagens' },
        { label: 'My reviews', id: 'avaliacoes' },
        { label: 'Settings', id: 'definicoes' },
      ] as const

      const contentChecks: Record<(typeof tabs)[number]['id'], () => Promise<void>> = {
        profile: async () => {
          await expect(page.getByRole('button', { name: 'Edit profile' })).toBeVisible({
            timeout: HEAD_TIMEOUT,
          })
        },
        matilha: async () => {
          await expect(page.getByRole('heading', { name: 'My pack', level: 2 })).toBeVisible({
            timeout: HEAD_TIMEOUT,
          })
          await expect(page.getByRole('button', { name: 'Add dog' }).first()).toBeVisible()
        },
        criador: async () => {
          await expect(page.getByText('Create breeder profile').first()).toBeVisible({
            timeout: HEAD_TIMEOUT,
          })
        },
        servicos: async () => {
          await expect(page.getByRole('heading', { name: 'My listings' })).toBeVisible({
            timeout: HEAD_TIMEOUT,
          })
        },
        mensagens: async () => {
          await expect(page.getByPlaceholder('Search your conversations…')).toBeVisible({
            timeout: HEAD_TIMEOUT,
          })
        },
        avaliacoes: async () => {
          const panel = page.getByRole('tabpanel')
          await expect(panel).toBeVisible({ timeout: HEAD_TIMEOUT })
          await expect(panel).not.toHaveAttribute('aria-busy', 'true')
        },
        definicoes: async () => {
          await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible({
            timeout: HEAD_TIMEOUT,
          })
          await expect(page.getByRole('button', { name: 'Export data (GDPR)' })).toBeVisible()
        },
      }

      for (const tab of tabs) {
        const button = page.getByRole('tab', { name: tab.label, exact: true })
        await expect(button, `tab EN "${tab.label}"`).toBeVisible({ timeout: HEAD_TIMEOUT })
        await button.click()
        await expect(button).toHaveAttribute('aria-selected', 'true')
        await expect(page).toHaveURL(
          new RegExp(`/en/dashboard\\?tab=${tab.id.replace('-', '\\-')}$`),
          { timeout: HEAD_TIMEOUT },
        )
        await contentChecks[tab.id]()
        await assertNoPortugueseUI(page)
      }

      // A tab de avaliações recebidas só existe se o utilizador tiver perfil de
      // criador ou serviços — no cliente demo sem serviços pode não estar.
      const recebidas = page.getByRole('tab', { name: 'Reviews about me', exact: true })
      if (await recebidas.count()) {
        await recebidas.click()
        await expect(recebidas).toHaveAttribute('aria-selected', 'true')
        await expect(page).toHaveURL(/\/en\/dashboard\?tab=avaliacoes-recebidas$/, {
          timeout: HEAD_TIMEOUT,
        })
        await assertNoPortugueseUI(page)
      }
    })

    test('criador demo: tabs de criador, avaliações recebidas e destaque em EN', async ({
      page,
      request,
    }) => {
      await loginAndGoto(page, request, DEMO_BREEDER_EMAILS[0]!, '/en/dashboard')
      await waitForMain(page)

      await expect(page.getByRole('tab', { name: 'Breeder', exact: true })).toBeVisible({
        timeout: HEAD_TIMEOUT,
      })
      const recebidas = page.getByRole('tab', { name: 'Reviews about me', exact: true })
      await expect(recebidas).toBeVisible({ timeout: HEAD_TIMEOUT })
      await recebidas.click()
      await expect(recebidas).toHaveAttribute('aria-selected', 'true')
      await expect(page).toHaveURL(/\/en\/dashboard\?tab=avaliacoes-recebidas$/)
      await assertNoPortugueseUI(page)

      await page.getByRole('tab', { name: 'Breeder', exact: true }).click()
      await expect(page).toHaveURL(/\/en\/dashboard\?tab=criador$/)
      await expect(page.locator('main')).toContainText(/Breeder status|Edit profile|DGAV/i)
      await assertNoPortugueseUI(page)

      const destaque = page.getByRole('tab', { name: 'Featured', exact: true })
      if (await destaque.count()) {
        await destaque.click()
        await expect(destaque).toHaveAttribute('aria-selected', 'true')
        await expect(page).toHaveURL(/\/en\/dashboard\?tab=destaque$/)
        await assertNoPortugueseUI(page)
      }
    })

    test('deep-link ?tab=matilha em EN e ?tab inválido cai no Profile sem rebentar', async ({
      page,
      request,
    }) => {
      await loginAndGoto(page, request, CLIENT_EMAIL, '/en/dashboard?tab=matilha')
      await expect(page.getByRole('tab', { name: 'My pack', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
        { timeout: HEAD_TIMEOUT },
      )
      await expect(page.locator('main')).toContainText(/My pack/i, { timeout: HEAD_TIMEOUT })
      await assertNoPortugueseUI(page)

      await page.goto('/en/dashboard?tab=nao-existe')
      await expect(page.getByRole('tab', { name: 'Profile', exact: true })).toHaveAttribute(
        'aria-selected',
        'true',
        { timeout: HEAD_TIMEOUT },
      )
      await expect(page.getByText('Something went wrong')).toHaveCount(0)
    })

    test('/en/publish em EN e redirects legacy EN preservam o prefixo', async ({
      page,
      request,
    }) => {
      await loginAndGoto(page, request, CLIENT_EMAIL, '/en/publish')
      await waitForMain(page)

      await expect(page.getByRole('heading', { name: 'Post a listing', level: 1 })).toBeVisible({
        timeout: HEAD_TIMEOUT,
      })
      await expect(page.locator('main a[href="/en/publish/breeder"]')).toBeVisible()
      await expect(page.locator('main a[href="/en/publish/service"]')).toBeVisible()
      await expect(page.locator('main')).toContainText('Breeder listing')
      await expect(page.locator('main')).toContainText('Service listing')
      await assertNoPortugueseUI(page)

      await page.goto('/en/publish/breeder')
      await expect(page).toHaveURL(/\/en\/dashboard\?tab=criador/, { timeout: HEAD_TIMEOUT })
      await page.goto('/en/publish/service')
      await expect(page).toHaveURL(/\/en\/dashboard\?tab=servicos(&new=1)?/, {
        timeout: HEAD_TIMEOUT,
      })
      await page.goto('/en/onboarding/breeder')
      await expect(page).toHaveURL(/\/en\/dashboard\?tab=criador/, { timeout: HEAD_TIMEOUT })
    })

    test('logout em EN repõe a navbar pública e volta a proteger /en/dashboard', async ({
      page,
      request,
    }) => {
      await loginAndGoto(page, request, CLIENT_EMAIL, '/en/dashboard')
      await waitForMain(page)

      await page.locator('button[aria-haspopup="menu"]').first().click()
      await page.getByRole('menuitem', { name: 'Log out', exact: true }).click()

      await expect(page.getByRole('link', { name: 'Log in', exact: true })).toBeVisible({
        timeout: HEAD_TIMEOUT,
      })
      await expect(page.locator('header').locator('a[href="/en/register"]')).toBeVisible()

      await page.goto('/en/dashboard')
      await expect(page).toHaveURL(/\/en\/login(\?|$)/, { timeout: HEAD_TIMEOUT })
    })
  })
})
