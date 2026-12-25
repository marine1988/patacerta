/**
 * i18n PT/EN — conteúdo: simulador de raça, blog, feedback, autenticação e
 * páginas legais (PATA-I18N-3) — @prod-safe (read-only).
 *
 * Contratos cobertos em `/en`:
 *  - `/en/breed-simulator`: quiz completo (11 perguntas) até ao resultado em
 *    inglês, sem PT de UI; `summaryPt` (dado só PT) não aparece em EN;
 *  - `/en/blog` e `/en/blog/<slug>`: UI EN, empty state EN quando não há
 *    artigos EN, alternates só quando existe par same-slug;
 *  - `/en/feedback`: CTA de login em EN (sem sessão);
 *  - `/en/login` e `/en/register`: validação e copy em EN;
 *  - `/en/faq`, `/en/terms`, `/en/privacy`, `/en/payment-terms`: texto EN
 *    com aviso de tradução de cortesia + link para a versão PT;
 *  - PT continua igual (`/perguntas-frequentes`, `/entrar`, `/simulador-raca`).
 *
 * Sem sessão iniciada e sem chamadas de escrita: pode correr contra produção
 * sem gastar rate-limit de login nem tocar em dados.
 */

import { test, expect, type Page } from '../fixtures/test'

const HEAD_TIMEOUT = 20_000

async function waitForMain(page: Page) {
  await expect(page.locator('main h1')).toBeVisible({ timeout: HEAD_TIMEOUT })
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true')
}

async function assertNoPortugueseUI(page: Page, forbidden: string[]) {
  const main = page.locator('main')
  for (const word of forbidden) {
    await expect(main, `texto PT inesperado em ${page.url()}: "${word}"`).not.toContainText(word)
  }
}

async function pagePageJsonLd(page: Page): Promise<string> {
  return page
    .locator('script[type="application/ld+json"][data-managed="patacerta-page"]')
    .evaluateAll((els) => els.map((el) => el.textContent ?? '').join('\n'))
}

test.describe('i18n PT/EN — simulador de raça @prod-safe', () => {
  test('/en/breed-simulator: quiz completo → resultado em inglês', async ({ page }) => {
    await page.goto('/en/breed-simulator')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page.locator('main h1')).toContainText('Find your ideal dog')
    await expect(page.locator('main')).toContainText('Question 1 of 11')

    // Pergunta 1 em EN (sem PT) e breadcrumb EN.
    const crumb = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumb).toContainText('Home')
    await expect(crumb).toContainText('Breed Simulator')

    const jsonLd = await pagePageJsonLd(page)
    expect(jsonLd).toContain('"inLanguage":"en"')
    expect(jsonLd).toContain('/en/breed-simulator')

    // Responder às 11 perguntas escolhendo sempre a primeira opção.
    for (let i = 1; i <= 11; i++) {
      await expect(page.locator('main')).toContainText(`Question ${i} of 11`, {
        timeout: HEAD_TIMEOUT,
      })
      const option = page.locator('main button[role="radio"]').first()
      await expect(option).toBeVisible({ timeout: HEAD_TIMEOUT })
      await option.click()
    }

    // Resultado (ou erro de rede — nunca PT de UI).
    await expect(
      page.locator('main h1, main h2').filter({ hasText: /breeds that suit you best|best match/i }),
    ).toBeVisible({ timeout: 30_000 })

    await expect(page.locator('main')).toContainText('The breeds that suit you best')
    await expect(page.locator('main')).toContainText('% match')
    await expect(page.locator('main')).toContainText('Browse breeders on PataCerta')
    await assertNoPortugueseUI(page, [
      'Encontre o cão ideal',
      'Pergunta',
      'Voltar',
      'Recomeçar',
      'compatível',
      'As raças mais compatíveis',
    ])
  })

  test('/simulador-raca: continua em português', async ({ page }) => {
    await page.goto('/simulador-raca')
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await waitForMain(page)
    await expect(page.locator('main h1')).toContainText('Encontre o cão ideal')
    await expect(page.locator('main')).toContainText('Pergunta 1 de 11')
  })
})

