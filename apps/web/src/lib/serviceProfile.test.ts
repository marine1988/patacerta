// ============================================
// PataCerta — Perfil do serviço: etiquetas e opções (Web)
// ============================================
//
// Garante que todas as allowlists partilhadas têm etiqueta pt-PT (o
// formulário/filtros nunca mostram códigos crus) e que um código desconhecido
// cai no próprio código em vez de "undefined".

import { describe, it, expect } from 'vitest'
import {
  SERVICE_AMENITY_CODES,
  SERVICE_LANGUAGE_CODES,
  SERVICE_OFFERED_CODES,
} from '@patacerta/shared'
import {
  SERVICE_AMENITY_LABELS,
  SERVICE_AMENITY_OPTIONS,
  SERVICE_LANGUAGE_LABELS,
  SERVICE_LANGUAGE_OPTIONS,
  SERVICE_OFFERED_LABELS,
  SERVICE_OFFERED_OPTIONS,
  amenityLabel,
  languageLabel,
  offeredLabel,
} from './serviceProfile'

describe('serviceProfile — etiquetas e opções', () => {
  it('todas as allowlists partilhadas têm etiqueta não vazia', () => {
    for (const code of SERVICE_LANGUAGE_CODES) {
      expect(SERVICE_LANGUAGE_LABELS[code], `idioma ${code}`).toBeTruthy()
    }
    for (const code of SERVICE_AMENITY_CODES) {
      expect(SERVICE_AMENITY_LABELS[code], `comodidade ${code}`).toBeTruthy()
    }
    for (const code of SERVICE_OFFERED_CODES) {
      expect(SERVICE_OFFERED_LABELS[code], `serviço ${code}`).toBeTruthy()
    }
  })

  it('as opções cobrem exactamente os códigos, pela mesma ordem e sem duplicados', () => {
    expect(SERVICE_LANGUAGE_OPTIONS.map((o) => o.value)).toEqual([...SERVICE_LANGUAGE_CODES])
    expect(SERVICE_AMENITY_OPTIONS.map((o) => o.value)).toEqual([...SERVICE_AMENITY_CODES])
    expect(SERVICE_OFFERED_OPTIONS.map((o) => o.value)).toEqual([...SERVICE_OFFERED_CODES])
    for (const opts of [
      SERVICE_LANGUAGE_OPTIONS,
      SERVICE_AMENITY_OPTIONS,
      SERVICE_OFFERED_OPTIONS,
    ]) {
      const labels = opts.map((o) => o.label)
      expect(new Set(labels).size).toBe(labels.length)
    }
  })

  it('os helpers devolvem a etiqueta pt-PT e fazem fallback ao código', () => {
    expect(languageLabel('pt')).toBe('Português')
    expect(languageLabel('en')).toBe('Inglês')
    expect(amenityLabel('jardim')).toBe('Jardim ou quintal')
    expect(amenityLabel('sem_outros_animais')).toBe('Sem outros animais em casa')
    expect(offeredLabel('passeio_grupo')).toBe('Passeio em grupo')
    expect(offeredLabel('estadia_noite')).toBe('Estadia durante a noite')
    expect(languageLabel('xx')).toBe('xx')
    expect(amenityLabel('desconhecida')).toBe('desconhecida')
    expect(offeredLabel('outro')).toBe('outro')
  })
})
