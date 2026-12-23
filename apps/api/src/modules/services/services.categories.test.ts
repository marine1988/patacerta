// ============================================
// PataCerta — Service Categories Tests
// ============================================
//
// Cobre a mudança de produto «activar tosquia e adicionar pet-hotel e
// visitas-diarias»:
//   1. `listActiveCategories` devolve SÓ as categorias activas, pela ordem
//      alfabética de `name_pt`, e nunca as inactivas (veterinario,
//      transporte, fotografia, outro).
//   2. Contrato de dados: a migração 00005 e o `serviceCategoriesData` do
//      seed têm de concordar (6 activas, as outras 4 inactivas). Sem
//      Postgres nesta máquina, o teste lê os dois ficheiros e compara as
//      listas — se um deles ficar para trás, o teste falha.

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Request, Response, NextFunction } from 'express'

// ─── Mocks ───────────────────────────────────────────────────────────

const serviceCategoryFindMany = vi.fn()

vi.mock('../../lib/prisma.js', () => ({
  prisma: {
    serviceCategory: { findMany: (...args: unknown[]) => serviceCategoryFindMany(...args) },
  },
}))

const cacheGetOrSet = vi.fn()

vi.mock('../../lib/cache.js', () => ({
  // Sem Redis no teste: o loader é sempre invocado (cache miss).
  cacheGetOrSet: (...args: unknown[]) => cacheGetOrSet(...args),
}))

import { listActiveCategories } from './services.controller.js'

// ─── Helpers ─────────────────────────────────────────────────────────

const ACTIVE_ROWS = [
  { id: 1, nameSlug: 'passeio', namePt: 'Passeio de Cães' },
  { id: 2, nameSlug: 'pet-sitting', namePt: 'Pet Sitting' },
  { id: 9, nameSlug: 'pet-hotel', namePt: 'Pet Hotel / Hospedagem' },
  { id: 4, nameSlug: 'tosquia', namePt: 'Tosquia / Grooming' },
  { id: 3, nameSlug: 'treino', namePt: 'Treino / Comportamento' },
  { id: 10, nameSlug: 'visitas-diarias', namePt: 'Visitas Diárias' },
]

const ACTIVE_SLUGS = ACTIVE_ROWS.map((r) => r.nameSlug).sort()

function makeRes() {
  const res = {
    set: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  }
  return res as unknown as Response & {
    set: ReturnType<typeof vi.fn>
    json: ReturnType<typeof vi.fn>
  }
}

async function invoke(
  handler: (req: Request, res: Response, next: NextFunction) => void,
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  handler(req, res, next)
  const resJson = (res as unknown as { json: ReturnType<typeof vi.fn> }).json
  for (let i = 0; i < 50; i++) {
    if (resJson.mock.calls.length > 0) return
    await new Promise((r) => setImmediate(r))
  }
}

// ─── Setup ───────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks()
  cacheGetOrSet.mockImplementation((_key: string, _ttl: number, loader: () => Promise<unknown>) =>
    loader(),
  )
  serviceCategoryFindMany.mockResolvedValue(ACTIVE_ROWS)
})

// ─── listActiveCategories ────────────────────────────────────────────

describe('listActiveCategories', () => {
  it('devolve as 6 categorias activas (incluindo tosquia, pet-hotel, visitas-diarias)', async () => {
    const req = {} as Request
    const res = makeRes()
    const next = vi.fn()

    await invoke(listActiveCategories, req, res, next)

    expect(next).not.toHaveBeenCalled()
    const payload = res.json.mock.calls[0]?.[0] as Array<{ nameSlug: string }>
    expect(payload.map((c) => c.nameSlug).sort()).toEqual(ACTIVE_SLUGS)
    expect(payload).toHaveLength(6)
    expect(ACTIVE_SLUGS).toEqual([
      'passeio',
      'pet-hotel',
      'pet-sitting',
      'tosquia',
      'treino',
      'visitas-diarias',
    ])
  })

  it('consulta a BD só com isActive = true (nunca as inactivas)', async () => {
    const res = makeRes()
    await invoke(listActiveCategories, {} as Request, res, vi.fn())

    expect(serviceCategoryFindMany).toHaveBeenCalledTimes(1)
    const arg = serviceCategoryFindMany.mock.calls[0]?.[0] as {
      where: { isActive: boolean }
      orderBy: { namePt: string }
      select: Record<string, boolean>
    }
    expect(arg.where).toEqual({ isActive: true })
    expect(arg.orderBy).toEqual({ namePt: 'asc' })
    expect(arg.select).toEqual({ id: true, nameSlug: true, namePt: true })
  })

  it('usa a chave de cache v2 (invalida a lista antiga de 3 categorias)', async () => {
    await invoke(listActiveCategories, {} as Request, makeRes(), vi.fn())

    expect(cacheGetOrSet).toHaveBeenCalledTimes(1)
    expect(cacheGetOrSet.mock.calls[0]?.[0]).toBe('services:active-categories:v2')
  })

  it('define Cache-Control público de 1h', async () => {
    const res = makeRes()
    await invoke(listActiveCategories, {} as Request, res, vi.fn())
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'public, max-age=3600')
  })
})

