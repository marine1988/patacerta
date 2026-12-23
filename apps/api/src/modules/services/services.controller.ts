// ============================================
// PataCerta — Services Controller
// ============================================
//
// Scope (PR-2 + PR-3):
//   - Owner/provider CRUD of their own service listings.
//   - Status transitions: DRAFT → ACTIVE → PAUSED, ACTIVE/PAUSED → SUSPENDED (admin-only elsewhere).
//   - Photo management (multer + sharp resize, MinIO storage).
//   - Best-effort geocoding on create/update (via lib/geocoding).
//   - Public listing / detail / map endpoints.
//   - Contact (polymorphic Thread: serviceId branch) + reports.
//
// Admin moderation (list/resolve/dismiss/suspend) lives in the admin module.
//
// Convention notes (kept in sync with the other API modules):
//   - No separate *.service.ts / *.dto.ts; controllers own the business
//     logic, Zod schemas live in @patacerta/shared.
//   - Ownership checks run inside the controller using req.user.userId.
//   - `asyncHandler` wraps every handler; never use try/catch.
//   - AppError(status, msg, code) for all user-facing errors.

import type { Request, Response } from 'express'
import multer from 'multer'
import { createSafeSharp } from '../../lib/sharp-safe.js'
import { randomUUID } from 'node:crypto'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../middleware/error-handler.js'
import { asyncHandler, parseId, paginatedResponse } from '../../lib/helpers.js'
import { uploadFile, deleteByRef } from '../../lib/minio.js'
import { assertFileKind } from '../../lib/file-validation.js'
import { generateServiceSlug } from '../../lib/service-slug.js'
import { isNumericId } from '../../lib/slugify.js'
import { logAudit } from '../../lib/audit.js'
import { geocodeService } from '../../lib/geocoding.js'
import { cacheGetOrSet } from '../../lib/cache.js'
import { invalidateFeaturedCache } from '../home/home.controller.js'
import {
  SERVICE_STATUS_TRANSITIONS,
  ServiceStatus,
  type ContactServiceInput,
  type CreateServiceInput,
  type ListServicesQuery,
  type MapServicesQuery,
  type ReorderServicePhotosInput,
  type ReportServiceInput,
  type UpdateServiceInput,
} from '@patacerta/shared'
import { Prisma } from '@prisma/client'

const MAX_PHOTOS_PER_SERVICE = 8
const PHOTO_MAX_DIMENSION = 1600
const PHOTO_JPEG_QUALITY = 85

// ── Multer config (photos) ────────────────────────────────────────────
// 2MB limit is enforced pre-sharp; sharp then resizes to 1600px max side
// and re-encodes to JPEG q85. We accept up to 8 files in a single request.

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fieldNameSize: 100,
    fieldSize: 1024,
    fields: 10,
    fileSize: 2 * 1024 * 1024,
    files: MAX_PHOTOS_PER_SERVICE,
    parts: 32,
    headerPairs: 50,
    fieldNestingDepth: 1,
    fieldArrayIndexLimit: 100,
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (allowed.includes(file.mimetype)) {
      cb(null, true)
    } else {
      cb(
        new AppError(
          400,
          'Tipo de ficheiro não suportado. Use JPG, PNG ou WebP.',
          'INVALID_FILE_TYPE',
        ) as unknown as Error,
      )
    }
  },
}).array('photos', MAX_PHOTOS_PER_SERVICE)

function runPhotoMulter(req: Request, res: Response): Promise<void> {
  return new Promise((resolve, reject) => {
    photoUpload(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return reject(new AppError(400, 'Cada foto pode ter no máximo 2 MB', 'FILE_TOO_LARGE'))
          }
          if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
            return reject(
              new AppError(
                400,
                `Máximo ${MAX_PHOTOS_PER_SERVICE} fotos por anúncio`,
                'TOO_MANY_PHOTOS',
              ),
            )
          }
          return reject(new AppError(400, 'Pedido multipart inválido', 'INVALID_MULTIPART'))
        }
        return reject(err)
      }
      resolve()
    })
  })
}

// ── Role promotion ───────────────────────────────────────────────────
// First time a user creates a service, we promote OWNER → SERVICE_PROVIDER.
// Admins and breeders keep their existing role.

async function promoteToServiceProviderIfNeeded(userId: number): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
  if (!user) return
  if (user.role === 'OWNER') {
    await prisma.user.update({ where: { id: userId }, data: { role: 'SERVICE_PROVIDER' } })
  }
}

// ── Helpers ──────────────────────────────────────────────────────────

async function loadOwnedService(serviceId: number, userId: number) {
  const service = await prisma.service.findUnique({ where: { id: serviceId } })
  if (!service) throw new AppError(404, 'Anúncio não encontrado', 'SERVICE_NOT_FOUND')
  if (service.providerId !== userId) {
    throw new AppError(403, 'Sem permissão para este anúncio', 'FORBIDDEN')
  }
  return service
}

async function syncCoverageAreas(serviceId: number, municipalityIds: number[]): Promise<void> {
  // Replace-all strategy — small set (max 10), simpler than diffing.
  // Envolvido em $transaction para evitar estado inconsistente (coberturas
  // apagadas mas novas por inserir) se a segunda query falhar.
  await prisma.$transaction(async (tx) => {
    await tx.serviceCoverage.deleteMany({ where: { serviceId } })
    if (municipalityIds.length === 0) return
    await tx.serviceCoverage.createMany({
      data: municipalityIds.map((municipalityId) => ({ serviceId, municipalityId })),
      skipDuplicates: true,
    })
  })
}

