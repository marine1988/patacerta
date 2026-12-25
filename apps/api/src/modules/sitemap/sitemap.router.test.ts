// ============================================
// PataCerta — Sitemap Router Tests
// ============================================
//
// Regressão PATA-BUG-7: o sitemap servido por stage.patacerta.pt anunciava
// `<loc>https://patacerta.pt/…</loc>` (URLs de PRODUÇÃO) porque faltava
// `PUBLIC_URL` e o código tinha um default silencioso apontado a produção.
//
// Aqui o router é montado num Express real e servido em `127.0.0.1` (porta
// efémera) — o assert é sobre o XML que sai do endpoint, não sobre a
// expressão que o constrói. Prisma é mockado (sem Postgres nesta máquina).
//
// `PUBLIC_URL`/`FRONTEND_URL` são lidas por pedido (`getPublicBaseUrl`), por
// isso podem ser trocadas entre casos sem recarregar o módulo.

import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'
import { cacheDelPrefix } from '../../lib/cache.js'

const breederFindMany = vi.fn()
const serviceFindMany = vi.fn()

vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    breeder: { findMany: (...args: unknown[]) => breederFindMany(...args) },
    service: { findMany: (...args: unknown[]) => serviceFindMany(...args) },
  },
}))

const ORIGINAL_ENV = {
  PUBLIC_URL: process.env.PUBLIC_URL,
  FRONTEND_URL: process.env.FRONTEND_URL,
  BLOG_CONTENT_DIR: process.env.BLOG_CONTENT_DIR,
}