// ─── Contrato de dados: migração + seed ──────────────────────────────

const here = dirname(fileURLToPath(import.meta.url))
const apiRoot = join(here, '..', '..', '..')
const migrationPath = join(
  apiRoot,
  'prisma',
  'migrations',
  '00005_add_extra_service_categories',
  'migration.sql',
)
const seedPath = join(apiRoot, 'prisma', 'seed.ts')

/** Slugs activados pela migração (linhas VALUES do upsert). */
function parseMigrationSlugs(sql: string): Array<{ slug: string; active: boolean }> {
  const rows: Array<{ slug: string; active: boolean }> = []
  const re = /\('([a-z-]+)',\s*'[^']*',\s*(true|false)\)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(sql)) !== null) {
    rows.push({ slug: m[1]!, active: m[2] === 'true' })
  }
  return rows
}

/** Slugs + isActive declarados em `serviceCategoriesData` do seed. */
function parseSeedCategories(source: string): Array<{ slug: string; active: boolean }> {
  const block = source.match(/const serviceCategoriesData = \[([\s\S]*?)\n {2}\]/)
  if (!block) throw new Error('serviceCategoriesData não encontrado em prisma/seed.ts')
  const rows: Array<{ slug: string; active: boolean }> = []
  const re = /\{\s*nameSlug:\s*'([a-z-]+)',\s*namePt:\s*'[^']*',\s*isActive:\s*(true|false)\s*\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(block[1]!)) !== null) {
    rows.push({ slug: m[1]!, active: m[2] === 'true' })
  }
  return rows
}

describe('migração 00005 + seed — contrato de dados', () => {
  const migrationSql = readFileSync(migrationPath, 'utf8')
  const seedSource = readFileSync(seedPath, 'utf8')

  it('a migração é idempotente (upsert por name_slug)', () => {
    expect(migrationSql).toMatch(/ON CONFLICT \("name_slug"\) DO UPDATE/i)
    expect(migrationSql).toMatch(/SET\s+"name_pt" = EXCLUDED\."name_pt"/i)
    expect(migrationSql).toMatch(/"is_active" = true/i)
  })

  it('a migração activa exactamente tosquia, pet-hotel e visitas-diarias', () => {
    const rows = parseMigrationSlugs(migrationSql)
    expect(rows).toEqual([
      { slug: 'tosquia', active: true },
      { slug: 'pet-hotel', active: true },
      { slug: 'visitas-diarias', active: true },
    ])
  })

  it('o seed tem 6 activas e mantém as 4 não pedidas inactivas', () => {
    const rows = parseSeedCategories(seedSource)
    const active = rows.filter((r) => r.active).map((r) => r.slug)
    const inactive = rows.filter((r) => !r.active).map((r) => r.slug)

    expect(active).toEqual([
      'passeio',
      'pet-sitting',
      'treino',
      'tosquia',
      'pet-hotel',
      'visitas-diarias',
    ])
    expect(inactive).toEqual(['veterinario', 'transporte', 'fotografia', 'outro'])
  })

  it('migração e seed concordam nas 3 categorias novas', () => {
    const seeded = parseSeedCategories(seedSource).filter((r) => r.active)
    const migrated = parseMigrationSlugs(migrationSql)

    for (const slug of ['tosquia', 'pet-hotel', 'visitas-diarias']) {
      expect(seeded.find((r) => r.slug === slug)?.active, `seed ${slug}`).toBe(true)
      expect(migrated.find((r) => r.slug === slug)?.active, `migração ${slug}`).toBe(true)
    }
  })
})
