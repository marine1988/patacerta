import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Captura os emails enviados sem rede. `RESEND_API_KEY` tem de existir
// ANTES do import do módulo (é lido em module-load); `vi.resetModules()`
// garante um módulo novo por ficheiro de teste.
const sendMock = vi.fn()

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sendMock }
  },
}))

type EmailModule = typeof import('./email.js')
let email: EmailModule

interface SentMail {
  from: string
  to: string
  subject: string
  html: string
  text: string
}

function lastSent(): SentMail {
  const calls = sendMock.mock.calls
  return calls[calls.length - 1][0] as SentMail
}

beforeAll(async () => {
  process.env.RESEND_API_KEY = 're_test_key'
  process.env.NODE_ENV = 'test'
  vi.resetModules()
  email = await import('./email.js')
})

beforeEach(() => {
  sendMock.mockReset()
  sendMock.mockResolvedValue({ data: { id: 'email_test' }, error: null })
})

afterEach(() => {
  delete process.env.RESEND_API_KEY
})

describe('normalizeEmailLocale', () => {
  it('só devolve en para "en"; tudo o resto cai em pt', () => {
    expect(email.normalizeEmailLocale('en')).toBe('en')
    expect(email.normalizeEmailLocale('pt')).toBe('pt')
    expect(email.normalizeEmailLocale('EN')).toBe('pt')
    expect(email.normalizeEmailLocale(undefined)).toBe('pt')
    expect(email.normalizeEmailLocale(null)).toBe('pt')
    expect(email.normalizeEmailLocale('fr')).toBe('pt')
  })
})

describe('sendVerificationEmail', () => {
  it('PT (default): assunto e corpo em português, html lang pt-PT', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    await email.sendVerificationEmail(
      'ana@example.pt',
      'https://patacerta.pt/verificar-email?token=abc',
    )
    const sent = lastSent()
    expect(sent.subject).toBe('Confirme o seu email — PataCerta')
    expect(sent.html).toContain('<html lang="pt-PT">')
    expect(sent.html).toContain('Confirmar email')
    expect(sent.text).toContain('Bem-vindo à PataCerta!')
    expect(sent.text).toContain('https://patacerta.pt/verificar-email?token=abc')
  })

  it('EN: assunto e corpo em inglês, html lang en', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    await email.sendVerificationEmail(
      'john@example.com',
      'https://patacerta.pt/en/verify-email?token=abc',
      'en',
    )
    const sent = lastSent()
    expect(sent.subject).toBe('Confirm your email — PataCerta')
    expect(sent.html).toContain('<html lang="en">')
    expect(sent.html).toContain('Confirm email')
    expect(sent.html).toContain('Verified breeders')
    expect(sent.text).toContain('Welcome to PataCerta!')
    expect(sent.text).not.toContain('Bem-vindo')
  })
})

describe('sendPasswordResetEmail', () => {
  it('PT: assunto e corpo em português', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    await email.sendPasswordResetEmail(
      'ana@example.pt',
      'https://patacerta.pt/recuperar-palavra-passe?token=x',
    )
    const sent = lastSent()
    expect(sent.subject).toBe('Reposição da palavra-passe — PataCerta')
    expect(sent.text).toContain('Recebemos um pedido para repor a palavra-passe')
    expect(sent.html).toContain('Repor palavra-passe')
  })

  it('EN: assunto e corpo em inglês', async () => {
    process.env.RESEND_API_KEY = 're_test_key'
    await email.sendPasswordResetEmail(
      'john@example.com',
      'https://patacerta.pt/en/reset-password?token=x',
      'en',
    )
    const sent = lastSent()
    expect(sent.subject).toBe('Password reset — PataCerta')
    expect(sent.text).toContain('We received a request to reset the password')
    expect(sent.html).toContain('Reset password')
    expect(sent.html).not.toContain('Repor palavra-passe')
  })
})

const SLOT_PARAMS = {
  breederName: 'Canil do Norte',
  breedName: 'Labrador Retriever',
  breedSlug: 'labrador-retriever',
  endsAt: new Date('2026-01-31T12:00:00Z'),
  priceCents: 1000,
  currency: 'eur',
  receiptUrl: 'https://invoice.stripe.com/i/abc',
}

describe('sendSponsoredSlotPaidEmail', () => {
  it('PT (default): assunto, valores e corpo em português', async () => {
    await email.sendSponsoredSlotPaidEmail('criador@example.pt', SLOT_PARAMS)
    const sent = lastSent()
    expect(sent.subject).toBe('Destaque activado — Labrador Retriever | PataCerta')
    expect(sent.html).toContain('<html lang="pt-PT">')
    expect(sent.html).toContain('Criador')
    expect(sent.html).toContain('Valor pago')
    expect(sent.text).toContain('O seu destaque no simulador de raça foi activado.')
    expect(sent.text).toContain('10,00\u00a0€')
    expect(sent.text).toContain('Recibo: https://invoice.stripe.com/i/abc')
  })

  it('EN: assunto, valores (en-GB) e corpo em inglês', async () => {
    await email.sendSponsoredSlotPaidEmail('breeder@example.com', SLOT_PARAMS, 'en')
    const sent = lastSent()
    expect(sent.subject).toBe('Sponsored slot activated — Labrador Retriever | PataCerta')
    expect(sent.html).toContain('<html lang="en">')
    expect(sent.html).toContain('Breeder')
    expect(sent.html).toContain('Amount paid')
    expect(sent.text).toContain('Your sponsored slot in the breed simulator is now active.')
    expect(sent.text).toContain('€10.00')
    expect(sent.text).toContain('Receipt: https://invoice.stripe.com/i/abc')
    expect(sent.text).not.toContain('Obrigado')
  })

  it('escapa HTML em nomes vindos da BD (sem injecção no template)', async () => {
    await email.sendSponsoredSlotPaidEmail(
      'breeder@example.com',
      { ...SLOT_PARAMS, breederName: '<img src=x onerror=alert(1)>' },
      'en',
    )
    const sent = lastSent()
    expect(sent.html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(sent.html).not.toContain('<img src=x onerror=alert(1)>')
  })
})