function setEnv(key: 'PUBLIC_URL' | 'FRONTEND_URL', value: string | undefined): void {
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

let server: Server
let baseUrl = ''

beforeAll(async () => {
  const { sitemapRouter } = await import('./sitemap.router.js')
  const app = express()
  app.use('/', sitemapRouter)
  server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', () => resolve()))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(() => {
  server?.close()
})

beforeEach(async () => {
  // O router guarda o XML em cache (`cacheGetOrSet`, Redis ou Map in-process).
  // Sem Redis em testes cai no Map do módulo, que sobrevive entre casos deste
  // ficheiro — limpar a família de chaves mantém cada caso independente.
  await cacheDelPrefix('sitemap:xml:')
  breederFindMany.mockReset()
  serviceFindMany.mockReset()
  breederFindMany.mockResolvedValue([
    { id: 1, slug: 'canil-do-norte', updatedAt: new Date('2026-01-02T03:04:05.000Z') },
  ])
  serviceFindMany.mockResolvedValue([
    {
      id: 2,
      slug: 'passeios-da-dora',
      updatedAt: new Date('2026-01-02T03:04:05.000Z'),
      category: { nameSlug: 'passeio', isActive: true },
      district: { namePt: 'Lisboa' },
      municipality: { namePt: 'Lisboa' },
    },
  ])
})

afterEach(() => {
  setEnv('PUBLIC_URL', ORIGINAL_ENV.PUBLIC_URL)
  setEnv('FRONTEND_URL', ORIGINAL_ENV.FRONTEND_URL)
  if (ORIGINAL_ENV.BLOG_CONTENT_DIR === undefined) delete process.env.BLOG_CONTENT_DIR
  else process.env.BLOG_CONTENT_DIR = ORIGINAL_ENV.BLOG_CONTENT_DIR
})

async function getSitemap(): Promise<{
  status: number
  contentType: string
  cacheControl: string
  locs: string[]
  xml: string
}> {
  const res = await fetch(`${baseUrl}/sitemap.xml`)
  const xml = await res.text()
  return {
    status: res.status,
    contentType: res.headers.get('content-type') ?? '',
    cacheControl: res.headers.get('cache-control') ?? '',
    xml,
    locs: [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.trim()),
  }
}

describe('GET /sitemap.xml — origem canónica dos <loc> (PATA-BUG-7)', () => {
  // O caso exato do bug: stage não define PUBLIC_URL e caía no default de
  // produção. Toda a sitemap (estáticas + criadores + serviços) tem de sair
  // com o host que a serve.
  it('sem PUBLIC_URL usa FRONTEND_URL e não anuncia o domínio de produção', async () => {
    setEnv('PUBLIC_URL', undefined)
    setEnv('FRONTEND_URL', 'https://stage.patacerta.pt')

    const { status, contentType, locs } = await getSitemap()

    expect(status).toBe(200)
    expect(contentType.toLowerCase()).toContain('xml')
    expect(locs.length).toBeGreaterThan(3)
    for (const loc of locs) {
      expect(loc.startsWith('http'), `URL não absoluta: ${loc}`).toBe(true)
      expect(
        loc.startsWith('https://stage.patacerta.pt'),
        `sitemap com URL de outro domínio: ${loc}`,
      ).toBe(true)
    }
    // As entradas dinâmicas também, não só as estáticas.
    expect(locs).toContain('https://stage.patacerta.pt/criador/canil-do-norte')
    expect(locs).toContain('https://stage.patacerta.pt/servicos/passeios-da-dora')
  })

  it('PUBLIC_URL tem prioridade sobre FRONTEND_URL (e perde o trailing slash)', async () => {
    setEnv('PUBLIC_URL', 'https://stage.patacerta.pt/')
    setEnv('FRONTEND_URL', 'https://patacerta.pt')

    const { locs } = await getSitemap()

    expect(locs).toContain('https://stage.patacerta.pt/pesquisar')
    expect(locs.some((l) => l.includes('patacerta.pt/') && !l.startsWith('https://stage.'))).toBe(
      false,
    )
  })

  // `FRONTEND_URL` aceita lista separada por vírgulas: ler a env crua metia a
  // lista inteira num `<loc>` e produzia uma URL inválida.
  it('FRONTEND_URL com CSV usa apenas a primeira entrada', async () => {
    setEnv('PUBLIC_URL', undefined)
    setEnv('FRONTEND_URL', 'https://stage.patacerta.pt,https://outro.example.com')

    const { locs } = await getSitemap()

    for (const loc of locs) {
      expect(loc).not.toContain(',')
      expect(loc.startsWith('https://stage.patacerta.pt')).toBe(true)
    }
  })
})

// ============================================
// SEC-04 — cache do XML
// ============================================
//
// O endpoint fazia 2 `findMany` (take 10000) por pedido e está isento de rate
// limit: um crawler em ciclo forçava dois full scans por pedido. O XML passa a
// ser servido de um cache (Redis / Map in-process) com TTL curto.
//
// Invariantes que interessam:
//  1. a segunda chamada NÃO consulta a DB e devolve XML byte-idêntico;
//  2. `Cache-Control` não muda (é para o browser/proxy, não substitui o cache);
//  3. hosts diferentes não partilham a entrada (a sitemap anuncia sempre o host
//     que a serve — PATA-BUG-7 regressaria em silêncio com uma chave estática);
//  4. uma falha do loader não fica cacheada (sem cache negativo).
describe('GET /sitemap.xml — cache (SEC-04)', () => {
  it('serve da cache e não repete as queries na segunda chamada', async () => {
    setEnv('PUBLIC_URL', 'https://cache-hit.patacerta.test')
    setEnv('FRONTEND_URL', undefined)

    const first = await getSitemap()

    expect(first.status).toBe(200)
    expect(first.contentType.toLowerCase()).toContain('xml')
    expect(first.cacheControl).toBe('public, max-age=3600')
    expect(breederFindMany).toHaveBeenCalledTimes(1)
    expect(serviceFindMany).toHaveBeenCalledTimes(1)

    const second = await getSitemap()

    expect(second.status).toBe(200)
    expect(second.cacheControl).toBe('public, max-age=3600')
    expect(second.xml).toBe(first.xml)
    // O ponto do card: nenhuma query nova na segunda chamada.
    expect(breederFindMany).toHaveBeenCalledTimes(1)
    expect(serviceFindMany).toHaveBeenCalledTimes(1)
  })

  it('hosts diferentes não partilham a entrada de cache', async () => {
    setEnv('PUBLIC_URL', 'https://host-a.patacerta.test')
    setEnv('FRONTEND_URL', undefined)
    const hostA = await getSitemap()

    setEnv('PUBLIC_URL', 'https://host-b.patacerta.test')
    const hostB = await getSitemap()

    expect(breederFindMany).toHaveBeenCalledTimes(2)
    expect(hostA.locs.every((l) => l.startsWith('https://host-a.patacerta.test'))).toBe(true)
    expect(hostB.locs.every((l) => l.startsWith('https://host-b.patacerta.test'))).toBe(true)
  })

  it('falha do loader não fica em cache (o pedido seguinte volta a consultar)', async () => {
    setEnv('PUBLIC_URL', 'https://cache-fail.patacerta.test')
    setEnv('FRONTEND_URL', undefined)
    breederFindMany.mockRejectedValueOnce(new Error('db indisponivel'))

    const failed = await getSitemap()
    expect(failed.status).toBe(500)

    const retried = await getSitemap()
    expect(retried.status).toBe(200)
    expect(breederFindMany).toHaveBeenCalledTimes(2)
    expect(retried.locs).toContain('https://cache-fail.patacerta.test/criador/canil-do-norte')
  })
})

// ============================================
// Blog — índice + artigos publicados (mesmo parser do módulo blog)
// ============================================
describe('GET /sitemap.xml — blog', () => {
  it('inclui /blog e cada artigo publicado com lastmod=date (sem changefreq/priority)', async () => {
    setEnv('PUBLIC_URL', 'https://blog.patacerta.test')
    setEnv('FRONTEND_URL', undefined)

    const { status, locs, xml } = await getSitemap()

    expect(status).toBe(200)
    expect(locs).toContain('https://blog.patacerta.test/blog')
    expect(locs).toContain('https://blog.patacerta.test/blog/bem-vindo-ao-blog-patacerta')

    const block = xml.split('<url>').find((b) => b.includes('/blog/bem-vindo-ao-blog-patacerta'))!
    expect(block).toContain('<lastmod>2026-12-23</lastmod>')
    expect(block).not.toContain('<changefreq>')
    expect(block).not.toContain('<priority>')
  })

  it('índice do blog usa a data do artigo mais recente (não now)', async () => {
    setEnv('PUBLIC_URL', 'https://blog-index.patacerta.test')
    setEnv('FRONTEND_URL', undefined)

    const { xml } = await getSitemap()
    const indexBlock = xml
      .split('<url>')
      .find((b) => b.includes('<loc>https://blog-index.patacerta.test/blog</loc>'))!
    // O artigo mais recente do repo tem data <= hoje (SEO-08) e o lastmod do
    // índice é essa data, não o instante da geração do XML.
    expect(indexBlock).not.toMatch(/<lastmod>\d{4}-\d{2}-\d{2}T/)
    expect(indexBlock).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/)
  })

  it('exclui drafts do sitemap', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'patacerta-sitemap-blog-'))
    try {
      fs.writeFileSync(
        path.join(dir, 'publicado.md'),
        '---\ntitle: Publicado\ndate: 2026-06-01\n---\n\nCorpo publicado.\n',
        'utf8',
      )
      fs.writeFileSync(
        path.join(dir, 'rascunho.md'),
        '---\ntitle: Rascunho\ndate: 2026-06-02\ndraft: true\n---\n\nCorpo rascunho.\n',
        'utf8',
      )
      process.env.BLOG_CONTENT_DIR = dir
      await cacheDelPrefix('blog:posts:')
      setEnv('PUBLIC_URL', 'https://blog-drafts.patacerta.test')
      setEnv('FRONTEND_URL', undefined)

      const { status, locs } = await getSitemap()

      expect(status).toBe(200)
      expect(locs).toContain('https://blog-drafts.patacerta.test/blog')
      expect(locs).toContain('https://blog-drafts.patacerta.test/blog/publicado')
      expect(locs).not.toContain('https://blog-drafts.patacerta.test/blog/rascunho')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
      await cacheDelPrefix('blog:posts:')
    }
  })

  it('pares via translationOf com slugs diferentes: 2 <url> com alternates reais; sem par → self-only', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'patacerta-sitemap-pairs-'))
    try {
      fs.writeFileSync(
        path.join(dir, 'ola-mundo.md'),
        '---\ntitle: Olá mundo\ndate: 2026-06-01\n---\n\nCorpo PT.\n',
        'utf8',
      )
      fs.mkdirSync(path.join(dir, 'en'))
      fs.writeFileSync(
        path.join(dir, 'en', 'hello-world.md'),
        '---\ntitle: Hello world\ndate: 2026-06-02\nlang: en\ntranslationOf: ola-mundo\n---\n\nEN body.\n',
        'utf8',
      )
      fs.writeFileSync(
        path.join(dir, 'isolado.md'),
        '---\ntitle: Isolado\ndate: 2026-06-03\n---\n\nCorpo isolado.\n',
        'utf8',
      )
      fs.writeFileSync(
        path.join(dir, 'en', 'solo-en.md'),
        '---\ntitle: Solo EN\ndate: 2026-06-04\nlang: en\n---\n\nSolo body.\n',
        'utf8',
      )
      process.env.BLOG_CONTENT_DIR = dir
      await cacheDelPrefix('blog:posts:')
      setEnv('PUBLIC_URL', 'https://pairs.patacerta.test')
      setEnv('FRONTEND_URL', undefined)

      const { status, locs, xml } = await getSitemap()
      expect(status).toBe(200)

      const ptLoc = 'https://pairs.patacerta.test/blog/ola-mundo'
      const enLoc = 'https://pairs.patacerta.test/en/blog/hello-world'
      expect(locs).toContain(ptLoc)
      expect(locs).toContain(enLoc)
      expect(locs).not.toContain('https://pairs.patacerta.test/en/blog/ola-mundo')
      expect(locs).not.toContain('https://pairs.patacerta.test/blog/hello-world')

      const blocks = xml.split('<url>')
      for (const loc of [ptLoc, enLoc]) {
        const block = blocks.find((b) => b.includes(`<loc>${loc}</loc>`))!
        expect(block, `bloco de ${loc}`).toBeTruthy()
        expect(block).toContain(`<xhtml:link rel="alternate" hreflang="pt-PT" href="${ptLoc}"/>`)
        expect(block).toContain(`<xhtml:link rel="alternate" hreflang="en" href="${enLoc}"/>`)
        expect(block).toContain(
          `<xhtml:link rel="alternate" hreflang="x-default" href="${ptLoc}"/>`,
        )
      }

      // PT sem par: alternativa só do próprio idioma.
      const isoLoc = 'https://pairs.patacerta.test/blog/isolado'
      const isoBlock = blocks.find((b) => b.includes(`<loc>${isoLoc}</loc>`))!
      expect(isoBlock).toContain(`<xhtml:link rel="alternate" hreflang="pt-PT" href="${isoLoc}"/>`)
      expect(isoBlock).not.toContain('hreflang="en"')
      expect(isoBlock).not.toContain('x-default')

      // EN sem par: alternativa só EN (não inventa URL PT).
      const soloLoc = 'https://pairs.patacerta.test/en/blog/solo-en'
      const soloBlock = blocks.find((b) => b.includes(`<loc>${soloLoc}</loc>`))!
      expect(soloBlock).toContain(`<xhtml:link rel="alternate" hreflang="en" href="${soloLoc}"/>`)
      expect(soloBlock).not.toContain('hreflang="pt-PT"')
      expect(soloBlock).not.toContain('x-default')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
      await cacheDelPrefix('blog:posts:')
    }
  })
})

