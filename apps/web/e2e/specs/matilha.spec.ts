/**
 * "A minha matilha" — registo de cães do utilizador (Fase 1).
 *
 * @prod-safe (leitura): contrato de auth do endpoint + tab `?tab=matilha` no
 * dashboard. Os testes de escrita NÃO levam `@destructive` de propósito — são
 * limpos no fim e correm no gate de stage (E2E_SKIP_DESTRUCTIVE=1). Cada teste
 * de escrita limpa os cães do utilizador demo antes de começar (para o limite
 * dos 5 ser repetível) e usa `test.skip(!caps.hasDemoClient, …)` para não
 * falhar em produção, onde as contas demo não existem.
 *
 * A UI é exercida com browser real (adicionar/editar/privado/remover); o
 * contrato da API (401, limite atómico, 404 em cão alheio) é validado por
 * chamadas directas. O servidor é a fonte de verdade do limite de 5.
 */

import { test, expect, type Page } from '../fixtures/test'
import type { ConsoleMessage, Response } from '@playwright/test'
import { loginViaApi, dismissConsentBanner } from '../fixtures/auth'
import { API_BASE_URL, DEMO_CLIENT_EMAILS, DEMO_PASSWORD } from '../fixtures/demo-data'
import { seedSkipReason } from '../fixtures/env'

const CLIENT_EMAIL = DEMO_CLIENT_EMAILS[1]!
const OTHER_CLIENT_EMAIL = DEMO_CLIENT_EMAILS[2]!

const DUMMY_BREED_ID = 1

/** 1x1 PNG válido (magic bytes PNG; sharp re-encodifica para JPEG 512x512). */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

interface PetApi {
  id: number
  name: string
  breedId: number
  birthDate: string | null
  sex: string
  isNeutered: boolean | null
  photoUrl: string | null
  isPublic: boolean
  breed: { id: number; namePt: string }
}

interface PetsListResponse {
  data: PetApi[]
  limit: number
}

function authHeaders(token: string): Record<string, string> {
  return { 'X-Access-Token': token }
}

async function getPets(page: Page, token: string): Promise<PetsListResponse> {
  const res = await page.context().request.get(`${API_BASE_URL}/pets`, {
    headers: authHeaders(token),
  })
  expect(res.ok(), `GET /pets falhou: ${res.status()} ${await res.text()}`).toBe(true)
  return (await res.json()) as PetsListResponse
}

/** Remove todos os cães do utilizador demo — garante estado inicial repetível. */
async function clearPets(page: Page, token: string): Promise<void> {
  const { data } = await getPets(page, token)
  for (const pet of data) {
    const res = await page.context().request.delete(`${API_BASE_URL}/pets/${pet.id}`, {
      headers: authHeaders(token),
    })
    expect([204, 404]).toContain(res.status())
  }
}

