import { describe, expect, it } from 'vitest'
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_ALT,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_WIDTH,
  canonicalUrlFromPath,
  ogImageType,
  searchCanonicalPath,
  splitCanonicalPath,
} from './seo'

describe('splitCanonicalPath (SEO-06)', () => {
  it('remove todos os filtros: /pesquisar?raca=labrador → /pesquisar sem query', () => {
    expect(splitCanonicalPath('/pesquisar?raca=labrador&distrito=lisboa&page=2')).toEqual({
      pathname: '/pesquisar',
      query: '',
    })
  })

  it('preserva a query canónica tipo=servicos (e descarta o resto)', () => {
    expect(splitCanonicalPath('/pesquisar?tipo=servicos&distrito=lisboa&vista=mapa')).toEqual({
      pathname: '/pesquisar',
      query: '?tipo=servicos',
    })
  })

  it('funciona no path EN e é agnóstico ao locale', () => {
    expect(splitCanonicalPath('/en/search?tipo=servicos&page=3')).toEqual({
      pathname: '/en/search',
      query: '?tipo=servicos',
    })
    expect(splitCanonicalPath('/en/search?tipo=criadores')).toEqual({
      pathname: '/en/search',
      query: '',
    })
  })

  it('ignora fragmentos e valores arbitrários de tipo', () => {
    expect(splitCanonicalPath('/pesquisar?tipo=outro#x')).toEqual({
      pathname: '/pesquisar',
      query: '',
    })
  })

  it('normaliza path vazio para /', () => {
    expect(splitCanonicalPath('')).toEqual({ pathname: '/', query: '' })
  })
})

describe('searchCanonicalPath', () => {
  it('dá canonicals distintos às duas vistas de produto', () => {
    expect(searchCanonicalPath('criadores')).toBe('/pesquisar')
    expect(searchCanonicalPath('servicos')).toBe('/pesquisar?tipo=servicos')
  })
})

describe('canonicalUrlFromPath', () => {
  it('continua a remover query e fragmento (regra geral)', () => {
    expect(canonicalUrlFromPath('/pesquisar?raca=labrador#top')).toMatch(/\/pesquisar$/)
  })
})

describe('OG defaults (SEO-05)', () => {
  it('usa PNG raster 1200×630 (não SVG)', () => {
    expect(DEFAULT_OG_IMAGE).toMatch(/\/og-image\.png$/)
    expect(DEFAULT_OG_IMAGE).not.toMatch(/\.svg$/)
    expect(DEFAULT_OG_IMAGE_WIDTH).toBe(1200)
    expect(DEFAULT_OG_IMAGE_HEIGHT).toBe(630)
    expect(DEFAULT_OG_IMAGE_ALT.length).toBeGreaterThan(10)
  })

  it('ogImageType deriva da extensão', () => {
    expect(ogImageType('https://patacerta.pt/og-image.png')).toBe('image/png')
    expect(ogImageType('/patacerta-uploads/a/b.jpg')).toBe('image/jpeg')
    expect(ogImageType('/x/foto.webp?w=1200')).toBe('image/webp')
    expect(ogImageType('/x/icon.svg')).toBe('image/svg+xml')
    expect(ogImageType('/x/sem-extensao')).toBe('image/jpeg')
  })
})