// ============================================
// Landings SEO serviço × localização
// ============================================
//
// A sitemap lista `/servicos/<cat>/<dist>` e `/servicos/<cat>/<dist>/<mun>`
// apenas para combinações com ≥1 serviço ACTIVE (de provider activo) e
// categoria activa. Combinações vazias ficam fora (a página existe mas é
// `noindex`), e categorias inactivas também (a landing devolve 404).
describe('GET /sitemap.xml — landings serviço × localização', () => {
  it('inclui distrito e município só para combinações com serviços activos', async () => {
    setEnv('PUBLIC_URL', 'https://landings.patacerta.test')
    setEnv('FRONTEND_URL', undefined)
    serviceFindMany.mockResolvedValue([
      {
        id: 2,
        slug: 'passeios-lisboa',
        updatedAt: new Date('2026-01-02T03:04:05.000Z'),
        category: { nameSlug: 'passeio', isActive: true },
        district: { namePt: 'Lisboa' },
        municipality: { namePt: 'Lisboa' },
      },
      {
        id: 3,
        slug: 'passeios-sintra',
        updatedAt: new Date('2026-01-03T03:04:05.000Z'),
        category: { nameSlug: 'passeio', isActive: true },
        district: { namePt: 'Lisboa' },
        municipality: { namePt: 'Sintra' },
      },
      {
        id: 4,
        slug: 'passeios-braga',
        updatedAt: new Date('2026-01-04T03:04:05.000Z'),
        category: { nameSlug: 'passeio', isActive: true },
        district: { namePt: 'Braga' },
        municipality: { namePt: 'Guimarães' },
      },
      {
        id: 5,
        slug: 'pet-sitting-evora',
        updatedAt: new Date('2026-01-05T03:04:05.000Z'),
        category: { nameSlug: 'pet-sitting', isActive: true },
        district: { namePt: 'Évora' },
        municipality: { namePt: 'Évora' },
      },
    ])

    const { status, locs, xml } = await getSitemap()

    expect(status).toBe(200)
    const landings = locs
      .filter((l) => /\/servicos\/[^/]+\/[^/]+/.test(l))
      .map((l) => l.replace('https://landings.patacerta.test', ''))
      .sort()

    expect(landings).toEqual(
      [
        '/servicos/passeio/lisboa',
        '/servicos/passeio/lisboa/lisboa',
        '/servicos/passeio/lisboa/sintra',
        '/servicos/passeio/braga',
        '/servicos/passeio/braga/guimaraes',
        '/servicos/pet-sitting/evora',
        '/servicos/pet-sitting/evora/evora',
      ].sort(),
    )

    // Um só nó por combinação (2 serviços em Lisboa não duplicam a landing).
    expect(locs.filter((l) => l.endsWith('/servicos/passeio/lisboa'))).toHaveLength(1)
    // Slugs sem acentos (Évora → evora, Guimarães → guimaraes).
    expect(locs.some((l) => /[^\x20-\x7e]/.test(l))).toBe(false)

    // Estrutura (SEO-17): lastmod real = updatedAt dos serviços da landing;
    // sem changefreq/priority (ignorados pelo Google).
    const districtBlock = xml.split('<url>').find((b) => b.includes('/servicos/passeio/braga<'))!
    expect(districtBlock).toContain('<lastmod>2026-01-04T03:04:05.000Z</lastmod>')
    expect(districtBlock).not.toContain('<changefreq>')
    expect(districtBlock).not.toContain('<priority>')
    const municipalityBlock = xml
      .split('<url>')
      .find((b) => b.includes('/servicos/passeio/braga/guimaraes'))!
    expect(municipalityBlock).toContain('<lastmod>2026-01-04T03:04:05.000Z</lastmod>')
    expect(municipalityBlock).not.toContain('<priority>')
  })

  it('landing com vários serviços usa o updatedAt mais recente', async () => {
    setEnv('PUBLIC_URL', 'https://landings-max.patacerta.test')
    setEnv('FRONTEND_URL', undefined)
    serviceFindMany.mockResolvedValue([
      {
        id: 10,
        slug: 'passeio-lisboa-antigo',
        updatedAt: new Date('2026-01-02T03:04:05.000Z'),
        category: { nameSlug: 'passeio', isActive: true },
        district: { namePt: 'Lisboa' },
        municipality: { namePt: 'Lisboa' },
      },
      {
        id: 11,
        slug: 'passeio-lisboa-novo',
        updatedAt: new Date('2026-03-15T10:00:00.000Z'),
        category: { nameSlug: 'passeio', isActive: true },
        district: { namePt: 'Lisboa' },
        municipality: { namePt: 'Sintra' },
      },
    ])

    const { xml } = await getSitemap()
    const block = xml
      .split('<url>')
      .find((b) =>
        b.includes('<loc>https://landings-max.patacerta.test/servicos/passeio/lisboa</loc>'),
      )!
    expect(block).toContain('<lastmod>2026-03-15T10:00:00.000Z</lastmod>')
  })

  it('exclui categorias inactivas e nunca inventa combinações sem serviços', async () => {
    setEnv('PUBLIC_URL', 'https://landings-inactive.patacerta.test')
    setEnv('FRONTEND_URL', undefined)
    serviceFindMany.mockResolvedValue([
      {
        id: 6,
        slug: 'tosquia-lisboa',
        updatedAt: new Date('2026-01-02T03:04:05.000Z'),
        category: { nameSlug: 'tosquia', isActive: false },
        district: { namePt: 'Lisboa' },
        municipality: { namePt: 'Lisboa' },
      },
      {
        id: 7,
        slug: 'passeio-porto',
        updatedAt: new Date('2026-01-02T03:04:05.000Z'),
        category: { nameSlug: 'passeio', isActive: true },
        district: { namePt: 'Porto' },
        municipality: { namePt: 'Porto' },
      },
    ])

    const { locs } = await getSitemap()

    expect(locs).toContain('https://landings-inactive.patacerta.test/servicos/passeio/porto')
    expect(locs).toContain('https://landings-inactive.patacerta.test/servicos/passeio/porto/porto')
    // Categoria inactiva → fora da sitemap.
    expect(locs.some((l) => l.includes('/servicos/tosquia/'))).toBe(false)
    // Sem serviços em Lisboa/Porto para a outra combinação → nada inventado.
    expect(locs.some((l) => l.endsWith('/servicos/passeio/lisboa'))).toBe(false)
    expect(locs.some((l) => l.endsWith('/servicos/pet-sitting/porto'))).toBe(false)
  })
})