test.describe('i18n PT/EN — blog @prod-safe', () => {
  test('/en/blog: índice em inglês (empty state EN ou artigos EN)', async ({ page }) => {
    await page.goto('/en/blog')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page.locator('main h1')).toContainText('Blog')
    const crumb = page.getByRole('navigation', { name: 'Breadcrumb' })
    await expect(crumb).toContainText('Home')
    await expect(crumb).toContainText('Blog')

    const jsonLd = await pagePageJsonLd(page)
    expect(jsonLd).toContain('"inLanguage":"en"')
    expect(jsonLd).toContain('/en/blog')

    await assertNoPortugueseUI(page, [
      'Artigos',
      'Ler artigo',
      'Sem artigos',
      'Não foi possível carregar',
      'Pesquisar criadores verificados',
    ])

    const cards = page.locator('[data-testid="blog-card"]')
    const emptyState = page.locator('main').getByText('No articles published yet')
    // Um dos dois tem de aparecer — nunca um ecrã vazio.
    await expect
      .poll(async () => (await cards.count()) + ((await emptyState.count()) > 0 ? 1 : 0), {
        timeout: HEAD_TIMEOUT,
      })
      .toBeGreaterThan(0)

    if ((await cards.count()) === 0) {
      await expect(emptyState).toBeVisible()
      await expect(page.locator('main')).toContainText('Browse breeders')
      return
    }

    // Com artigos EN: cada card tem link /en/blog/<slug> e data localizada EN.
    const firstCard = cards.first()
    await expect(firstCard.locator('[data-testid="blog-card-link"]')).toBeVisible()
    const dateText = await firstCard.locator('time').first().textContent()
    expect(dateText?.trim().length).toBeGreaterThan(0)
    expect(dateText).not.toMatch(/de (janeiro|fevereiro|março|abril|maio|junho|julho|agosto)/i)

    // Abrir o primeiro artigo (se existir) e verificar UI EN.
    await firstCard.locator('[data-testid="blog-card-link"]').click()
    await expect(page).toHaveURL(/\/en\/blog\/[a-z0-9-]+$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)
    await expect(page.locator('main')).toContainText(/min read/i)
    await expect(page.locator('main')).toContainText('Related articles')

    const postJsonLd = await pagePageJsonLd(page)
    expect(postJsonLd).toContain('"inLanguage":"en"')
    await assertNoPortugueseUI(page, [
      'Ler artigo',
      'min de leitura',
      'Artigos relacionados',
      'Voltar ao blog',
      'Artigo não encontrado',
    ])
  })

  test('/en/blog/<slug-inexistente>: 404 em inglês', async ({ page }) => {
    await page.goto('/en/blog/post-inexistente-i18n-xyz')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('main h1')).toContainText('Article not found', {
      timeout: HEAD_TIMEOUT,
    })
    await expect(page.locator('main')).not.toContainText('Artigo não encontrado')
    await expect(page.locator('main')).toContainText('Back to blog')
  })

  test('/blog: continua em português', async ({ page }) => {
    await page.goto('/blog')
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await waitForMain(page)
    const crumb = page.getByRole('navigation', { name: 'Caminho de navegação' })
    await expect(crumb).toContainText('Início')
    await expect(crumb).toContainText('Blog')
  })
})

test.describe('i18n PT/EN — feedback @prod-safe', () => {
  test('/en/feedback: CTA de login em inglês', async ({ page }) => {
    await page.goto('/en/feedback')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page.locator('main h1')).toContainText('Feedback & Suggestions')
    await expect(page.locator('main')).toContainText('Log in to submit your feedback.')
    await expect(
      page.locator('main').getByRole('button', { name: 'Log in', exact: true }),
    ).toBeVisible()
    await assertNoPortugueseUI(page, [
      'Feedback & Sugestões',
      'Inicie sessão',
      'Enviar feedback',
      'As suas submissões',
    ])
  })

  test('/feedback: continua em português', async ({ page }) => {
    await page.goto('/feedback')
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await waitForMain(page)
    await expect(page.locator('main h1')).toContainText('Feedback & Sugestões')
    await expect(page.locator('main')).toContainText('Inicie sessão para enviar o seu feedback.')
  })
})

