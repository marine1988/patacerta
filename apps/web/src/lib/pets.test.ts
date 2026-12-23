// ============================================
// PataCerta — "A minha matilha": helpers de apresentação
// ============================================

import { describe, it, expect } from 'vitest'
import {
  formatPetAge,
  petBirthDateInputValue,
  petSexLabel,
  petSexOptions,
  todayDateInputValue,
} from './pets'

const NOW = new Date(2026, 11, 23, 12, 0, 0) // 23 Dez 2026, hora local

describe('formatPetAge', () => {
  it('sem data ou data inválida → null', () => {
    expect(formatPetAge(null, NOW)).toBeNull()
    expect(formatPetAge(undefined, NOW)).toBeNull()
    expect(formatPetAge('', NOW)).toBeNull()
    expect(formatPetAge('não é uma data', NOW)).toBeNull()
  })

  it('nascido no mesmo mês/dia → "Com menos de 1 mês"', () => {
    expect(formatPetAge('2026-12-23', NOW)).toBe('Com menos de 1 mês')
  })

  it('meses completos antes do ano', () => {
    expect(formatPetAge('2026-11-23', NOW)).toBe('1 mês')
    expect(formatPetAge('2026-10-23', NOW)).toBe('2 meses')
    expect(formatPetAge('2026-01-24', NOW)).toBe('10 meses')
  })

  it('faz anos no dia do aniversário', () => {
    expect(formatPetAge('2025-12-23', NOW)).toBe('1 ano')
    expect(formatPetAge('2024-12-23', NOW)).toBe('2 anos')
    expect(formatPetAge('2022-05-14T00:00:00.000Z', NOW)).toBe('4 anos')
  })

  it('um dia antes do aniversário ainda conta o ano anterior', () => {
    expect(formatPetAge('2025-12-24', NOW)).toBe('11 meses')
    expect(formatPetAge('2024-12-24', NOW)).toBe('1 ano')
  })

  it('data no futuro → null', () => {
    expect(formatPetAge('2027-01-01', NOW)).toBeNull()
  })
})

describe('petBirthDateInputValue', () => {
  it('extrai YYYY-MM-DD do ISO da API', () => {
    expect(petBirthDateInputValue('2022-05-14T00:00:00.000Z')).toBe('2022-05-14')
    expect(petBirthDateInputValue('2022-05-14')).toBe('2022-05-14')
  })

  it('null ou inválido → string vazia', () => {
    expect(petBirthDateInputValue(null)).toBe('')
    expect(petBirthDateInputValue('')).toBe('')
    expect(petBirthDateInputValue('14/05/2022')).toBe('')
  })
})

describe('todayDateInputValue', () => {
  it('devolve a data local em YYYY-MM-DD', () => {
    expect(todayDateInputValue(NOW)).toBe('2026-12-23')
  })
})

describe('formatPetAge (EN)', () => {
  it('traduz os intervalos para inglês', () => {
    expect(formatPetAge('2026-12-23', NOW, 'en')).toBe('Under 1 month')
    expect(formatPetAge('2026-11-23', NOW, 'en')).toBe('1 month')
    expect(formatPetAge('2026-10-23', NOW, 'en')).toBe('2 months')
    expect(formatPetAge('2025-12-23', NOW, 'en')).toBe('1 year')
    expect(formatPetAge('2024-12-23', NOW, 'en')).toBe('2 years')
  })
})

describe('petSexLabel / petSexOptions', () => {
  it('traduz labels de sexo e preserva PT por omissão', () => {
    expect(petSexLabel('MALE')).toBe('Macho')
    expect(petSexLabel('MALE', 'en')).toBe('Male')
    expect(petSexLabel('FEMALE', 'en')).toBe('Female')
    expect(petSexLabel('UNKNOWN', 'en')).toBe('Not sure')
  })

  it('opções EN pela mesma ordem', () => {
    expect(petSexOptions('en')).toEqual([
      { value: 'UNKNOWN', label: 'Not sure' },
      { value: 'MALE', label: 'Male' },
      { value: 'FEMALE', label: 'Female' },
    ])
  })
})
