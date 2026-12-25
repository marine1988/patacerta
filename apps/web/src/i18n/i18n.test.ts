import { describe, expect, it } from 'vitest'
import {
  HTML_LANG,
  OG_LOCALE,
  ROUTE_PAIRS,
  localeFromPath,
  localizePath,
  normalizeToPtPath,
} from './routes'
import { en, formatCurrency, formatDateIntl, pt, translate, translateApiError } from './dictionary'
import { formatPrice } from '../lib/format'

/** Expande os params `:nome` de um par para valores concretos. */
function fill(pattern: string, values: Record<string, string>): string {
  return pattern.replace(/:([a-zA-Z]+)/g, (_, name: string) => values[name] ?? `__${name}__`)
}

const PARAMS = {
  id: 'canil-do-norte',
  slug: 'bem-vindo-ao-blog-patacerta',
  categoria: 'passeio',
  distrito: 'lisboa',
  municipio: 'sintra',
}

describe('routes — mapa central PT ↔ EN', () => {
  it('cada par mapeia PT→EN e EN→PT preservando params', () => {
    for (const pair of ROUTE_PAIRS) {
      const ptPath = fill(pair.pt, PARAMS)
      const enPath = fill(pair.en, PARAMS)
      expect(localizePath(ptPath, 'en'), `${ptPath} → EN`).toBe(enPath)
      expect(localizePath(enPath, 'pt'), `${enPath} → PT`).toBe(ptPath)
    }
  })

  it('é idempotente no mesmo locale', () => {
    for (const pair of ROUTE_PAIRS) {
      const ptPath = fill(pair.pt, PARAMS)
      const enPath = fill(pair.en, PARAMS)
      expect(localizePath(ptPath, 'pt')).toBe(ptPath)
      expect(localizePath(enPath, 'en')).toBe(enPath)
    }
  })

  it('preserva query string e hash nos dois sentidos', () => {
    expect(localizePath('/pesquisar?tipo=servicos&distritoId=3#lista', 'en')).toBe(
      '/en/search?tipo=servicos&distritoId=3#lista',
    )
    expect(localizePath('/en/search?tipo=servicos&page=2#mapa', 'pt')).toBe(
      '/pesquisar?tipo=servicos&page=2#mapa',
    )
    expect(localizePath('/servicos/passeio/lisboa?sorte=preco', 'en')).toBe(
      '/en/services/passeio/lisboa?sorte=preco',
    )
  })

  it('normaliza trailing slash e paths sem barra inicial', () => {
    expect(localizePath('/pesquisar/', 'en')).toBe('/en/search')
    expect(localizePath('pesquisar', 'en')).toBe('/en/search')
    expect(localizePath('/en/', 'pt')).toBe('/')
  })

  it('rotas desconhecidas em EN ganham prefixo; em PT perdem-no', () => {
    expect(localizePath('/relatorio', 'en')).toBe('/en/relatorio')
    expect(localizePath('/en/relatorio', 'pt')).toBe('/relatorio')
    expect(localizePath('/en/nao-existe', 'en')).toBe('/en/nao-existe')
  })

  it('admin fica sempre PT (inclusive a partir de EN)', () => {
    expect(localizePath('/admin', 'en')).toBe('/admin')
    expect(localizePath('/admin/utilizadores/5', 'en')).toBe('/admin/utilizadores/5')
  })

  it('URLs absolutas e âncoras passam intactas', () => {
    expect(localizePath('https://patacerta.pt/pesquisar', 'en')).toBe(
      'https://patacerta.pt/pesquisar',
    )
    expect(localizePath('#seccao', 'en')).toBe('#seccao')
  })

  it('localeFromPath deriva o locale do URL', () => {
    expect(localeFromPath('/')).toBe('pt')
    expect(localeFromPath('/pesquisar')).toBe('pt')
    expect(localeFromPath('/en')).toBe('en')
    expect(localeFromPath('/en/search')).toBe('en')
    // `/enxame` não é a árvore /en (evita falso positivo de prefixo).
    expect(localeFromPath('/enxame')).toBe('pt')
  })

  it('normalizeToPtPath devolve a rota PT equivalente', () => {
    expect(normalizeToPtPath('/en/search')).toBe('/pesquisar')
    expect(normalizeToPtPath('/en/breeder/canil-do-norte')).toBe('/criador/canil-do-norte')
    expect(normalizeToPtPath('/en/dashboard')).toBe('/area-pessoal')
    expect(normalizeToPtPath('/pesquisar')).toBe('/pesquisar')
    // GEO fase 1: /sobre (PT) ↔ /en/about (EN).
    expect(localizePath('/sobre', 'en')).toBe('/en/about')
    expect(localizePath('/en/about', 'pt')).toBe('/sobre')
    expect(normalizeToPtPath('/en/about')).toBe('/sobre')
  })

  it('html lang e og:locale por idioma', () => {
    expect(HTML_LANG).toEqual({ pt: 'pt-PT', en: 'en' })
    expect(OG_LOCALE).toEqual({ pt: 'pt_PT', en: 'en_GB' })
  })
})

