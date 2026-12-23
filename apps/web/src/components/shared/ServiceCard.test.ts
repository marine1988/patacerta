import { describe, expect, it } from 'vitest'
import { formatDistance } from './ServiceCard'

describe('formatDistance por locale', () => {
  it('metros abaixo de 1 km são iguais nos dois idiomas', () => {
    expect(formatDistance(0.4)).toBe('400 m')
    expect(formatDistance(0.4, 'en')).toBe('400 m')
  })

  it('PT usa vírgula decimal e EN usa ponto abaixo de 10 km', () => {
    expect(formatDistance(2.5, 'pt')).toBe('2,5 km')
    expect(formatDistance(2.5, 'en')).toBe('2.5 km')
  })

  it('a partir de 10 km arredonda para inteiro', () => {
    expect(formatDistance(10.2, 'pt')).toBe('10 km')
    expect(formatDistance(12.6, 'en')).toBe('13 km')
  })

  it('por omissão mantém PT', () => {
    expect(formatDistance(3.1)).toBe('3,1 km')
  })
})