function publicServiceSelect() {
  return {
    id: true,
    slug: true,
    providerId: true,
    categoryId: true,
    title: true,
    description: true,
    priceCents: true,
    priceUnit: true,
    currency: true,
    districtId: true,
    municipalityId: true,
    addressLine: true,
    latitude: true,
    longitude: true,
    geocodedAt: true,
    geocodeSource: true,
    serviceRadiusKm: true,
    status: true,
    website: true,
    phone: true,
    avgRating: true,
    reviewCount: true,
    publishedAt: true,
    createdAt: true,
    updatedAt: true,
    languages: true,
    amenities: true,
    servicesOffered: true,
    maxDogs: true,
    photos: {
      select: { id: true, url: true, sortOrder: true },
      orderBy: { sortOrder: 'asc' as const },
    },
    coverageAreas: {
      select: { municipalityId: true },
    },
    category: {
      select: { id: true, nameSlug: true, namePt: true },
    },
    district: { select: { id: true, namePt: true } },
    municipality: { select: { id: true, namePt: true } },
  }
}

// ─────────────────────────────────────────────────────────────────────
// Handlers
// ─────────────────────────────────────────────────────────────────────

/**
 * POST /api/services
 * Create a new service listing (status=DRAFT).
 * Geocoding is attempted best-effort; failures never block creation.
 */
export const createService = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const input = req.body as CreateServiceInput

  // Validate category exists & is active
  const category = await prisma.serviceCategory.findUnique({
    where: { id: input.categoryId },
    select: { id: true, isActive: true },
  })
  if (!category || !category.isActive) {
    throw new AppError(400, 'Categoria inválida ou inactiva', 'INVALID_CATEGORY')
  }

  // Validate municipality belongs to district
  const municipality = await prisma.municipality.findUnique({
    where: { id: input.municipalityId },
    select: { districtId: true },
  })
  if (!municipality || municipality.districtId !== input.districtId) {
    throw new AppError(400, 'O concelho não pertence ao distrito indicado', 'MUNICIPALITY_MISMATCH')
  }

  // Validate coverage municipalities (if any)
  const coverageIds = input.coverageMunicipalityIds ?? []
  if (coverageIds.length > 0) {
    const count = await prisma.municipality.count({ where: { id: { in: coverageIds } } })
    if (count !== coverageIds.length) {
      throw new AppError(400, 'Concelhos de cobertura inválidos', 'INVALID_COVERAGE')
    }
  }

  // Best-effort geocoding
  const geo = await geocodeService({
    addressLine: input.addressLine ?? null,
    districtId: input.districtId,
    municipalityId: input.municipalityId,
  })

  const slug = await generateServiceSlug(input.title)

  const service = await prisma.service.create({
    data: {
      providerId: userId,
      categoryId: input.categoryId,
      title: input.title,
      slug,
      description: input.description,
      priceCents: input.priceCents,
      priceUnit: input.priceUnit,
      districtId: input.districtId,
      municipalityId: input.municipalityId,
      addressLine: input.addressLine || null,
      latitude: geo.latitude,
      longitude: geo.longitude,
      geocodedAt: geo.source !== 'none' ? new Date() : null,
      geocodeSource: geo.source !== 'none' ? geo.source : null,
      serviceRadiusKm: input.serviceRadiusKm ?? null,
      website: input.website || null,
      phone: input.phone || null,
      languages: input.languages ?? [],
      amenities: input.amenities ?? [],
      servicesOffered: input.servicesOffered ?? [],
      maxDogs: input.maxDogs ?? null,
    },
  })

  await syncCoverageAreas(service.id, coverageIds)
  await promoteToServiceProviderIfNeeded(userId)

  await logAudit({
    userId,
    action: 'service.create',
    entity: 'service',
    entityId: service.id,
    details: JSON.stringify({ title: service.title, categoryId: service.categoryId }),
    ipAddress: req.ip,
  })

  const full = await prisma.service.findUnique({
    where: { id: service.id },
    select: publicServiceSelect(),
  })

  res.status(201).json(full)
})

/**
 * PATCH /api/services/:serviceId
 * Full free edit — no edit window, no tombstone.
 * Re-geocodes when address/district/municipality change.
 */
