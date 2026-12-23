/**
 * Blog público — `/blog` (índice) e `/blog/:slug` (artigo) — @prod-safe.
 *
 * Cobre o que o card PATA-BLOG-1 promete ao utilizador e aos motores de
 * busca: listagem com cards acessiveis, navegacao para o artigo, metadados
 * (title/canonical/OG), JSON-LD `BlogPosting` valido, estado "nao
 * encontrado" com volta ao indice, links de navegacao (navbar + footer),
 * ausencia de overflow a 390px e a11y basica. So' leitura — seguro contra
 * producao.
 */

import { test, expect, type Page } from '../fixtures/test'
import { EXPECTED_PUBLIC_URL } from '../fixtures/env'
import { dismissConsentBanner } from '../fixtures/auth'

const HEAD_TIMEOUT = 20_000

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** `usePageMeta` acrescenta " — PataCerta" quando o título não o menciona. */
function expectedDocTitle(title: string): string {
  return title.includes('PataCerta') ? title : `${title} — PataCerta`
}

/**
 * Lê e faz `JSON.parse` de todos os blocos JSON-LD geridos pela página.
 * `usePageMeta` emite um objecto único ou um array (quando há vários nós);
 * o `expect.poll` espera que o efeito tenha corrido (o script nasce vazio).
 */
async function readPageJsonLdBlocks(page: Page): Promise<Record<string, unknown>[]> {
  const scripts = page.locator('script[type="application/ld+json"][data-managed="patacerta-page"]')
  await expect(scripts.first()).toBeAttached({ timeout: HEAD_TIMEOUT })
  await expect
    .poll(async () => (await scripts.first().textContent())?.trim().length ?? 0, {
      timeout: HEAD_TIMEOUT,
      message: 'o bloco JSON-LD da página ficou vazio',
    })
    .toBeGreaterThan(2)

  const blocks: Record<string, unknown>[] = []
  for (const raw of await scripts.allTextContents()) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    const parsed = JSON.parse(trimmed) as Record<string, unknown> | Record<string, unknown>[]
    if (Array.isArray(parsed)) blocks.push(...parsed)
    else blocks.push(parsed)
  }
  return blocks
}

async function expectNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
    innerWidth: window.innerWidth,
  }))
  expect(
    metrics.scrollWidth,
    `${label}: overflow horizontal (scrollWidth ${metrics.scrollWidth} > innerWidth ${metrics.innerWidth})`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1)
}