// ============================================
// PATA-I18N-1 — URLs EN + alternates hreflang
// ============================================
//
// Cada página lógica é anunciada em PT e em EN, com `<xhtml:link
// rel="alternate">` pt-PT, en e x-default (→ PT). As rotas EN usam os
// caminhos ingleses do mapa (ex.: `/en/search`, `/en/breeder/:slug`).
describe('GET /sitemap.xml — EN + hreflang (PATA-I18N-1)', () => {
  it('emite os pares estáticos PT/EN e o namespace xhtml', async () => {
    setEnv('PUBLIC_URL', 'https://i18n.patacerta.test')
    setEnv('FRONTEND_URL', undefined)

    const { status, locs, xml } = await getSitemap()

    expect(status).toBe(200)
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"')

    const expectedEn = [
      '/en',
      '/en/search',
      '/en/search?tipo=servicos',
      '/en/breed-simulator',
      '/en/blog',
      '/en/faq',
      '/en/about',
      '/en/terms',
      '/en/privacy',
      '/en/payment-terms',
      '/en/request-service',
    ]
    for (const path of expectedEn) {
      expect(locs, `falta ${path}`).toContain(`https://i18n.patacerta.test${path}`)
    }
    // GEO fase 1: /sobre (PT) ↔ /en/about (EN) — página de entidade/EEAT.
    expect(locs).toContain('https://i18n.patacerta.test/sobre')
    // SEO-18g: /feedback é noindex (formulário) e não entra na sitemap.
    expect(locs).not.toContain('https://i18n.patacerta.test/feedback')
    expect(locs).not.toContain('https://i18n.patacerta.test/en/feedback')

    // Par estático: a entrada PT e a EN partilham os mesmos 3 alternates.
    const ptBlock = xml
      .split('<url>')
      .find((b) => b.includes('<loc>https://i18n.patacerta.test/</loc>'))!
    const enBlock = xml
      .split('<url>')
      .find((b) => b.includes('<loc>https://i18n.patacerta.test/en</loc>'))!
    for (const block of [ptBlock, enBlock]) {
      expect(block).toContain(
        '<xhtml:link rel="alternate" hreflang="pt-PT" href="https://i18n.patacerta.test/"/>',
      )
      expect(block).toContain(
        '<xhtml:link rel="alternate" hreflang="en" href="https://i18n.patacerta.test/en"/>',
      )
      expect(block).toContain(
        '<xhtml:link rel="alternate" hreflang="x-default" href="https://i18n.patacerta.test/"/>',
      )
    }
  })

  it('SEO-17: nenhuma entrada tem changefreq/priority e as estáticas não usam now', async () => {
    setEnv('PUBLIC_URL', 'https://seo17.patacerta.test')
    setEnv('FRONTEND_URL', undefined)

    const { status, xml, locs } = await getSitemap()

    expect(status).toBe(200)
    expect(xml).not.toContain('<changefreq>')
    expect(xml).not.toContain('<priority>')
    // Todas as entradas levam lastmod (uma por <url>).
    expect((xml.match(/<lastmod>/g) ?? []).length).toBe((xml.match(/<url>/g) ?? []).length)
    // Home estática: data fixa de conteúdo, não o timestamp da geração.
    const homeBlock = xml
      .split('<url>')
      .find((b) => b.includes('<loc>https://seo17.patacerta.test/</loc>'))!
    expect(homeBlock).toContain('<lastmod>2026-12-25</lastmod>')
    expect(locs).toContain('https://seo17.patacerta.test/pedir-servico')
  })

  it('emite entradas EN dinâmicas (criador, serviço, landing, blog) com alternates', async () => {
    setEnv('PUBLIC_URL', 'https://i18n-dyn.patacerta.test')
    setEnv('FRONTEND_URL', undefined)

    const { locs, xml } = await getSitemap()

    expect(locs).toContain('https://i18n-dyn.patacerta.test/en/breeder/canil-do-norte')
    expect(locs).toContain('https://i18n-dyn.patacerta.test/en/services/passeios-da-dora')
    expect(locs).toContain('https://i18n-dyn.patacerta.test/en/services/passeio/lisboa')
    expect(locs).toContain('https://i18n-dyn.patacerta.test/en/services/passeio/lisboa/lisboa')
    // Par real via `translationOf`: PT e EN com slugs diferentes, ambos
    // anunciados com os 3 alternates a apontar para os slugs reais.
    expect(locs).not.toContain(
      'https://i18n-dyn.patacerta.test/en/blog/bem-vindo-ao-blog-patacerta',
    )
    const ptLoc = 'https://i18n-dyn.patacerta.test/blog/bem-vindo-ao-blog-patacerta'
    const enLoc = 'https://i18n-dyn.patacerta.test/en/blog/welcome-to-patacerta-blog'
    expect(locs).toContain(enLoc)
    for (const block of [
      xml.split('<url>').find((b) => b.includes(`<loc>${ptLoc}</loc>`))!,
      xml.split('<url>').find((b) => b.includes(`<loc>${enLoc}</loc>`))!,
    ]) {
      expect(block).toContain(`<xhtml:link rel="alternate" hreflang="pt-PT" href="${ptLoc}"/>`)
      expect(block).toContain(`<xhtml:link rel="alternate" hreflang="en" href="${enLoc}"/>`)
      expect(block).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${ptLoc}"/>`)
    }

    const breederEn = xml
      .split('<url>')
      .find((b) =>
        b.includes('<loc>https://i18n-dyn.patacerta.test/en/breeder/canil-do-norte</loc>'),
      )!
    expect(breederEn).toContain('href="https://i18n-dyn.patacerta.test/criador/canil-do-norte"')
    expect(breederEn).toContain('hreflang="x-default"')
  })
})