test.describe('i18n PT/EN — pedir serviço @prod-safe', () => {
  test('/en/request-service: título, H1 e formulário em inglês (SEO-09)', async ({ page }) => {
    await page.goto('/en/request-service')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page).toHaveTitle('Request a service — PataCerta')
    await expect(page.locator('main h1')).toContainText('Tell us what you need')
    await expect(page.locator('main')).toContainText('Three quick steps.')
    await expect(page.getByTestId('pedir-servico-step')).toContainText('Step 1 of 3')
    await expect(page.locator('main')).toContainText('What service do you need?')
    await expect(page.locator('main button[type="submit"]')).toContainText('Continue')
    await assertNoPortugueseUI(page, [
      'Diga-nos o que precisa',
      'Que serviço precisa?',
      'Continuar',
      'Passo 1 de 3',
    ])
  })
})

test.describe('i18n PT/EN — autenticação @prod-safe', () => {
  test('/en/login: copy e validação em inglês, links para /en', async ({ page }) => {
    await page.goto('/en/login')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page.locator('main h1')).toContainText('Log in to PataCerta')
    await expect(page.locator('main')).toContainText("Don't have an account yet?")
    await expect(page.locator('a[href="/en/register"]').first()).toBeVisible()
    await expect(page.locator('a[href="/en/reset-password"]').first()).toBeVisible()
    await expect(page.locator('label:has-text("Email")').first()).toBeVisible()
    await expect(page.locator('label:has-text("Password")').first()).toBeVisible()

    // Submeter com email inválido → erro em EN (sem chamada à API).
    // O input `type=email` bloqueia o submit nativo antes do handler; desligar
    // a validação HTML5 nesse form é o que exercita o caminho da app.
    await page.locator('main form').evaluate((f) => {
      ;(f as HTMLFormElement).noValidate = true
    })
    await page.locator('main input[type="email"]').fill('nao-e-email')
    await page.locator('main input[type="password"]').fill('qualquer-coisa')
    await page.locator('main button[type="submit"]').click()
    await expect(page.locator('main [role="alert"]')).toContainText('Invalid email')
    await assertNoPortugueseUI(page, ['Entrar', 'Ainda não tem conta', 'Palavra-passe'])
  })

  test('/en/register: validação de password em inglês', async ({ page }) => {
    await page.goto('/en/register')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)

    await expect(page.locator('main h1')).toContainText('Create your PataCerta account')
    await expect(page.locator('a[href="/en/terms"]').first()).toBeVisible()
    await expect(page.locator('a[href="/en/privacy"]').first()).toBeVisible()

    await page.locator('main input[autocomplete="given-name"]').fill('John')
    await page.locator('main input[autocomplete="family-name"]').fill('Doe')
    await page.locator('main input[type="email"]').fill('john@example.com')
    const passwords = page.locator('main input[type="password"]')
    await passwords.nth(0).fill('abc')
    await passwords.nth(1).fill('abc')
    await page.locator('main input[type="checkbox"]').check()
    await page.locator('main button[type="submit"]').click()
    await expect(page.locator('main')).toContainText('At least 8 characters.')
    await assertNoPortugueseUI(page, ['Criar conta', 'Confirmar palavra-passe', 'Mínimo 8'])
  })

  test('/en/verify-email sem token: formulário de reenvio em inglês', async ({ page }) => {
    await page.goto('/en/verify-email')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await waitForMain(page)
    await expect(page.locator('main')).toContainText('Verify email')
    await expect(
      page.locator('main').getByRole('button', { name: 'Resend verification' }),
    ).toBeVisible()
    await expect(page.locator('main')).not.toContainText('Verificar email')
  })

  test('/entrar: continua em português', async ({ page }) => {
    await page.goto('/entrar')
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
    await waitForMain(page)
    await expect(page.locator('main h1')).toContainText('Entrar na PataCerta')
  })
})