test.describe('Blog público @prod-safe', () => {
  test('índice /blog mostra h1, cards e JSON-LD de Blog + breadcrumbs', async ({ page }) => {
    await page.goto('/blog')

    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(h1).toContainText(/Blog\s+PataCerta/i)

    const cards = page.locator('[data-testid="blog-card"]')
    await expect(cards.first()).toBeVisible({ timeout: HEAD_TIMEOUT })
    expect(await cards.count()).toBeGreaterThanOrEqual(1)

    const first = cards.first()
    await expect(first.locator('[data-testid="blog-card-link"]')).toBeVisible()
    await expect(first.locator('time')).toBeVisible()
    await expect(first.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/)
    await expect(first.getByText(/min de leitura/i)).toBeVisible()

    await expect.poll(() => page.title(), { timeout: HEAD_TIMEOUT }).toBe('Blog — PataCerta')

    const blocks = await readPageJsonLdBlocks(page)
    const blog = blocks.find((b) => b['@type'] === 'Blog')
    expect(blog, 'JSON-LD Blog em falta no índice').toBeTruthy()
    expect(blog!.name).toBe('Blog PataCerta')
    expect(Array.isArray(blog!.blogPost)).toBe(true)
    expect((blog!.blogPost as unknown[]).length).toBeGreaterThanOrEqual(1)

    const breadcrumb = blocks.find((b) => b['@type'] === 'BreadcrumbList')
    expect(breadcrumb, 'BreadcrumbList em falta no índice').toBeTruthy()
    const crumbs = breadcrumb!.itemListElement as Array<{ name: string; item: string }>
    expect(crumbs.map((c) => c.name)).toEqual(['Início', 'Blog'])
    if (EXPECTED_PUBLIC_URL) {
      expect(crumbs[1]!.item).toBe(`${EXPECTED_PUBLIC_URL}/blog`)
    }
  })

  test('clicar no primeiro card abre o artigo (URL, h1 e conteúdo)', async ({ page }) => {
    await page.goto('/blog')

    const link = page.locator('[data-testid="blog-card-link"]').first()
    await expect(link).toBeVisible({ timeout: HEAD_TIMEOUT })
    const href = await link.getAttribute('href')
    expect(href, 'card sem href de artigo').toMatch(/^\/blog\/[a-z0-9-]+$/)
    const cardTitle = (await link.innerText()).trim()

    await link.click()
    await expect(page).toHaveURL(new RegExp(`${escapeRegExp(href!)}$`))

    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toHaveText(cardTitle, { timeout: HEAD_TIMEOUT })

    const content = page.locator('[data-testid="blog-post-content"]')
    await expect(content).toBeVisible({ timeout: HEAD_TIMEOUT })
    const text = (await content.innerText()).trim()
    expect(text.length, 'conteúdo do artigo vazio').toBeGreaterThan(100)
  })

  test('goto direto ao artigo: title, canonical, OG e JSON-LD BlogPosting válido', async ({
    page,
  }) => {
    // Descobre um slug válido a partir do índice (não hard-code de conteúdo).
    await page.goto('/blog')
    const firstLink = page.locator('[data-testid="blog-card-link"]').first()
    await expect(firstLink).toBeVisible({ timeout: HEAD_TIMEOUT })
    const href = (await firstLink.getAttribute('href'))!
    const slug = href.split('/').pop()!

    await page.goto(`/blog/${slug}`)

    const h1 = page.getByRole('heading', { level: 1 })
    await expect(h1).toBeVisible({ timeout: HEAD_TIMEOUT })
    const articleTitle = (await h1.innerText()).trim()
    expect(articleTitle.length).toBeGreaterThan(0)

    const expectedTitle = expectedDocTitle(articleTitle)
    await expect
      .poll(() => page.title(), {
        timeout: HEAD_TIMEOUT,
        message: `título não ficou '${expectedTitle}'`,
      })
      .toBe(expectedTitle)

    const canonical = page.locator('link[rel="canonical"]').first()
    if (EXPECTED_PUBLIC_URL) {
      await expect
        .poll(() => canonical.getAttribute('href'), { timeout: HEAD_TIMEOUT })
        .toBe(`${EXPECTED_PUBLIC_URL}/blog/${slug}`)
    } else {
      await expect
        .poll(() => canonical.getAttribute('href'), { timeout: HEAD_TIMEOUT })
        .toMatch(new RegExp(`/blog/${escapeRegExp(slug)}$`))
    }

    await expect
      .poll(() => page.locator('meta[property="og:type"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe('article')
    await expect
      .poll(() => page.locator('meta[property="og:title"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe(expectedTitle)
    await expect
      .poll(() => page.locator('meta[property="og:url"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toBe(await canonical.getAttribute('href'))
    const description =
      (await page.locator('meta[name="description"]').first().getAttribute('content')) ?? ''
    expect(description.length, 'meta description demasiado curta').toBeGreaterThan(20)

    const blocks = await readPageJsonLdBlocks(page)
    const posting = blocks.find((b) => b['@type'] === 'BlogPosting')
    expect(posting, 'JSON-LD BlogPosting em falta no artigo').toBeTruthy()

    expect(posting!.headline).toBe(articleTitle)
    expect(String(posting!.description ?? '').length).toBeGreaterThan(10)
    expect(String(posting!.datePublished)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(String(posting!.dateModified)).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const author = posting!.author as Record<string, unknown>
    expect(['Person', 'Organization']).toContain(author['@type'])
    expect(typeof author.name).toBe('string')

    const publisher = posting!.publisher as Record<string, unknown>
    expect(publisher['@type']).toBe('Organization')
    expect(publisher.name).toBe('PataCerta')

    const mainEntity = posting!.mainEntityOfPage as Record<string, unknown>
    expect(mainEntity['@type']).toBe('WebPage')
    expect(String(mainEntity['@id'])).toMatch(new RegExp(`/blog/${escapeRegExp(slug)}$`))

    if (EXPECTED_PUBLIC_URL) {
      expect(String(posting!.url)).toMatch(
        new RegExp(`^${escapeRegExp(EXPECTED_PUBLIC_URL)}/blog/`),
      )
    }

    const breadcrumb = blocks.find((b) => b['@type'] === 'BreadcrumbList')
    expect(breadcrumb, 'BreadcrumbList em falta no artigo').toBeTruthy()
    const crumbs = breadcrumb!.itemListElement as Array<{ name: string }>
    expect(crumbs.map((c) => c.name)).toEqual(['Início', 'Blog', articleTitle])
  })

  test('slug inexistente mostra estado "não encontrado" com link para /blog', async ({ page }) => {
    await page.goto('/blog/artigo-que-nao-existe-xyz')

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Artigo não encontrado/i, {
      timeout: HEAD_TIMEOUT,
    })
    const back = page.getByRole('link', { name: /Voltar ao blog/i })
    await expect(back).toBeVisible()
    await expect(back).toHaveAttribute('href', '/blog')

    await back.click()
    await expect(page).toHaveURL(/\/blog$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Blog/i, {
      timeout: HEAD_TIMEOUT,
    })
  })

  test('link "Blog" no footer (sublinhado) e na navbar', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('footer')).toBeVisible({ timeout: HEAD_TIMEOUT })

    const footerLink = page.locator('footer a[href="/blog"]')
    await expect(footerLink).toBeVisible()
    await expect(footerLink).toHaveText('Blog')
    await expect(footerLink).toHaveCSS('text-decoration-line', 'underline')

    const navLink = page.locator('header a[href="/blog"]:visible')
    await expect(navLink).toHaveCount(1)
    await navLink.click()
    await expect(page).toHaveURL(/\/blog$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Blog/i, {
      timeout: HEAD_TIMEOUT,
    })
  })

  test('mobile 390px: sem overflow em /blog e no artigo, link Blog no menu', async ({ page }) => {
    await dismissConsentBanner(page)
    await page.setViewportSize({ width: 390, height: 844 })

    await page.goto('/blog')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(page.locator('[data-testid="blog-card"]').first()).toBeVisible()
    await expectNoHorizontalOverflow(page, '/blog (390px)')

    await page.getByRole('button', { name: /Abrir menu/i }).click()
    const mobileBlogLink = page.locator('header a[href="/blog"]:visible')
    await expect(mobileBlogLink).toBeVisible()
    await expect(mobileBlogLink).toHaveText('Blog')

    const href = (await page
      .locator('[data-testid="blog-card-link"]')
      .first()
      .getAttribute('href'))!
    await page.goto(href)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expectNoHorizontalOverflow(page, `${href} (390px)`)
  })

  test('a11y básica em /blog e no artigo', async ({ page }) => {
    async function assertA11y(path: string): Promise<void> {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: HEAD_TIMEOUT })

      expect(await page.locator('html').getAttribute('lang')).toMatch(/^pt(-PT)?$/i)
      expect(await page.locator('main').count(), `main duplicado ou ausente em ${path}`).toBe(1)

      const h1s = await page.locator('h1').allTextContents()
      expect(h1s.length, `h1 duplicado em ${path}`).toBe(1)
      expect(h1s[0]!.trim().length).toBeGreaterThan(0)

      const imgsWithoutAlt = await page.evaluate(
        () =>
          [...document.querySelectorAll('img')].filter((img) => !img.hasAttribute('alt')).length,
      )
      expect(imgsWithoutAlt, `img sem alt em ${path}`).toBe(0)
    }

    await assertA11y('/blog')
    const href = (await page
      .locator('[data-testid="blog-card-link"]')
      .first()
      .getAttribute('href'))!
    await assertA11y(href)
  })
})
