/**
 * Landings SEO serviço × localização — @prod-safe (read-only).
 *
 * Cobre as páginas programáticas `/servicos/<categoria>/<distrito>[/<municipio>]`:
 *  - H1 "<Categoria> em <Local>", breadcrumb Início › Serviços › Categoria › Local;
 *  - grelha de cards reais (serviços ACTIVE dessa categoria/localização);
 *  - canonical / title / description / og:url coerentes com o ambiente;
 *  - JSON-LD `BreadcrumbList` + `ItemList` parseáveis e com URLs absolutas;
 *  - estado vazio útil + `noindex` numa combinação sem serviços;
 *  - 404 para categoria/local desconhecidos;
 *  - link no detalhe do serviço para a landing correspondente;
 *  - sitemap só anuncia a landing de combinações com serviços;
 *  - 390px sem overflow horizontal.
 *
 * As combinações são descobertas pela própria API (`caps` + `/api/services`)
 * para o spec não depender de seeds específicas: em stage há dados demo, em
 * produção há dados reais. Sem serviços no alvo → skip com razão explícita.
 */

import { test, expect, type APIRequestContext, type Page } from '../fixtures/test'
import { API_BASE_URL } from '../fixtures/demo-data'
import { EXPECTED_PUBLIC_URL, seedSkipReason } from '../fixtures/env'
import { dismissConsentBanner } from '../fixtures/auth'
import { serviceLandingPath, slugify } from '@patacerta/shared'

interface ApiService {
  id: number
  slug: string | null
  title: string
  category: { id: number; nameSlug: string; namePt: string }
  district: { id: number; namePt: string }
  municipality: { id: number; namePt: string }
}

interface ApiCategory {
  id: number
  nameSlug: string
  namePt: string
}

interface ApiDistrict {
  id: number
  namePt: string
}

const HEAD_TIMEOUT = 20_000

async function apiGet<T>(request: APIRequestContext, path: string): Promise<T> {
  const res = await request.get(`${API_BASE_URL}${path}`)
  if (!res.ok()) throw new Error(`GET ${path} falhou: ${res.status()}`)
  return (await res.json()) as T
}

async function fetchServices(request: APIRequestContext): Promise<ApiService[]> {
  const json = await apiGet<{ data?: ApiService[] }>(request, '/services?limit=100')
  return json.data ?? []
}

function servicePath(s: ApiService): string {
  return serviceLandingPath(
    s.category.nameSlug,
    slugify(s.district.namePt),
    slugify(s.municipality.namePt),
  )
}

function districtPath(s: ApiService): string {
  return serviceLandingPath(s.category.nameSlug, slugify(s.district.namePt))
}

async function waitForLandingHead(page: Page, expectedTitle: string): Promise<void> {
  await expect.poll(() => page.title(), { timeout: HEAD_TIMEOUT }).toBe(expectedTitle)
}

async function pageJsonLdBlocks(page: Page): Promise<Array<Record<string, unknown>>> {
  const scripts = page.locator('script[type="application/ld+json"][data-managed="patacerta-page"]')
  await expect(scripts.first()).toBeAttached({ timeout: HEAD_TIMEOUT })
  await expect
    .poll(async () => (await scripts.first().textContent())?.trim().length ?? 0, {
      timeout: HEAD_TIMEOUT,
    })
    .toBeGreaterThan(0)
  const raw = (await scripts.first().textContent())?.trim() ?? ''
  const parsed = JSON.parse(raw) as Record<string, unknown> | Array<Record<string, unknown>>
  return Array.isArray(parsed) ? parsed : [parsed]
}