test.describe('i18n PT/EN — páginas legais @prod-safe', () => {
  const DISCLAIMER =
    'This is a courtesy translation. In case of any discrepancy, the Portuguese version prevails.'

  const cases: Array<{
    path: string
    ptHref: string
    heading: string
    forbidden: string[]
  }> = [
    {
      path: '/en/faq',
      ptHref: '/perguntas-frequentes',
      heading: 'Frequently Asked Questions',
      forbidden: ['Perguntas Frequentes', 'Perguntas frequentes', 'Respostas às'],
    },
    {
      path: '/en/terms',
      ptHref: '/termos',
      heading: 'Terms and Conditions',
      forbidden: ['Termos e Condições', 'Termos de Utilização'],
    },
    {
      path: '/en/privacy',
      ptHref: '/politica-privacidade',
      heading: 'Privacy Policy',
      forbidden: ['Política de Privacidade', 'Responsável pelo tratamento'],
    },
    {
      path: '/en/payment-terms',
      ptHref: '/termos-pagamento',
      heading: 'Payment Terms — Featured Slots in the Simulator',
      forbidden: ['Termos de Pagamento', 'Destaques no Simulador'],
    },
  ]

  for (const c of cases) {
    test(`${c.path}: texto EN com aviso de cortesia e link para a versão PT`, async ({ page }) => {
      await page.goto(c.path)
      await expect(page.locator('html')).toHaveAttribute('lang', 'en')
      await waitForMain(page)

      await expect(page.locator('main h1')).toContainText(c.heading)

      const notice = page.locator('[data-testid="legal-translation-notice"]')
      await expect(notice).toBeVisible()
      await expect(notice).toContainText(DISCLAIMER)
      const ptLink = notice.locator(`a[href="${c.ptHref}"]`)
      await expect(ptLink).toBeVisible()
      await expect(ptLink).toHaveAttribute('hreflang', 'pt-PT')

      await assertNoPortugueseUI(page, c.forbidden)

      const crumb = page.getByRole('navigation', { name: 'Breadcrumb' })
      await expect(crumb).toContainText('Home')

      // head EN: canonical /en, hreflang PT⇄EN, og:locale en_GB.
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
      expect(canonical).toMatch(new RegExp(`${c.path}$`))
      const alternates = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((els) =>
          Object.fromEntries(
            els.map((el) => [el.getAttribute('hreflang'), el.getAttribute('href')]),
          ),
        )
      expect(alternates.en).toMatch(new RegExp(`${c.path}$`))
      expect(alternates['pt-PT']).toMatch(new RegExp(`${c.ptHref}$`))
    })
  }

  test('/en/faq: JSON-LD FAQPage em EN', async ({ page }) => {
    await page.goto('/en/faq')
    await waitForMain(page)
    const jsonLd = await pagePageJsonLd(page)
    expect(jsonLd).toContain('"inLanguage":"en"')
    expect(jsonLd).toContain('"@type":"FAQPage"')
    expect(jsonLd).toContain('What is PataCerta?')
  })

  test('PT: páginas legais continuam em português e sem aviso de cortesia', async ({ page }) => {
    for (const [path, heading] of [
      ['/termos', 'Termos e Condições'],
      ['/politica-privacidade', 'Política de Privacidade'],
      ['/termos-pagamento', 'Termos de Pagamento'],
      ['/perguntas-frequentes', 'Perguntas Frequentes'],
    ] as const) {
      await page.goto(path)
      await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT')
      await waitForMain(page)
      await expect(page.locator('main h1')).toContainText(heading)
      await expect(page.locator('[data-testid="legal-translation-notice"]')).toHaveCount(0)
    }
  })
})