export const updateService = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  const input = req.body as UpdateServiceInput

  const existing = await loadOwnedService(serviceId, userId)

  if (input.categoryId && input.categoryId !== existing.categoryId) {
    const category = await prisma.serviceCategory.findUnique({
      where: { id: input.categoryId },
      select: { isActive: true },
    })
    if (!category || !category.isActive) {
      throw new AppError(400, 'Categoria inválida ou inactiva', 'INVALID_CATEGORY')
    }
  }

  // If district or municipality change together, validate consistency.
  const nextDistrictId = input.districtId ?? existing.districtId
  const nextMunicipalityId = input.municipalityId ?? existing.municipalityId
  if (input.districtId || input.municipalityId) {
    const municipality = await prisma.municipality.findUnique({
      where: { id: nextMunicipalityId },
      select: { districtId: true },
    })
    if (!municipality || municipality.districtId !== nextDistrictId) {
      throw new AppError(
        400,
        'O concelho não pertence ao distrito indicado',
        'MUNICIPALITY_MISMATCH',
      )
    }
  }

  if (input.coverageMunicipalityIds && input.coverageMunicipalityIds.length > 0) {
    const count = await prisma.municipality.count({
      where: { id: { in: input.coverageMunicipalityIds } },
    })
    if (count !== input.coverageMunicipalityIds.length) {
      throw new AppError(400, 'Concelhos de cobertura inválidos', 'INVALID_COVERAGE')
    }
  }

  const locationChanged =
    input.districtId !== undefined ||
    input.municipalityId !== undefined ||
    input.addressLine !== undefined

  const data: Record<string, unknown> = {}
  if (input.categoryId !== undefined) data.categoryId = input.categoryId
  if (input.title !== undefined) data.title = input.title
  if (input.description !== undefined) data.description = input.description
  if (input.priceCents !== undefined) data.priceCents = input.priceCents
  if (input.priceUnit !== undefined) data.priceUnit = input.priceUnit
  if (input.districtId !== undefined) data.districtId = input.districtId
  if (input.municipalityId !== undefined) data.municipalityId = input.municipalityId
  if (input.addressLine !== undefined) data.addressLine = input.addressLine || null
  if (input.serviceRadiusKm !== undefined) data.serviceRadiusKm = input.serviceRadiusKm
  if (input.website !== undefined) data.website = input.website || null
  if (input.phone !== undefined) data.phone = input.phone || null
  if (input.languages !== undefined) data.languages = input.languages
  if (input.amenities !== undefined) data.amenities = input.amenities
  if (input.servicesOffered !== undefined) data.servicesOffered = input.servicesOffered
  // `null` limpa o valor (PATCH parcial); `undefined` não toca.
  if (input.maxDogs !== undefined) data.maxDogs = input.maxDogs

  if (locationChanged) {
    // Disambiguar: `input.addressLine === undefined` significa "nao
    // tocar" (usar valor anterior); `input.addressLine === ""` ou null
    // significa "limpar" e re-geocodar so' com distrito/concelho. O
    // codigo anterior fazia `data.addressLine ?? existing.addressLine`,
    // que apos a normalizacao `"" => null` perdia o sinal de "limpar"
    // e voltava a usar a morada antiga.
    const addressForGeocode: string | null =
      input.addressLine !== undefined
        ? input.addressLine
          ? input.addressLine
          : null
        : existing.addressLine
    const geo = await geocodeService({
      addressLine: addressForGeocode,
      districtId: nextDistrictId,
      municipalityId: nextMunicipalityId,
    })
    data.latitude = geo.latitude
    data.longitude = geo.longitude
    data.geocodedAt = geo.source !== 'none' ? new Date() : null
    data.geocodeSource = geo.source !== 'none' ? geo.source : null
  }

  await prisma.service.update({ where: { id: serviceId }, data })

  if (input.coverageMunicipalityIds !== undefined) {
    await syncCoverageAreas(serviceId, input.coverageMunicipalityIds)
  }

  await logAudit({
    userId,
    action: 'service.update',
    entity: 'service',
    entityId: serviceId,
    ipAddress: req.ip,
  })

  // Invalidar cache de destaques quando a edicao afecta o que o publico
  // ve' no carrossel da homepage. Se o servico nao estava ACTIVE, nao
  // aparecia la' e nao ha nada a invalidar. Se nada de visivel mudou
  // (so coverage / radius), o cache continua valido.
  const visibleFieldChanged =
    input.title !== undefined ||
    input.description !== undefined ||
    input.priceCents !== undefined ||
    input.priceUnit !== undefined ||
    input.categoryId !== undefined ||
    input.languages !== undefined ||
    input.amenities !== undefined ||
    input.servicesOffered !== undefined ||
    input.maxDogs !== undefined ||
    locationChanged
  if (existing.status === 'ACTIVE' && visibleFieldChanged) {
    await invalidateFeaturedCache().catch(() => undefined)
  }

  const full = await prisma.service.findUnique({
    where: { id: serviceId },
    select: publicServiceSelect(),
  })
  res.json(full)
})

/**
 * POST /api/services/:serviceId/publish — DRAFT/PAUSED → ACTIVE
 */
export const publishService = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  const existing = await loadOwnedService(serviceId, userId)

  const allowed = SERVICE_STATUS_TRANSITIONS[existing.status] ?? []
  if (!allowed.includes(ServiceStatus.ACTIVE)) {
    throw new AppError(
      400,
      `Não é possível publicar um anúncio com estado ${existing.status}`,
      'INVALID_STATUS_TRANSITION',
    )
  }

  // Require at least one photo to publish.
  const photoCount = await prisma.servicePhoto.count({ where: { serviceId } })
  if (photoCount === 0) {
    throw new AppError(400, 'Adicione pelo menos uma foto antes de publicar', 'NO_PHOTOS')
  }

  await prisma.service.update({
    where: { id: serviceId },
    data: {
      status: 'ACTIVE',
      publishedAt: existing.publishedAt ?? new Date(),
    },
  })

  await logAudit({
    userId,
    action: 'service.publish',
    entity: 'service',
    entityId: serviceId,
    ipAddress: req.ip,
  })

  // Servico passa a aparecer no listing publico — invalidar cache de
  // destaques (na homepage) para reflectir o novo elenco potencial.
  await invalidateFeaturedCache().catch(() => undefined)

  res.json({ ok: true, status: 'ACTIVE' })
})

/**
 * POST /api/services/:serviceId/pause — ACTIVE → PAUSED
 */