test.describe('Landings SEO serviço × localização @prod-safe', () => {
  test.beforeEach(async ({ page }) => {
    await dismissConsentBanner(page)
  })

  test('landing de distrito e município: H1, breadcrumb, cards, canonical, meta e JSON-LD', async ({
    page,
    request,
    caps,
  }) => {
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    const services = await fetchServices(request)
    const sample = services.find((s) => s.municipality && s.district && s.category)
    expect(sample, 'lista de serviços sem categoria/localização').toBeTruthy()
    const s = sample!

    const munPath = servicePath(s)
    const distPath = districtPath(s)

    // ── Landing de município ───────────────────────────────────────────
    // SEO-07: o heading do município distingue-se do distrito homónimo.
    const munHeading = `${s.category.namePt} em ${s.municipality.namePt} (concelho)`
    const munCrumb = `${s.municipality.namePt} (concelho)`
    await page.goto(munPath)
    await expect(page.getByTestId('landing-title')).toHaveText(munHeading, {
      timeout: HEAD_TIMEOUT,
    })
    await expect(page.locator('h1')).toContainText(munHeading)
    await waitForLandingHead(page, `${munHeading} — PataCerta`)

    // Breadcrumb: Início › Serviços › <Categoria> › <Local>
    const nav = page.getByRole('navigation', { name: 'Caminho de navegação' })
    await expect(nav).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(nav.locator('ol > li')).toHaveCount(4)
    await expect(nav.locator('ol > li').nth(0)).toContainText('Início')
    await expect(nav.locator('ol > li').nth(0).getByRole('link')).toHaveAttribute('href', '/')
    await expect(nav.locator('ol > li').nth(1)).toContainText('Serviços')
    await expect(nav.locator('ol > li').nth(2)).toContainText(s.category.namePt)
    await expect(nav.locator('ol > li').nth(3)).toContainText(s.municipality.namePt)
    await expect(nav.locator('ol > li').nth(3).locator('[aria-current="page"]')).toBeVisible()

    // Cards reais (≥1) com título e link para o detalhe.
    const cards = page.getByTestId('service-landing-card')
    await expect(cards.first()).toBeVisible({ timeout: HEAD_TIMEOUT })
    expect(await cards.count()).toBeGreaterThanOrEqual(1)
    await expect(cards.first().locator('h2')).not.toBeEmpty()
    await expect(cards.first().locator('a[href^="/servicos/"]')).toBeVisible()

    // Meta / canonical.
    if (EXPECTED_PUBLIC_URL) {
      const expectedCanonical = `${EXPECTED_PUBLIC_URL}${munPath}`
      await expect
        .poll(() => page.locator('link[rel="canonical"]').first().getAttribute('href'), {
          timeout: HEAD_TIMEOUT,
        })
        .toBe(expectedCanonical)
      await expect
        .poll(() => page.locator('meta[property="og:url"]').first().getAttribute('content'), {
          timeout: HEAD_TIMEOUT,
        })
        .toBe(expectedCanonical)
    }
    const description =
      (await page.locator('meta[name="description"]').first().getAttribute('content')) ?? ''
    expect(description.length).toBeGreaterThanOrEqual(40)
    expect(description.length).toBeLessThanOrEqual(300)
    const robots = (await page.locator('meta[name="robots"]').first().getAttribute('content')) ?? ''
    expect(robots).not.toContain('noindex')

    // JSON-LD: BreadcrumbList + ItemList.
    const blocks = await pageJsonLdBlocks(page)
    for (const block of blocks) {
      expect(block['@context']).toBe('https://schema.org')
    }
    const breadcrumb = blocks.find((b) => b['@type'] === 'BreadcrumbList')
    expect(breadcrumb, 'BreadcrumbList em falta na landing').toBeTruthy()
    const crumbItems = breadcrumb!.itemListElement as Array<{
      position: number
      name: string
      item: string
    }>
    expect(crumbItems).toHaveLength(4)
    expect(crumbItems.map((c) => c.name)).toEqual([
      'Início',
      'Serviços',
      s.category.namePt,
      munCrumb,
    ])
    for (const item of crumbItems) {
      expect(item.item).toMatch(/^https?:\/\//)
      if (EXPECTED_PUBLIC_URL) expect(item.item.startsWith(EXPECTED_PUBLIC_URL)).toBe(true)
    }

    const itemList = blocks.find((b) => b['@type'] === 'ItemList')
    expect(itemList, 'ItemList em falta na landing').toBeTruthy()
    expect(Number(itemList!.numberOfItems)).toBeGreaterThanOrEqual(1)
    const listItems = itemList!.itemListElement as Array<{ name: string; url: string }>
    expect(listItems.length).toBe(Number(itemList!.numberOfItems))
    for (const item of listItems) {
      expect(item.url).toMatch(/^https?:\/\/.+\/servicos\/.+/)
    }

    // Links internos: voltar à pesquisa + outras localizações/categorias
    // quando a API as devolve (o spec não assume seeds concretas).
    await expect(page.getByTestId('back-to-search')).toHaveAttribute(
      'href',
      '/pesquisar?tipo=servicos',
    )
    const landingJson = await apiGet<{
      otherLocations: unknown[]
      otherCategories: unknown[]
    }>(
      request,
      `/services/landings/${encodeURIComponent(s.category.nameSlug)}/${slugify(s.district.namePt)}/${slugify(s.municipality.namePt)}`,
    )
    if (landingJson.otherLocations.length > 0) {
      const section = page.getByTestId('other-locations')
      await expect(section).toBeVisible()
      expect(await section.locator('a[href^="/servicos/"]').count()).toBeGreaterThanOrEqual(1)
    }
    if (landingJson.otherCategories.length > 0) {
      const section = page.getByTestId('other-categories')
      await expect(section).toBeVisible()
      expect(await section.locator('a[href^="/servicos/"]').count()).toBeGreaterThanOrEqual(1)
    }

    // ── Landing de distrito (mesma categoria) ──────────────────────────
    const distHeading = `${s.category.namePt} no distrito de ${s.district.namePt}`
    await page.goto(distPath)
    await expect(page.getByTestId('landing-title')).toHaveText(distHeading, {
      timeout: HEAD_TIMEOUT,
    })
    await waitForLandingHead(page, `${distHeading} — PataCerta`)
    await expect(page.getByTestId('service-landing-card').first()).toBeVisible({
      timeout: HEAD_TIMEOUT,
    })
    if (EXPECTED_PUBLIC_URL) {
      await expect
        .poll(() => page.locator('link[rel="canonical"]').first().getAttribute('href'), {
          timeout: HEAD_TIMEOUT,
        })
        .toBe(`${EXPECTED_PUBLIC_URL}${distPath}`)
    }
  })

  test('combinação sem serviços mostra estado vazio útil e noindex', async ({
    page,
    request,
    caps,
  }) => {
    const [categories, districts, services] = await Promise.all([
      apiGet<ApiCategory[]>(request, '/services/categories'),
      apiGet<ApiDistrict[]>(request, '/search/districts'),
      fetchServices(request),
    ])
    const occupied = new Set(
      services.map((s) => `${s.category.nameSlug}|${slugify(s.district.namePt)}`),
    )
    let category: ApiCategory | null = null
    let district: ApiDistrict | null = null
    outer: for (const c of categories) {
      for (const d of districts) {
        if (!occupied.has(`${c.nameSlug}|${slugify(d.namePt)}`)) {
          category = c
          district = d
          break outer
        }
      }
    }
    test.skip(
      !category || !district,
      `Sem combinação categoria × distrito vazia em '${caps.env}' (todas têm serviços).`,
    )
    const path = serviceLandingPath(category!.nameSlug, slugify(district!.namePt))

    await page.goto(path)
    await expect(page.getByTestId('landing-empty')).toBeVisible({ timeout: HEAD_TIMEOUT })

    const heading = `${category!.namePt} no distrito de ${district!.namePt}`
    await expect(page.getByTestId('landing-title')).toHaveText(heading, { timeout: HEAD_TIMEOUT })
    await expect(
      page.getByRole('heading', {
        level: 2,
        name: new RegExp(`Ainda não há .+ em ${district!.namePt}`, 'i'),
      }),
    ).toBeVisible()
    // O footer também tem um link "Oferecer serviços" — ancorar no empty
    // state evita a strict mode violation entre os dois.
    const empty = page.getByTestId('landing-empty')
    await expect(empty.getByRole('link', { name: 'Pesquisar noutro local' })).toBeVisible()
    await expect(empty.getByRole('link', { name: 'Oferecer serviços' })).toBeVisible()
    await expect(page.getByTestId('service-landing-card')).toHaveCount(0)

    // `noindex` obrigatório em páginas vazias (nunca indexar soft-404).
    await expect
      .poll(() => page.locator('meta[name="robots"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toContain('noindex')
  })

  test('categoria e localização desconhecidos → 404 com link para a pesquisa', async ({ page }) => {
    const notFound = page.getByTestId('service-landing-not-found')

    await page.goto('/servicos/categoria-inexistente/lisboa')
    await expect(notFound).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(page.locator('h1')).toHaveText('Página não encontrada')
    await expect(page.getByRole('link', { name: 'Voltar a Pesquisar' })).toHaveAttribute(
      'href',
      '/pesquisar?tipo=servicos',
    )
    await expect
      .poll(() => page.locator('meta[name="robots"]').first().getAttribute('content'), {
        timeout: HEAD_TIMEOUT,
      })
      .toContain('noindex')

    await page.goto('/servicos/passeio/distrito-inexistente')
    await expect(notFound).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(page.locator('h1')).toHaveText('Página não encontrada')
  })

  test('detalhe do serviço liga para a landing da sua categoria e localização', async ({
    page,
    request,
    caps,
  }) => {
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    const services = await fetchServices(request)
    const s = services.find((x) => x.slug && x.municipality && x.district && x.category)
    expect(s, 'nenhum serviço com slug/localização').toBeTruthy()

    await page.goto(`/servicos/${s!.slug}`)
    await expect(page.locator('h1')).toContainText(s!.title, { timeout: HEAD_TIMEOUT })

    const link = page.getByTestId('service-landing-link')
    await expect(link).toBeVisible({ timeout: HEAD_TIMEOUT })
    await expect(link).toHaveAttribute('href', servicePath(s!))
    await link.click()
    await expect(page).toHaveURL(new RegExp(`${servicePath(s!).replace(/\//g, '\\/')}$`), {
      timeout: HEAD_TIMEOUT,
    })
    await expect(page.getByTestId('landing-title')).toContainText(
      `${s!.category.namePt} em ${s!.municipality.namePt}`,
      { timeout: HEAD_TIMEOUT },
    )
  })

  test('sitemap inclui landings de combinações com serviços (só alvos remotos)', async ({
    request,
    caps,
  }) => {
    test.skip(!EXPECTED_PUBLIC_URL, 'Alvo local (vite preview não serve /sitemap.xml da API)')
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    const services = await fetchServices(request)
    const s = services.find((x) => x.municipality && x.district && x.category)!
    const expectedLoc = `${EXPECTED_PUBLIC_URL}${servicePath(s)}`

    const res = await request.get(`${EXPECTED_PUBLIC_URL}/sitemap.xml`)
    expect(res.status()).toBe(200)
    const xml = await res.text()
    expect(xml).toContain('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"')
    expect(xml, `sitemap sem a landing ${expectedLoc}`).toContain(`<loc>${expectedLoc}</loc>`)
    expect(xml).toContain(`<loc>${EXPECTED_PUBLIC_URL}${districtPath(s)}</loc>`)
  })

  test('landing sem overflow horizontal a 390px e 1440px', async ({ page, request, caps }) => {
    test.skip(!caps.hasServices, seedSkipReason(caps, 'serviços publicados'))
    const services = await fetchServices(request)
    const s = services.find((x) => x.municipality && x.district && x.category)!
    const path = servicePath(s)

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(viewport)
      await page.goto(path)
      await expect(page.getByTestId('landing-title')).toBeVisible({ timeout: HEAD_TIMEOUT })
      await expect(page.getByTestId('service-landing-card').first()).toBeVisible({
        timeout: HEAD_TIMEOUT,
      })
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      expect(
        overflow.scrollWidth,
        `overflow horizontal em ${viewport.width}px: ${overflow.scrollWidth} > ${overflow.innerWidth}`,
      ).toBeLessThanOrEqual(overflow.innerWidth + 1)
    }
  })
})