async function createPetViaApi(
  page: Page,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<PetApi> {
  const res = await page.context().request.post(`${API_BASE_URL}/pets`, {
    headers: authHeaders(token),
    data: {
      name: 'Cão de teste',
      breedId: DUMMY_BREED_ID,
      sex: 'UNKNOWN',
      isPublic: true,
      ...overrides,
    },
  })
  expect(res.status(), `POST /pets falhou: ${await res.text()}`).toBe(201)
  return (await res.json()) as PetApi
}

/** Abre a tab "A minha matilha" com sessão do utilizador demo. */
async function openMatilha(page: Page): Promise<string> {
  // O mount do AuthContext dispara `POST /api/auth/refresh` (rotação atómica
  // do cookie). Navegar a meio desse pedido aborta-o DEPOIS de o servidor já
  // ter rotacionado o token: o refresh seguinte é lido como reutilização e a
  // cadeia é revogada → a app cai em /entrar e a tab nunca aparece.
  // (Trace do flaky em stage: refresh -> -1 [abortado], goto, refresh -> 401.)
  // Esperar pela resposta do refresh antes de navegar elimina a corrida.
  let refreshDone!: () => void
  const refresh = new Promise<void>((resolve) => {
    refreshDone = resolve
  })
  const onResponse = (res: Response) => {
    if (res.url().includes('/api/auth/refresh') && res.request().method() === 'POST') refreshDone()
  }
  page.on('response', onResponse)

  let accessToken: string
  try {
    const login = await loginViaApi(page.context().request, page, CLIENT_EMAIL)
    accessToken = login.accessToken
    // Fallback curto: se o refresh não disparar, não bloquear o teste.
    await Promise.race([refresh, page.waitForTimeout(5_000)])
  } finally {
    page.off('response', onResponse)
  }

  await page.goto('/area-pessoal?tab=matilha')
  await expect(page.getByRole('heading', { name: 'A minha matilha' })).toBeVisible({
    timeout: 30_000,
  })
  return accessToken
}

test.describe('"A minha matilha" — contrato da API @prod-safe', () => {
  test('GET /api/pets sem auth → 401', async ({ request }) => {
    const res = await request.get(`${API_BASE_URL}/pets`)
    expect(res.status()).toBe(401)
  })

  test('POST /api/pets sem auth → 401', async ({ request }) => {
    const res = await request.post(`${API_BASE_URL}/pets`, {
      data: { name: 'X', breedId: 1 },
    })
    expect(res.status()).toBe(401)
  })

  test('GET /api/pets com sessão demo devolve { data, limit: 5 }', async ({
    page,
    request,
    caps,
  }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    const { accessToken } = await loginViaApi(request, page, CLIENT_EMAIL)

    const body = await getPets(page, accessToken)
    expect(body.limit).toBe(5)
    expect(Array.isArray(body.data)).toBe(true)
    expect(body.data.length).toBeLessThanOrEqual(5)
    for (const pet of body.data) {
      expect(pet).toHaveProperty('isPublic')
      expect(pet).toHaveProperty('breed')
      expect(pet.breed).toHaveProperty('namePt')
    }
  })
})

test.describe('"A minha matilha" — tab no dashboard @prod-safe', () => {
  test('tab "A minha matilha" aparece para o utilizador demo e ?tab=matilha abre-a', async ({
    page,
    request,
    caps,
  }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)
    await loginViaApi(request, page, CLIENT_EMAIL)

    await page.goto('/area-pessoal?tab=matilha')
    await expect(page.getByRole('heading', { name: 'Área pessoal', level: 1 })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByRole('tab', { name: /^A minha matilha/ }).first()).toHaveAttribute(
      'aria-selected',
      'true',
      { timeout: 20_000 },
    )
    await expect(page.getByRole('heading', { name: 'A minha matilha' })).toBeVisible({
      timeout: 20_000,
    })
    // A page menciona o limite de 5 (contador N de 5).
    await expect(page.getByTestId('pets-counter')).toHaveText(/\d+ de 5/)
  })
})