export const pauseService = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  const existing = await loadOwnedService(serviceId, userId)

  const allowed = SERVICE_STATUS_TRANSITIONS[existing.status] ?? []
  if (!allowed.includes(ServiceStatus.PAUSED)) {
    throw new AppError(
      400,
      `Não é possível pausar um anúncio com estado ${existing.status}`,
      'INVALID_STATUS_TRANSITION',
    )
  }

  await prisma.service.update({
    where: { id: serviceId },
    // featuredUntil: null — se o servico estava destacado, ao pausar
    // deixa de fazer sentido continuar na homepage. Sem este reset, o
    // link no carrossel apontava para um servico cuja query publica
    // (status='ACTIVE') ja' nao devolvia. Mesmo padrao em
    // adminSuspendService no admin controller.
    data: { status: 'PAUSED', featuredUntil: null },
  })

  await logAudit({
    userId,
    action: 'service.pause',
    entity: 'service',
    entityId: serviceId,
    ipAddress: req.ip,
  })

  // Invalida o cache de destaques best-effort. Tambem invalida porque
  // o servico deixa de aparecer no listing publico — a homepage e' o
  // consumidor mais sensivel.
  await invalidateFeaturedCache().catch(() => undefined)

  res.json({ ok: true, status: 'PAUSED' })
})

/**
 * DELETE /api/services/:serviceId
 * Soft-delete: transition to SUSPENDED with a removed_reason (owner-initiated).
 * We keep the row for audit/messaging continuity.
 */
export const deleteService = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  const existing = await loadOwnedService(serviceId, userId)

  if (existing.status === 'SUSPENDED') {
    throw new AppError(400, 'Anúncio já se encontra removido', 'ALREADY_REMOVED')
  }

  await prisma.service.update({
    where: { id: serviceId },
    // featuredUntil: null — mesmo padrao que pauseService e que
    // adminSuspendService (admin path). Sem isto, um servico destacado
    // que o owner removia ficava na homepage ate' a window expirar.
    data: {
      status: 'SUSPENDED',
      removedAt: new Date(),
      removedReason: 'Removido pelo anunciante',
      featuredUntil: null,
    },
  })

  await logAudit({
    userId,
    action: 'service.delete',
    entity: 'service',
    entityId: serviceId,
    ipAddress: req.ip,
  })

  // Best-effort: o TTL do cache (~5min) acabaria por reconciliar mas
  // entretanto o link na homepage levaria a 404 publico.
  await invalidateFeaturedCache().catch(() => undefined)

  res.status(204).send()
})

/**
 * GET /api/services/mine — list the authenticated user's own services
 *
 * Pagina pouco (default 50, max 100) apenas para impedir payloads gigantes
 * em casos patologicos. Clientes existentes continuam a receber o envelope
 * `{ data }`; `meta` e' informativo.
 */
export const getMyServices = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const rawPage = Number(req.query.page)
  const rawLimit = Number(req.query.limit)
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 100) : 50

  const [services, total] = await Promise.all([
    prisma.service.findMany({
      where: { providerId: userId },
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      select: publicServiceSelect(),
    }),
    prisma.service.count({ where: { providerId: userId } }),
  ])

  res.json({
    data: services,
    meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  })
})

/**
 * GET /api/services/mine/:serviceId — owner view (any status)
 */
export const getMyServiceById = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  await loadOwnedService(serviceId, userId) // authorization guard
  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: publicServiceSelect(),
  })
  res.json(service)
})

// ─────────────────────────────────────────────────────────────────────
// Photos
// ─────────────────────────────────────────────────────────────────────

/**
 * POST /api/services/:serviceId/photos
 * Upload 1..N photos. Each is resized (max 1600px side) and re-encoded to JPEG q85.
 * Enforces the 8-photos-per-service cap, counting existing + incoming.
 */
export const uploadPhotos = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  await loadOwnedService(serviceId, userId)

  await runPhotoMulter(req, res)

  const files = (req.files as Express.Multer.File[] | undefined) ?? []
  if (files.length === 0) {
    throw new AppError(400, 'Nenhuma foto enviada', 'NO_FILES')
  }

  // Defence-in-depth: validate magic bytes per file before sharp re-encodes.
  // Multer's fileFilter trusts the client's mimetype header which is spoofable.
  for (const f of files) {
    assertFileKind(f.buffer, ['image/jpeg', 'image/png', 'image/webp'])
  }

  const existingCount = await prisma.servicePhoto.count({ where: { serviceId } })
  if (existingCount + files.length > MAX_PHOTOS_PER_SERVICE) {
    throw new AppError(
      400,
      `Máximo ${MAX_PHOTOS_PER_SERVICE} fotos por anúncio (tem ${existingCount})`,
      'TOO_MANY_PHOTOS',
    )
  }

  // Highest current sortOrder — append new photos after it.
  const last = await prisma.servicePhoto.findFirst({
    where: { serviceId },
    orderBy: { sortOrder: 'desc' },
    select: { sortOrder: true },
  })
  const baseSort = (last?.sortOrder ?? -1) + 1

  // Paraleliza pipeline sharp + upload S3 + create row por foto. Ver
  // breeders.controller para racional. Schema do controller já valida N≤10.
  const created = await Promise.all(
    files.map(async (file, i) => {
      const buffer = await (
        await createSafeSharp(file.buffer)
      )
        .rotate() // honour EXIF orientation
        .resize({
          width: PHOTO_MAX_DIMENSION,
          height: PHOTO_MAX_DIMENSION,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality: PHOTO_JPEG_QUALITY, mozjpeg: true })
        .toBuffer()

      const objectName = `services/${serviceId}/photo-${randomUUID()}.jpg`
      const url = await uploadFile(objectName, buffer, 'image/jpeg')

      return prisma.servicePhoto.create({
        data: { serviceId, url, sortOrder: baseSort + i },
        select: { id: true, url: true, sortOrder: true },
      })
    }),
  )

  await logAudit({
    userId,
    action: 'service.photos.upload',
    entity: 'service',
    entityId: serviceId,
    details: JSON.stringify({ count: created.length }),
    ipAddress: req.ip,
  })

  res.status(201).json({ data: created })
})