describe('dictionary — paridade PT/EN e fallback', () => {
  it('EN implementa exactamente todas as chaves de PT', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(pt).sort())
  })

  it('nenhuma tradução está vazia', () => {
    for (const [key, value] of Object.entries({ ...pt, ...en })) {
      expect(value.trim().length, `chave vazia: ${key}`).toBeGreaterThan(0)
    }
  })

  it('traduz e interpola variáveis', () => {
    expect(translate('pt', 'badge.unreadMany', { count: 4 })).toBe('4 mensagens não lidas')
    expect(translate('en', 'badge.unreadMany', { count: 4 })).toBe('4 unread messages')
    expect(translate('en', 'slider.match', { name: 'Basenji', match: 82 })).toBe(
      'Basenji · 82% match',
    )
  })

  it('faz fallback para PT quando a chave não existe no dicionário pedido', () => {
    expect(translate('en', 'chave.inexistente.totalmente')).toBe('chave.inexistente.totalmente')
  })

  it('traduz códigos de erro da API e devolve null para desconhecidos', () => {
    expect(translateApiError('UNAUTHORIZED', 'en')).toBe(
      'Your session has expired. Please log in again.',
    )
    expect(translateApiError('BREEDER_NOT_FOUND', 'en')).toBe('Breeder not found.')
    expect(translateApiError('QUALQUER_NOT_FOUND', 'en')).toBe(
      'The requested resource was not found.',
    )
    expect(translateApiError('DESCONHECIDO', 'en')).toBeNull()
    expect(translateApiError(null, 'en')).toBeNull()
  })
})

describe('formatação por locale', () => {
  it('preço PT mantém pt-PT e EN usa en-GB EUR', () => {
    expect(formatPrice(1250, 'HOURLY', 'pt')).toBe('12,50€ / hora')
    expect(formatPrice(1250, 'HOURLY', 'en')).toBe('€12.50 / hour')
    expect(formatPrice(500, 'PER_SESSION', 'en')).toBe('€5.00 / session')
    expect(formatPrice(1000, 'FIXED', 'en')).toBe('€10.00')
  })

  it('formatCurrency usa Intl no locale', () => {
    expect(formatCurrency(1250, 'en')).toBe('€12.50')
    expect(formatCurrency(1250, 'pt')).toContain('12,50')
  })

  it('formatDateIntl formata datas nos dois idiomas', () => {
    const date = new Date('2026-06-15T12:00:00Z')
    expect(formatDateIntl(date, 'pt')).toMatch(/15 de junho de 2026/)
    expect(formatDateIntl(date, 'en')).toMatch(/15 June 2026/)
  })
})

describe('descoberta PT/EN — plurais e erros de API', () => {
  it('plurais de contagem em PT e EN', () => {
    expect(translate('pt', 'breeders.countOne')).toBe('criador encontrado')
    expect(translate('pt', 'breeders.countMany')).toBe('criadores encontrados')
    expect(translate('en', 'breeders.countOne')).toBe('breeder found')
    expect(translate('en', 'breeders.countMany')).toBe('breeders found')
    expect(translate('en', 'services.countOne')).toBe('listing found')
    expect(translate('en', 'services.countMany')).toBe('listings found')
    expect(translate('en', 'breedersMap.popupRatingOne', { rating: '4.5', count: 1 })).toBe(
      '4.5 (1 review)',
    )
    expect(translate('en', 'breedersMap.popupRatingMany', { rating: '4.5', count: 3 })).toBe(
      '4.5 (3 reviews)',
    )
  })

  it('copy dos perfis de criador/serviço e landings em EN', () => {
    expect(translate('en', 'breeder.reviewsTitle')).toBe('Reviews')
    expect(translate('en', 'breeder.contactTitle')).toBe('Contact')
    expect(translate('en', 'breeder.memberSince', { date: '23 December 2026' })).toContain(
      '23 December 2026',
    )
    expect(translate('en', 'service.descriptionTitle')).toBe('Description')
    expect(translate('en', 'service.maxDogsSimultaneous', { count: 3 })).toBe(
      'Up to 3 dogs at a time',
    )
    expect(translate('en', 'landing.countMany', { count: 4, place: 'Lisbon' })).toBe(
      '4 active services in Lisbon',
    )
    expect(translate('en', 'landing.otherLocationsTitle', { category: 'Walking' })).toBe(
      'Walking in other locations',
    )
  })

  it('códigos de erro usados na descoberta são traduzidos por locale', () => {
    expect(translateApiError('SELF_REVIEW', 'pt')).toBe('Não pode avaliar o seu próprio perfil.')
    expect(translateApiError('SELF_REVIEW', 'en')).toBe('You cannot review your own profile.')
    expect(translateApiError('REVIEW_EXISTS', 'en')).toBe(
      'You already have a review for this profile.',
    )
    expect(translateApiError('SERVICE_NOT_ACTIVE', 'en')).toBe('This listing is not active.')
    expect(translateApiError('LANDING_NOT_FOUND', 'en')).toBe('Category or location not found.')
  })
})