test.describe('"A minha matilha" — CRUD no dashboard', () => {
  // Serial: o limite dos 5 cães é estado partilhado da conta demo; testes em
  // paralelo dentro do ficheiro veriam cães uns dos outros.
  test.describe.configure({ mode: 'serial' })

  test('adicionar cão pela UI fica público por omissão', async ({ page, caps }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)
    const token = await openMatilha(page)
    await clearPets(page, token)

    try {
      // Catálogo de raças para escolher uma opção real.
      const breedsRes = await page.context().request.get(`${API_BASE_URL}/breeds`)
      expect(breedsRes.ok()).toBe(true)
      const breeds = (await breedsRes.json()) as Array<{ id: number; namePt: string }>
      expect(breeds.length).toBeGreaterThan(0)
      const breed = breeds[0]

      await page.goto('/area-pessoal?tab=matilha')
      await expect(page.getByText('A sua matilha ainda está vazia')).toBeVisible({
        timeout: 20_000,
      })

      // CTA do empty state abre o modal.
      await page.getByRole('button', { name: 'Adicionar cão' }).last().click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()

      await dialog.getByLabel(/^Nome/).fill('Bolinha')
      await dialog.getByLabel(/^Raça/).selectOption({ label: breed.namePt })
      await dialog.getByLabel('Data de nascimento').fill('2024-05-10')
      await dialog.getByLabel('Sexo').selectOption('FEMALE')
      await dialog.getByRole('checkbox', { name: 'Castrado', exact: true }).check()

      // "Mostrar publicamente" ligado por omissão.
      await expect(dialog.getByRole('checkbox', { name: /Mostrar publicamente/ })).toBeChecked()

      await dialog.getByRole('button', { name: 'Adicionar cão' }).click()
      await expect(dialog).toBeHidden({ timeout: 20_000 })

      // Card novo visível com nome, raça, idade e badge Público.
      const card = page.getByTestId('pet-card').first()
      await expect(card).toBeVisible({ timeout: 20_000 })
      await expect(card).toContainText('Bolinha')
      await expect(card).toContainText(breed.namePt)
      await expect(card).toContainText('Público')
      await expect(card).toContainText('Fêmea')
      await expect(card).toContainText('Castrado')
      await expect(card).toContainText(/\d+ anos/)
      // Sem fotografia → empty state editorial (nunca um <img> partido).
      await expect(card.getByTestId('image-fallback')).toBeVisible()

      // Confirmar via API: isPublic true por omissão.
      const { data } = await getPets(page, token)
      expect(data).toHaveLength(1)
      expect(data[0]).toMatchObject({ name: 'Bolinha', isPublic: true, sex: 'FEMALE' })
      expect(data[0].breed.namePt).toBe(breed.namePt)
      expect(data[0].photoUrl).toBeNull()
    } finally {
      await clearPets(page, token)
    }
  })

  test('fotografia do cão: carregar e remover pela UI', async ({ page, caps }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)
    const token = await openMatilha(page)
    await clearPets(page, token)

    try {
      const created = await createPetViaApi(page, token, { name: 'Fotogénico' })

      // O stack local do CI só tem Postgres (sem MinIO): sem storage o upload
      // de fotos devolve 5xx. Sondar primeiro e fazer skip explícito em vez de
      // deixar o teste falhar por infraestrutura (em stage/prod há MinIO).
      const uploadProbe = await page
        .context()
        .request.post(`${API_BASE_URL}/pets/${created.id}/photo`, {
          headers: authHeaders(token),
          multipart: { file: { name: 'probe.png', mimeType: 'image/png', buffer: PNG_1X1 } },
        })
      if (uploadProbe.status() !== 201) {
        test.skip(
          true,
          `Storage de ficheiros indisponível (POST /pets/:id/photo → ${uploadProbe.status()}) — sem MinIO não há upload de fotos`,
        )
      }
      // Limpar a sonda antes de exercitar a UI.
      await page.context().request.delete(`${API_BASE_URL}/pets/${created.id}/photo`, {
        headers: authHeaders(token),
      })

      await page.reload()
      const card = page.getByTestId('pet-card').first()
      await expect(card).toContainText('Fotogénico', { timeout: 20_000 })

      // Carregar a foto pela UI (modal em edição).
      await card.getByRole('button', { name: /Editar/ }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()

      // Consola recolhida durante a escolha do ficheiro. Em stage/prod a CSP
      // (`img-src 'self' data: https:`) bloqueia `blob:` — a pré-visualização
      // tem de mostrar a data URL e não pode gerar violação de CSP.
      const consoleMessages: string[] = []
      const onConsole = (msg: ConsoleMessage) => consoleMessages.push(msg.text())
      page.on('console', onConsole)
      try {
        await dialog.getByLabel('Fotografia do cão').setInputFiles({
          name: 'fotogenico.png',
          mimeType: 'image/png',
          buffer: PNG_1X1,
        })
        const preview = dialog.locator('img')
        await expect(preview).toBeVisible({ timeout: 20_000 })
        await expect(preview).toHaveAttribute('src', /^data:image\//)
        await expect
          .poll(() => preview.evaluate((el: HTMLImageElement) => el.naturalWidth), {
            timeout: 10_000,
          })
          .toBeGreaterThan(0)
        // NÃO pode aparecer o empty state "Sem fotografia" com a foto escolhida.
        await expect(dialog.getByTestId('image-fallback')).toHaveCount(0)
        expect(
          consoleMessages.filter((m) => /Content Security Policy/i.test(m)),
          `Violação de CSP ao pré-visualizar a foto:\n${consoleMessages.join('\n')}`,
        ).toEqual([])
      } finally {
        page.off('console', onConsole)
      }

      await dialog.getByRole('button', { name: 'Guardar alterações' }).click()
      await expect(dialog).toBeHidden({ timeout: 20_000 })

      // O card passa a mostrar a imagem servida pelo storage.
      const img = page.getByTestId('pet-card').first().locator('img')
      await expect(img).toBeVisible({ timeout: 20_000 })
      await expect(img).toHaveAttribute('src', /\/pets\//)

      let pets = await getPets(page, token)
      expect(pets.data[0].photoUrl).toBeTruthy()
      const uploadedUrl = pets.data[0].photoUrl

      // Remover a foto pela UI ("Sem fotografia" no modal).
      await page
        .getByTestId('pet-card')
        .first()
        .getByRole('button', { name: /Editar/ })
        .click()
      const dialog2 = page.getByRole('dialog')
      await expect(dialog2).toBeVisible()
      await dialog2.getByRole('button', { name: 'Sem fotografia', exact: true }).click()
      await dialog2.getByRole('button', { name: 'Guardar alterações' }).click()
      await expect(dialog2).toBeHidden({ timeout: 20_000 })

      await expect(page.getByTestId('pet-card').first().getByTestId('image-fallback')).toBeVisible({
        timeout: 20_000,
      })
      pets = await getPets(page, token)
      expect(pets.data[0].photoUrl).toBeNull()
      expect(pets.data[0].photoUrl).not.toBe(uploadedUrl)
    } finally {
      await clearPets(page, token)
    }
  })

  test('editar o cão pela UI actualiza nome e raça', async ({ page, caps }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)
    const token = await openMatilha(page)
    await clearPets(page, token)

    try {
      const created = await createPetViaApi(page, token, { name: 'Rex' })
      await page.reload()
      const card = page.getByTestId('pet-card').first()
      await expect(card).toContainText('Rex', { timeout: 20_000 })

      await card.getByRole('button', { name: /Editar/ }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await expect(dialog.getByLabel(/^Nome/)).toHaveValue('Rex')

      await dialog.getByLabel(/^Nome/).fill('Rex II')
      await dialog.getByLabel('Sexo').selectOption('MALE')
      await dialog.getByRole('button', { name: 'Guardar alterações' }).click()
      await expect(dialog).toBeHidden({ timeout: 20_000 })

      await expect(page.getByTestId('pet-card').first()).toContainText('Rex II', {
        timeout: 20_000,
      })
      await expect(page.getByTestId('pet-card').first()).toContainText('Macho')

      const { data } = await getPets(page, token)
      expect(data).toHaveLength(1)
      expect(data[0]).toMatchObject({ id: created.id, name: 'Rex II', sex: 'MALE' })
    } finally {
      await clearPets(page, token)
    }
  })

  test('marcar como privado persiste após recarregar', async ({ page, caps }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)
    const token = await openMatilha(page)
    await clearPets(page, token)

    try {
      await createPetViaApi(page, token, { name: 'Luna', isPublic: true })
      await page.reload()
      const card = page.getByTestId('pet-card').first()
      await expect(card).toContainText('Público', { timeout: 20_000 })

      await card.getByRole('button', { name: /Editar/ }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('checkbox', { name: /Mostrar publicamente/ })).toBeChecked()
      await dialog.getByRole('checkbox', { name: /Mostrar publicamente/ }).uncheck()
      await dialog.getByRole('button', { name: 'Guardar alterações' }).click()
      await expect(dialog).toBeHidden({ timeout: 20_000 })

      await expect(page.getByTestId('pet-card').first()).toContainText('Privado', {
        timeout: 20_000,
      })

      // Persistiu na BD e sobrevive a reload (o badge não é só estado local).
      const { data } = await getPets(page, token)
      expect(data[0].isPublic).toBe(false)

      await page.reload()
      await expect(page.getByTestId('pet-card').first()).toContainText('Privado', {
        timeout: 20_000,
      })
    } finally {
      await clearPets(page, token)
    }
  })

  test('remover o cão com confirmação', async ({ page, caps }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)
    const token = await openMatilha(page)
    await clearPets(page, token)

    try {
      await createPetViaApi(page, token, { name: 'Nero' })
      await page.reload()
      const card = page.getByTestId('pet-card').first()
      await expect(card).toContainText('Nero', { timeout: 20_000 })

      await card.getByRole('button', { name: /Remover/ }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await dialog.getByRole('button', { name: 'Remover', exact: true }).click()
      await expect(dialog).toBeHidden({ timeout: 20_000 })

      await expect(page.getByTestId('pet-card')).toHaveCount(0, { timeout: 20_000 })
      await expect(page.getByText('A sua matilha ainda está vazia')).toBeVisible()

      const { data } = await getPets(page, token)
      expect(data).toHaveLength(0)
    } finally {
      await clearPets(page, token)
    }
  })

  test('limite de 5 cães: UI desactiva "Adicionar cão" e o servidor recusa o 6.º', async ({
    page,
    caps,
  }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)
    const token = await openMatilha(page)
    await clearPets(page, token)

    try {
      for (let i = 0; i < 5; i++) {
        await createPetViaApi(page, token, { name: `Cão ${i + 1}` })
      }

      await page.reload()
      await expect(page.getByTestId('pet-card')).toHaveCount(5, { timeout: 20_000 })
      await expect(page.getByTestId('pets-counter')).toHaveText('5 de 5')

      // Botão "Adicionar cão" desactivado + mensagem do limite.
      await expect(page.getByRole('button', { name: 'Adicionar cão' }).first()).toBeDisabled()
      await expect(page.getByTestId('pets-limit-message')).toContainText(
        'Atingiu o limite de 5 cães.',
      )

      // O servidor é a fonte de verdade: 6.º create via API → 409 PET_LIMIT_REACHED.
      const res = await page.context().request.post(`${API_BASE_URL}/pets`, {
        headers: authHeaders(token),
        data: { name: 'Cão 6', breedId: DUMMY_BREED_ID, sex: 'UNKNOWN', isPublic: true },
      })
      expect(res.status()).toBe(409)
      const body = (await res.json()) as { code?: string }
      expect(body.code).toBe('PET_LIMIT_REACHED')

      const { data } = await getPets(page, token)
      expect(data).toHaveLength(5)
    } finally {
      await clearPets(page, token)
    }
  })

  test('cão de outro utilizador → 404 em PATCH/DELETE/photo', async ({ page, caps }) => {
    test.skip(!caps.hasDemoClient, seedSkipReason(caps, 'utilizadores demo (cliente)'))
    await dismissConsentBanner(page)

    // Sessão de dois utilizadores demo distintos (via API).
    const ownerLogin = await page.context().request.post(`${API_BASE_URL}/auth/login`, {
      data: { email: CLIENT_EMAIL, password: DEMO_PASSWORD },
    })
    expect(ownerLogin.ok()).toBe(true)
    const ownerToken = ((await ownerLogin.json()) as { accessToken: string }).accessToken

    const otherLogin = await page.context().request.post(`${API_BASE_URL}/auth/login`, {
      data: { email: OTHER_CLIENT_EMAIL, password: DEMO_PASSWORD },
    })
    expect(otherLogin.ok()).toBe(true)
    const otherToken = ((await otherLogin.json()) as { accessToken: string }).accessToken

    await clearPets(page, ownerToken)
    const pet = await createPetViaApi(page, ownerToken, { name: 'Protegido' })

    try {
      const patch = await page.context().request.patch(`${API_BASE_URL}/pets/${pet.id}`, {
        headers: authHeaders(otherToken),
        data: { name: 'Roubado' },
      })
      expect(patch.status()).toBe(404)

      const del = await page.context().request.delete(`${API_BASE_URL}/pets/${pet.id}`, {
        headers: authHeaders(otherToken),
      })
      expect(del.status()).toBe(404)

      const photo = await page.context().request.post(`${API_BASE_URL}/pets/${pet.id}/photo`, {
        headers: authHeaders(otherToken),
        multipart: {
          file: { name: 'x.png', mimeType: 'image/png', buffer: PNG_1X1 },
        },
      })
      expect(photo.status()).toBe(404)

      // O cão do dono ficou intacto.
      const { data } = await getPets(page, ownerToken)
      expect(data).toHaveLength(1)
      expect(data[0]).toMatchObject({ id: pet.id, name: 'Protegido' })
    } finally {
      await clearPets(page, ownerToken)
    }
  })
})