/**
 * DELETE /api/services/:serviceId/photos/:photoId
 */
export const deletePhoto = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  const photoId = parseId(req.params.photoId)
  await loadOwnedService(serviceId, userId)

  const photo = await prisma.servicePhoto.findFirst({
    where: { id: photoId, serviceId },
  })
  if (!photo) throw new AppError(404, 'Foto não encontrada', 'PHOTO_NOT_FOUND')

  // Resolve bucket + objectName centralmente — ver lib/minio:parseStorageRef.
  await deleteByRef(photo.url).catch(() => {
    // Best-effort — don't block DB deletion if MinIO is momentarily unavailable.
  })

  await prisma.servicePhoto.delete({ where: { id: photoId } })

  await logAudit({
    userId,
    action: 'service.photos.delete',
    entity: 'service',
    entityId: serviceId,
    details: JSON.stringify({ photoId }),
    ipAddress: req.ip,
  })

  res.status(204).send()
})

/**
 * PATCH /api/services/:serviceId/photos/reorder
 *
 * Aplica nova ordem (sortOrder=0..N) às fotos do serviço.
 * O cliente envia a lista completa `photoIds` na ordem desejada;
 * o backend valida que é exactamente o mesmo conjunto que existe em DB
 * (sem ids extras, sem duplicados, sem omissões) e aplica a transacção.
 */
export const reorderPhotos = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  await loadOwnedService(serviceId, userId)

  const { photoIds } = req.body as ReorderServicePhotosInput

  // Detectar duplicados antes de tocar na DB.
  const uniqueIds = new Set(photoIds)
  if (uniqueIds.size !== photoIds.length) {
    throw new AppError(400, 'A lista de fotos contém duplicados', 'PHOTOS_REORDER_DUPLICATES')
  }

  const existing = await prisma.servicePhoto.findMany({
    where: { serviceId },
    select: { id: true },
  })
  const existingIds = new Set(existing.map((p) => p.id))

  if (existing.length !== photoIds.length) {
    throw new AppError(
      400,
      'A lista não corresponde às fotos actuais. Recarregue a página.',
      'PHOTOS_REORDER_MISMATCH',
    )
  }
  for (const id of photoIds) {
    if (!existingIds.has(id)) {
      throw new AppError(
        400,
        'A lista contém fotos que não pertencem a este anúncio.',
        'PHOTOS_REORDER_INVALID_ID',
      )
    }
  }

  // Aplica em transacção; usa offset temporário para evitar colisões
  // ao subir o sortOrder se houvesse unique-key (não há, mas mantemos atomicidade).
  await prisma.$transaction(
    photoIds.map((id, idx) =>
      prisma.servicePhoto.update({
        where: { id },
        data: { sortOrder: idx },
      }),
    ),
  )

  await logAudit({
    userId,
    action: 'service.photos.reorder',
    entity: 'service',
    entityId: serviceId,
    details: JSON.stringify({ count: photoIds.length }),
    ipAddress: req.ip,
  })

  const updated = await prisma.servicePhoto.findMany({
    where: { serviceId },
    select: { id: true, url: true, sortOrder: true },
    orderBy: { sortOrder: 'asc' },
  })

  res.json({ data: updated })
})

// ─────────────────────────────────────────────────────────────────────
// Public endpoints (no auth required)
// ─────────────────────────────────────────────────────────────────────

/**
 * Haversine distance in kilometres between two WGS-84 points.
 * Used for post-filter of the radius parameter. DB-level filtering by
 * bounding box is handled separately (see `latLngBoxFor`).
 */
