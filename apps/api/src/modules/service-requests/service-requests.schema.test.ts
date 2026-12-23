// ============================================
// PataCerta — "Pedir um serviço": validação Zod
// ============================================

import { describe, expect, it } from 'vitest'
import {
  createServiceRequestSchema,
  listServiceRequestsQuerySchema,
  updateServiceRequestStatusSchema,
} from '@patacerta/shared'

function futureDate(daysAhead = 2): string {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000)
  return d.toISOString().slice(0, 10)
}

const valid = {
  categoryId: 3,
  districtId: 11,
  municipalityId: 1101,
  message: 'Preciso de passear o cão três vezes por semana.',
  contactName: 'Ana Silva',
  contactEmail: 'Ana@Example.com',
  consent: true,
}

describe('createServiceRequestSchema', () => {
  it('aceita o pedido mínimo válido e normaliza campos opcionais vazios', () => {
    const parsed = createServiceRequestSchema.parse({
      ...valid,
      contactEmail: '  Ana@Example.COM ',
      desiredDate: '',
      frequency: '',
      petDetails: '   ',
      contactPhone: '',
    })

    expect(parsed).toMatchObject({
      categoryId: 3,
      districtId: 11,
      municipalityId: 1101,
      contactName: 'Ana Silva',
      contactEmail: 'ana@example.com',
      message: 'Preciso de passear o cão três vezes por semana.',
      consent: true,
    })
    expect(parsed.desiredDate).toBeUndefined()
    expect(parsed.frequency).toBeUndefined()
    expect(parsed.petDetails).toBeUndefined()
    expect(parsed.contactPhone).toBeUndefined()
  })

  it('aceita data futura, frequência e telefone português (normalizado)', () => {
    const parsed = createServiceRequestSchema.parse({
      ...valid,
      desiredDate: futureDate(5),
      frequency: 'regular',
      petDetails: 'Cão de porte médio, muito sociável.',
      contactPhone: '912 345 678',
    })

    expect(parsed.desiredDate).toBe(futureDate(5))
    expect(parsed.frequency).toBe('regular')
    expect(parsed.contactPhone).toBe('+351 912 345 678')
  })

  it.each([
    ['sem consentimento', { ...valid, consent: false }, /tratamento dos dados/i],
    ['consentimento em falta', { ...valid, consent: undefined }, /tratamento dos dados/i],
    ['email inválido', { ...valid, contactEmail: 'nao-e-email' }, /Email inválido/i],
    ['mensagem curta', { ...valid, message: 'curta' }, /pelo menos 10 caracteres/i],
    ['mensagem em branco', { ...valid, message: '          ' }, /pelo menos 10 caracteres/i],
    ['mensagem longa', { ...valid, message: 'x'.repeat(2001) }, /2000 caracteres/i],
    ['nome curto', { ...valid, contactName: 'A' }, /Indique o seu nome/i],
    ['nome longo', { ...valid, contactName: 'A'.repeat(121) }, /120 caracteres/i],
    ['categoria inválida', { ...valid, categoryId: 0 }, /tipo de serviço/i],
    ['distrito inválido', { ...valid, districtId: -1 }, /distrito/i],
    ['concelho inválido', { ...valid, municipalityId: 1.5 }, /concelho/i],
    ['data no passado', { ...valid, desiredDate: '2020-01-01' }, /passado/i],
    ['data impossível', { ...valid, desiredDate: '2026-02-31' }, /Data inválida/i],
    ['data mal formatada', { ...valid, desiredDate: '12/12/2026' }, /AAAA-MM-DD/i],
    [
      'frequência desconhecida',
      { ...valid, frequency: 'todos os dias' },
      /frequência inválida|Invalid input/i,
    ],
    ['detalhes do cão longos', { ...valid, petDetails: 'x'.repeat(501) }, /500 caracteres/i],
    ['telefone inválido', { ...valid, contactPhone: '12345' }, /Telefone inválido/i],
  ])('rejeita %s', (_label, payload, message) => {
    const result = createServiceRequestSchema.safeParse(payload)
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.message ?? '').toMatch(message)
    }
  })
})

describe('listServiceRequestsQuerySchema', () => {
  it('aplica defaults e aceita filtro de estado', () => {
    expect(listServiceRequestsQuerySchema.parse({})).toEqual({ page: 1, limit: 20 })
    expect(
      listServiceRequestsQuerySchema.parse({ status: 'CONTACTED', page: '2', limit: '50' }),
    ).toEqual({ status: 'CONTACTED', page: 2, limit: 50 })
  })

  it('rejeita estado desconhecido e limites acima do máximo', () => {
    expect(listServiceRequestsQuerySchema.safeParse({ status: 'NEWE' }).success).toBe(false)
    expect(listServiceRequestsQuerySchema.safeParse({ limit: '51' }).success).toBe(false)
    expect(listServiceRequestsQuerySchema.safeParse({ page: '0' }).success).toBe(false)
  })
})

describe('updateServiceRequestStatusSchema', () => {
  it('aceita os três estados e rejeita qualquer outro', () => {
    for (const status of ['NEW', 'CONTACTED', 'CLOSED']) {
      expect(updateServiceRequestStatusSchema.safeParse({ status }).success).toBe(true)
    }
    expect(updateServiceRequestStatusSchema.safeParse({ status: 'DONE' }).success).toBe(false)
    expect(updateServiceRequestStatusSchema.safeParse({}).success).toBe(false)
  })
})