function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const toRad = (v: number) => (v * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

/**
 * Build a lat/lng bounding box around (lat, lng) of ~radiusKm in each
 * direction. Latitude degrees are ~111km, longitude degrees contract
 * by cos(lat). Use this to pre-filter in the DB before the exact
 * Haversine check.
 */
function latLngBoxFor(lat: number, lng: number, radiusKm: number) {
  const deltaLat = radiusKm / 111
  const deltaLng = radiusKm / (111 * Math.cos((lat * Math.PI) / 180) || 1)
  return {
    minLat: lat - deltaLat,
    maxLat: lat + deltaLat,
    minLng: lng - deltaLng,
    maxLng: lng + deltaLng,
  }
}

/**
 * Arredonda coordenadas para ~3 casas decimais (precisao ~110m) antes
 * de devolver ao publico. O `latitude`/`longitude` do servico foi
 * geocoded da `addressLine` (que pode ser a morada residencial do
 * prestador particular). Sem este round, qualquer endpoint publico
 * revelaria a casa exacta — risco RGPD + seguranca pessoal.
 * 3 casas mantem o marcador no quarteirao correcto para utilidade do
 * mapa/lista. Calculos internos (ex: distanceKm para ordenacao por
 * raio) continuam a usar a precisao plena vinda do DB ANTES desta
 * chamada.
 */
export function maskServiceCoords<T extends { latitude: number | null; longitude: number | null }>(
  row: T,
): T {
  return {
    ...row,
    latitude: row.latitude !== null ? Math.round(row.latitude * 1000) / 1000 : null,
    longitude: row.longitude !== null ? Math.round(row.longitude * 1000) / 1000 : null,
  }
}

export function publicServicePublicSelect() {
  return {
    id: true,
    slug: true,
    providerId: true,
    categoryId: true,
    title: true,
    description: true,
    priceCents: true,
    priceUnit: true,
    currency: true,
    districtId: true,
    municipalityId: true,
    latitude: true,
    longitude: true,
    serviceRadiusKm: true,
    website: true,
    phone: true,
    avgRating: true,
    reviewCount: true,
    publishedAt: true,
    createdAt: true,
    languages: true,
    amenities: true,
    servicesOffered: true,
    maxDogs: true,
    photos: {
      select: { id: true, url: true, sortOrder: true },
      orderBy: { sortOrder: 'asc' as const },
    },
    category: { select: { id: true, nameSlug: true, namePt: true } },
    district: { select: { id: true, namePt: true } },
    municipality: { select: { id: true, namePt: true } },
    coverageAreas: {
      select: {
        municipality: { select: { id: true, namePt: true } },
      },
    },
    provider: {
      select: { id: true, firstName: true, lastName: true, avatarUrl: true },
    },
  }
}

/**
 * GET /api/services
 * Public listing. Returns only ACTIVE services. All filters are optional.
 *
 * Geographic filtering (lat/lng/radiusKm) is applied in two stages:
 *   1. Coarse bbox filter at the SQL level (uses the latitude/longitude index).
 *   2. Exact Haversine distance check in JS after the query.
 *
 * This is good enough for national-scale use and avoids PostGIS.
 */
export const listServices = asyncHandler(async (req, res) => {
  const q = req.query as unknown as ListServicesQuery

  // Radius filter: require all three coordinates together.
  const radiusFilterActive = q.lat !== undefined && q.lng !== undefined && q.radiusKm !== undefined

  // sort='distance' so e' aceitavel quando temos um ponto de referencia.
  if (q.sort === 'distance' && !radiusFilterActive) {
    throw new AppError(
      400,
      'Para ordenar por distância, indique a sua localização e um raio.',
      'DISTANCE_SORT_REQUIRES_RADIUS',
    )
  }

  // Lista pública: apenas serviços ACTIVE de providers activos e não
  // suspensos. Sem este filtro, anúncios continuavam visíveis após o
  // utilizador ser suspenso/desactivado pelo admin até o admin pausar
  // manualmente cada anúncio.
  const where: Prisma.ServiceWhereInput = {
    status: 'ACTIVE',
    provider: { isActive: true, suspendedAt: null },
  }
  if (q.categoryId) where.categoryId = q.categoryId
  if (q.districtId) where.districtId = q.districtId
  if (q.municipalityId) where.municipalityId = q.municipalityId
  // Perfil do serviço: `has` sobre o array (códigos das allowlists).
  if (q.language) where.languages = { has: q.language }
  if (q.amenity) where.amenities = { has: q.amenity }
  if (q.offered) where.servicesOffered = { has: q.offered }
  if (q.priceMin !== undefined || q.priceMax !== undefined) {
    where.priceCents = {}
    if (q.priceMin !== undefined) (where.priceCents as Prisma.IntFilter).gte = q.priceMin
    if (q.priceMax !== undefined) (where.priceCents as Prisma.IntFilter).lte = q.priceMax
  }
  if (q.q) {
    where.OR = [
      { title: { contains: q.q, mode: 'insensitive' } },
      { description: { contains: q.q, mode: 'insensitive' } },
    ]
  }
  if (radiusFilterActive) {
    const box = latLngBoxFor(q.lat!, q.lng!, q.radiusKm!)
    where.latitude = { gte: box.minLat, lte: box.maxLat, not: null }
    where.longitude = { gte: box.minLng, lte: box.maxLng, not: null }
  }

  // Quando ordenamos por distancia, o orderBy SQL e' irrelevante — vamos
  // re-ordenar em JS depois do Haversine. Cai no default 'recent' so' para
  // ter um criterio estavel ate a' re-ordenacao.
  const orderBy: Prisma.ServiceOrderByWithRelationInput = (() => {
    switch (q.sort) {
      case 'price_asc':
        return { priceCents: 'asc' }
      case 'price_desc':
        return { priceCents: 'desc' }
      case 'rating':
        return { avgRating: 'desc' }
      case 'distance':
      case 'recent':
      default:
        return { publishedAt: 'desc' }
    }
  })()

  // When a radius filter is active, we over-fetch and post-filter in JS.
  // Using a wide cap (5x limit) keeps results correct without paginating
  // inside the bounding box. For portugal-scale listings this is safe.
  const fetchLimit = radiusFilterActive ? Math.max(q.limit * 5, 100) : q.limit
  const skip = radiusFilterActive ? 0 : (q.page - 1) * q.limit

  const [rowsRaw, totalRaw] = await Promise.all([
    prisma.service.findMany({
      where,
      orderBy,
      skip,
      take: fetchLimit,
      select: publicServicePublicSelect(),
    }),
    prisma.service.count({ where }),
  ])

  type Row = (typeof rowsRaw)[number]
  type RowWithDistance = Row & { distanceKm: number | null }

  let rows: RowWithDistance[] = rowsRaw.map((r) => ({ ...r, distanceKm: null }))
  let total = totalRaw

  if (radiusFilterActive) {
    // Anota cada linha com a distancia exacta. Round a 1 casa decimal:
    // suficiente para ordenar e para a UI ("3.4 km").
    const annotated = rows
      .map((s) => {
        if (s.latitude === null || s.longitude === null) return null
        const d = distanceKm(q.lat!, q.lng!, s.latitude, s.longitude)
        if (d > q.radiusKm!) return null
        return { ...s, distanceKm: Math.round(d * 10) / 10 }
      })
      .filter((s): s is RowWithDistance & { distanceKm: number } => s !== null)

    if (q.sort === 'distance') {
      annotated.sort((a, b) => a.distanceKm - b.distanceKm)
    }

    total = annotated.length
    const start = (q.page - 1) * q.limit
    rows = annotated.slice(start, start + q.limit)
  }

  // Privacy mask (ver maskServiceCoords). Aplicado APOS o calculo de
  // distanceKm/ordenacao por raio para nao degradar a precisao interna.
  const masked = rows.map((r) => ({ ...maskServiceCoords(r), distanceKm: r.distanceKm }))

  res.json(paginatedResponse(masked, total, q.page, q.limit))
})

/**
 * GET /api/services/map
 * Lightweight payload for map markers. No pagination; filtered by bbox.
 */
export const mapServices = asyncHandler(async (req, res) => {
  const q = req.query as unknown as MapServicesQuery

  const where: Prisma.ServiceWhereInput = {
    status: 'ACTIVE',
    latitude: { not: null },
    longitude: { not: null },
    // Mesmo filtro de provider que listServices: não publicar serviços
    // cujo dono foi suspenso/desactivado.
    provider: { isActive: true, suspendedAt: null },
  }
  if (q.categoryId) where.categoryId = q.categoryId
  if (q.districtId) where.districtId = q.districtId
  if (q.municipalityId) where.municipalityId = q.municipalityId
  if (q.priceMin !== undefined || q.priceMax !== undefined) {
    where.priceCents = {}
    if (q.priceMin !== undefined) (where.priceCents as Prisma.IntFilter).gte = q.priceMin
    if (q.priceMax !== undefined) (where.priceCents as Prisma.IntFilter).lte = q.priceMax
  }
  if (q.q) {
    where.OR = [
      { title: { contains: q.q, mode: 'insensitive' } },
      { description: { contains: q.q, mode: 'insensitive' } },
    ]
  }
  if (
    q.minLat !== undefined &&
    q.maxLat !== undefined &&
    q.minLng !== undefined &&
    q.maxLng !== undefined
  ) {
    where.latitude = { gte: q.minLat, lte: q.maxLat, not: null }
    where.longitude = { gte: q.minLng, lte: q.maxLng, not: null }
  }

  const rows = await prisma.service.findMany({
    where,
    take: q.limit,
    orderBy: { publishedAt: 'desc' },
    select: {
      id: true,
      slug: true,
      title: true,
      priceCents: true,
      priceUnit: true,
      latitude: true,
      longitude: true,
      category: { select: { id: true, nameSlug: true, namePt: true } },
    },
  })

  // Privacy: arredondar coordenadas a ~110m (ver maskServiceCoords) antes
  // de devolver ao publico. Detail page e listagem aplicam o mesmo
  // mascaramento.
  const data = rows.map(maskServiceCoords)

  res.json({ data, total: data.length })
})

/**
 * GET /api/services/:serviceId
 * Public detail. Only ACTIVE services are exposed.
 */
export const getServiceById = asyncHandler(async (req, res) => {
  const param = req.params.serviceId
  // Aceita id numérico (legado) ou slug textual.
  // Filtro adicional `provider.isActive && !suspendedAt` para esconder
  // anúncios cujo dono foi suspenso/desactivado (mesmo critério que
  // listServices/mapServices). Sem isto, links directos para o slug
  // continuavam acessíveis após suspensão até pausa manual do anúncio.
  const providerFilter = { isActive: true, suspendedAt: null }
  const where: Prisma.ServiceWhereInput = isNumericId(param)
    ? { id: parseId(param), status: 'ACTIVE', provider: providerFilter }
    : { slug: param, status: 'ACTIVE', provider: providerFilter }

  const service = await prisma.service.findFirst({
    where,
    select: publicServicePublicSelect(),
  })
  if (!service) throw new AppError(404, 'Anúncio não encontrado', 'SERVICE_NOT_FOUND')

  res.json(maskServiceCoords(service))
})

/**
 * GET /api/services/categories
 * Active categories only (the UI whitelist).
 */
export const listActiveCategories = asyncHandler(async (_req, res) => {
  // Categorias activas mudam raramente (gestao admin). Cache 1h.
  // v2: as categorias activas mudaram (tosquia, pet-hotel, visitas-diarias) —
  // a chave nova evita servir a lista antiga (3 categorias) durante 1h depois
  // do deploy da migração 00005.
  const categories = await cacheGetOrSet('services:active-categories:v2', 3600_000, async () =>
    prisma.serviceCategory.findMany({
      where: { isActive: true },
      orderBy: { namePt: 'asc' },
      select: { id: true, nameSlug: true, namePt: true },
    }),
  )
  res.set('Cache-Control', 'public, max-age=3600')
  res.json(categories)
})

// ─────────────────────────────────────────────────────────────────────
// Contact (polymorphic Thread: service branch)
// ─────────────────────────────────────────────────────────────────────

/**
 * POST /api/services/:serviceId/contact
 * Creates (or reuses) a Thread with serviceId set and posts the first message.
 * The service provider is derived from Service.providerId.
 *
 * Rules:
 *   - Requires auth (requireAuth on the router).
 *   - Sender cannot be the service provider (no self-contact).
 *   - Service must be ACTIVE.
 *   - Unique (ownerId, serviceId) — upsert semantics.
 */
export const contactService = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  const { subject, body } = req.body as ContactServiceInput

  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: {
      id: true,
      providerId: true,
      status: true,
      title: true,
      provider: { select: { isActive: true, suspendedAt: true } },
    },
  })
  if (!service) throw new AppError(404, 'Anúncio não encontrado', 'SERVICE_NOT_FOUND')
  if (service.status !== 'ACTIVE') {
    throw new AppError(400, 'Este anúncio não está activo', 'SERVICE_NOT_ACTIVE')
  }
  if (service.providerId === userId) {
    throw new AppError(400, 'Não pode enviar mensagens para o seu próprio anúncio', 'SELF_CONTACT')
  }
  if (!service.provider || !service.provider.isActive || service.provider.suspendedAt) {
    throw new AppError(400, 'Este prestador não está a receber mensagens', 'PROVIDER_UNAVAILABLE')
  }

  const result = await prisma.$transaction(async (tx) => {
    // Determinar se a thread ja existia ANTES do upsert. Comparar
    // createdAt/updatedAt pos-upsert nao e' fiavel: o Postgres pode atribuir
    // timestamps com microssegundos distintos mesmo no INSERT, e o `update`
    // branch nao garante igualdade. Pre-check com findUnique e' deterministico.
    const existing = await tx.thread.findUnique({
      where: { ownerId_serviceId: { ownerId: userId, serviceId } },
      select: { id: true },
    })
    const thread = await tx.thread.upsert({
      where: { ownerId_serviceId: { ownerId: userId, serviceId } },
      create: { ownerId: userId, serviceId, subject },
      update: { updatedAt: new Date() },
    })
    const created = !existing
    const message = await tx.message.create({
      data: { threadId: thread.id, senderId: userId, body },
    })
    return { thread, message, created }
  })

  await logAudit({
    userId,
    action: result.created ? 'service.contact.thread_created' : 'service.contact.message_sent',
    entity: result.created ? 'thread' : 'message',
    entityId: result.created ? result.thread.id : result.message.id,
    details: `Service ${serviceId}: ${service.title}`,
    ipAddress: req.ip,
  })

  res.status(201).json({
    threadId: result.thread.id,
    created: result.created,
    message: result.message,
  })
})

// ─────────────────────────────────────────────────────────────────────
// Reports
// ─────────────────────────────────────────────────────────────────────

/**
 * POST /api/services/:serviceId/report
 * Users may report any service (ACTIVE or otherwise, except the ones they own).
 * Deduplicates pending reports from the same reporter.
 */
export const reportService = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const serviceId = parseId(req.params.serviceId)
  const { reason } = req.body as ReportServiceInput

  const service = await prisma.service.findUnique({
    where: { id: serviceId },
    select: { id: true, providerId: true },
  })
  if (!service) throw new AppError(404, 'Anúncio não encontrado', 'SERVICE_NOT_FOUND')
  if (service.providerId === userId) {
    throw new AppError(400, 'Não pode denunciar o seu próprio anúncio', 'SELF_REPORT')
  }

  // Dedupe pending reports by this reporter.
  // Usamos try/catch sobre o unique composto (serviceId, reporterId, status)
  // em vez de findFirst+create para eliminar a race condition entre pedidos
  // concorrentes. O unique foi adicionado em schema.prisma.
  let report: { id: number; createdAt: Date; status: 'PENDING' | 'RESOLVED' | 'DISMISSED' }
  try {
    report = await prisma.serviceReport.create({
      data: { serviceId, reporterId: userId, reason },
      select: { id: true, createdAt: true, status: true },
    })
  } catch (err) {
    // P2002 = unique constraint violation → denuncia PENDING ja existe.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const existing = await prisma.serviceReport.findFirst({
        where: { serviceId, reporterId: userId, status: 'PENDING' },
        select: { id: true },
      })
      if (existing) {
        // Loggar tambem a tentativa duplicada — util forenseamente para
        // detectar campanhas de assedio (mesmo reporter a tentar
        // varias vezes contra o mesmo servico).
        await logAudit({
          userId,
          action: 'service.report.duplicate',
          entity: 'service_report',
          entityId: existing.id,
          details: `Duplicate attempt on service ${serviceId}`,
          ipAddress: req.ip,
        })
        res.status(200).json({ id: existing.id, duplicate: true })
        return
      }
    }
    throw err
  }

  await logAudit({
    userId,
    action: 'service.report.create',
    entity: 'service_report',
    entityId: report.id,
    details: `Service ${serviceId} | Reason: ${reason.slice(0, 80)}`,
    ipAddress: req.ip,
  })

  res.status(201).json(report)
})
