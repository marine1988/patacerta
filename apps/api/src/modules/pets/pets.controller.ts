// ============================================
// PataCerta — "A minha matilha" (pets) controller
// ============================================
//
// CRUD dos cães do utilizador autenticado (Fase 1).
//
// Regras não-negociáveis:
//   - Ownership SEMPRE por `req.user.userId` (nunca aceitar `userId` do body).
//     Cão de outro utilizador responde **404** (não 403) — não revelar existência.
//   - Máximo de 5 cães por utilizador, imposto atómicamente no controller
//     (transacção Serializable + retry, mesmo padrão do feedback): `count` +
//     `create` na mesma transacção para pedidos concorrentes não passarem do limite.
//   - `breedId` é FK obrigatória ao catálogo `breeds` (sem texto livre).
//   - Foto só pelos endpoints próprios (`POST/DELETE /:id/photo`), nunca via PATCH.

import type { Request, Response } from 'express'
import multer from 'multer'
import { randomUUID } from 'crypto'
import { Prisma } from '@prisma/client'
import { MAX_PETS_PER_USER, type CreatePetInput, type UpdatePetInput } from '@patacerta/shared'
import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../middleware/error-handler.js'
import { asyncHandler } from '../../lib/helpers.js'
import { logAudit } from '../../lib/audit.js'
import { logger } from '../../lib/logger.js'
import { uploadFile, deleteByRef } from '../../lib/minio.js'
import { assertFileKind } from '../../lib/file-validation.js'
import { createSafeSharp } from '../../lib/sharp-safe.js'

export const PET_LIMIT_MESSAGE = 'Atingiu o limite de 5 cães.'
const PET_CONFLICT_MESSAGE =
  'Não foi possível registar o cão devido a pedidos simultâneos. Tente novamente.'
const PET_NOT_FOUND_MESSAGE = 'Cão não encontrado.'
const INVALID_BREED_MESSAGE = 'Raça inválida ou inexistente.'
const MAX_TRANSACTION_ATTEMPTS = 3
const RETRY_BASE_DELAY_MS = 10

const PET_SELECT = {
  id: true,
  name: true,
  breedId: true,
  birthDate: true,
  sex: true,
  isNeutered: true,
  photoUrl: true,
  isPublic: true,
  createdAt: true,
  updatedAt: true,
  breed: {
    select: {
      id: true,
      namePt: true,
      nameSlug: true,
      size: true,
      coatLength: true,
      groomingLevel: true,
      energyLevel: true,
    },
  },
} satisfies Prisma.PetSelect

type PetRow = Prisma.PetGetPayload<{ select: typeof PET_SELECT }>

type CreatePetTxResult =
  | { kind: 'invalidBreed' }
  | { kind: 'limitReached' }
  | { kind: 'created'; pet: PetRow }

/**
 * Detecta conflitos que valem retry: Prisma P2034 ("write conflict or
 * deadlock"), SQLSTATE 40001 (serialization_failure) e 40P01
 * (deadlock_detected) — os dois últimos podem chegar crus do driver.
 */
function isSerializationConflict(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const { code, message } = err as { code?: unknown; message?: unknown }
  if (code === 'P2034' || code === '40001' || code === '40P01') return true
  return (
    typeof message === 'string' &&
    /could not serialize|serialization failure|deadlock detected/i.test(message)
  )
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Converte `YYYY-MM-DD` no Date que o Prisma espera para `@db.Date` (UTC midnight). */
function toDateOnly(value: string | null | undefined): Date | null {
  if (!value) return null
  return new Date(`${value}T00:00:00.000Z`)
}

/**
 * Cria o cão respeitando atómicamente o limite de 5 por utilizador.
 *
 * `count` + `create` correm na MESMA transacção Serializable (como em
 * `feedback.controller.ts`): sem isso, N pedidos simultâneos liam todos o
 * mesmo `count` antes de qualquer insert e gravavam linhas acima do limite.
 * Conflitos de serialização são retentados com backoff exponencial (máx. 3);
 * esgotadas as tentativas devolve 409 `PET_WRITE_CONFLICT` (nunca a mensagem
 * do limite, que seria mentira se ainda houver vagas).
 *
 * Exportado para os testes de concorrência (`pets.limit-race.test.ts`).
 */
export async function createPetWithinLimit(
  userId: number,
  data: Pick<CreatePetInput, 'name' | 'breedId' | 'birthDate' | 'sex' | 'isNeutered' | 'isPublic'>,
): Promise<PetRow> {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt++) {
    let result: CreatePetTxResult
    try {
      result = await prisma.$transaction(
        async (tx): Promise<CreatePetTxResult> => {
          const breed = await tx.breed.findUnique({
            where: { id: data.breedId },
            select: { id: true },
          })
          if (!breed) return { kind: 'invalidBreed' }

          const count = await tx.pet.count({ where: { userId } })
          if (count >= MAX_PETS_PER_USER) return { kind: 'limitReached' }

          const created = await tx.pet.create({
            data: {
              userId,
              name: data.name,
              breedId: data.breedId,
              birthDate: toDateOnly(data.birthDate),
              sex: data.sex,
              isNeutered: data.isNeutered ?? null,
              isPublic: data.isPublic,
            },
            select: PET_SELECT,
          })
          return { kind: 'created', pet: created }
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      )
    } catch (err) {
      if (!isSerializationConflict(err)) throw err
      if (attempt === MAX_TRANSACTION_ATTEMPTS) {
        logger.warn({ err, userId, attempts: attempt }, '[pets] conflito de escrita persistente')
        throw new AppError(409, PET_CONFLICT_MESSAGE, 'PET_WRITE_CONFLICT')
      }
      // Backoff exponencial: 10ms, 20ms — dá tempo à transacção vencedora
      // commitar antes da próxima leitura do `count`.
      await sleep(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1))
      continue
    }

    if (result.kind === 'invalidBreed') {
      throw new AppError(400, INVALID_BREED_MESSAGE, 'VALIDATION_ERROR')
    }
    if (result.kind === 'limitReached') {
      throw new AppError(409, PET_LIMIT_MESSAGE, 'PET_LIMIT_REACHED')
    }
    return result.pet
  }

  // Inalcançável (o loop ou devolve ou lança), mas mantém o tipo honesto.
  throw new AppError(409, PET_CONFLICT_MESSAGE, 'PET_WRITE_CONFLICT')
}

/** Carrega um cão do utilizador ou lança 404 (nunca revela cães de terceiros). */
async function loadOwnedPet<T extends Prisma.PetSelect>(
  petId: number,
  userId: number,
  select: T,
): Promise<Prisma.PetGetPayload<{ select: T }>> {
  const pet = await prisma.pet.findFirst({
    where: { id: petId, userId },
    select,
  })
  if (!pet) throw new AppError(404, PET_NOT_FOUND_MESSAGE, 'PET_NOT_FOUND')
  return pet
}

export const listPets = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const data = await prisma.pet.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: PET_SELECT,
  })
  res.json({ data, limit: MAX_PETS_PER_USER })
})

export const createPet = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const data = req.body as CreatePetInput

  const created = await createPetWithinLimit(userId, {
    name: data.name,
    breedId: data.breedId,
    birthDate: data.birthDate ?? null,
    sex: data.sex,
    isNeutered: data.isNeutered ?? null,
    isPublic: data.isPublic,
  })

  await logAudit({
    userId,
    action: 'PET_CREATED',
    entity: 'pet',
    entityId: created.id,
    details: `Cão registado: ${created.name} (raça ${created.breed.namePt})`,
    ipAddress: req.ip,
  })

  res.status(201).json(created)
})

export const updatePet = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const petId = Number(req.params.id)
  const data = req.body as UpdatePetInput

  await loadOwnedPet(petId, userId, { id: true })

  if (data.breedId !== undefined) {
    const breed = await prisma.breed.findUnique({
      where: { id: data.breedId },
      select: { id: true },
    })
    if (!breed) throw new AppError(400, INVALID_BREED_MESSAGE, 'VALIDATION_ERROR')
  }

  const updateData: Prisma.PetUpdateInput = {}
  if (data.name !== undefined) updateData.name = data.name
  if (data.breedId !== undefined) updateData.breed = { connect: { id: data.breedId } }
  if (data.birthDate !== undefined) updateData.birthDate = toDateOnly(data.birthDate)
  if (data.sex !== undefined) updateData.sex = data.sex
  if (data.isNeutered !== undefined) updateData.isNeutered = data.isNeutered
  if (data.isPublic !== undefined) updateData.isPublic = data.isPublic

  const updated = await prisma.pet.update({
    where: { id: petId },
    data: updateData,
    select: PET_SELECT,
  })

  await logAudit({
    userId,
    action: 'PET_UPDATED',
    entity: 'pet',
    entityId: petId,
    details: `Campos: ${Object.keys(data).join(', ')}`,
    ipAddress: req.ip,
  })

  res.json(updated)
})

export const deletePet = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const petId = Number(req.params.id)

  const pet = await loadOwnedPet(petId, userId, { id: true, photoUrl: true })

  await prisma.pet.delete({ where: { id: petId } })

  if (pet.photoUrl) {
    await deleteByRef(pet.photoUrl).catch(() => {
      // best-effort: objecto órfão no bucket não bloqueia o request
    })
  }

  await logAudit({
    userId,
    action: 'PET_DELETED',
    entity: 'pet',
    entityId: petId,
    ipAddress: req.ip,
  })

  res.status(204).send()
})

// ---------------------------------------------------------------------------
// Foto do cão — POST/DELETE /api/pets/:id/photo (multipart "file")
// ---------------------------------------------------------------------------
// Redimensionada server-side para 512x512 JPEG (mozjpeg q85, EXIF orientation
// respeitado), igual ao avatar. Objecto em `pets/<userId>/<petId>/<uuid>.jpg`.
// Magic-bytes validados antes do sharp; o objecto anterior é apagado em
// best-effort (objectos órfãos no bucket não falham o request).

const PET_PHOTO_MAX_DIMENSION = 512
const PET_PHOTO_JPEG_QUALITY = 85
const PET_PHOTO_MAX_BYTES = 2 * 1024 * 1024

const petPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fieldNameSize: 100,
    fieldSize: 1024,
    fields: 10,
    fileSize: PET_PHOTO_MAX_BYTES,
    files: 1,
    parts: 16,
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
}).single('file')

function runPetPhotoMulter(req: Request, res: Response): Promise<void> {
  return new Promise((resolve, reject) => {
    petPhotoUpload(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return reject(
              new AppError(400, 'A fotografia pode ter no máximo 2 MB', 'FILE_TOO_LARGE'),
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

export const uploadPetPhoto = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const petId = Number(req.params.id)

  // Ownership antes de despender CPU com multer/sharp — 404 sem revelar existência.
  const pet = await loadOwnedPet(petId, userId, { id: true, photoUrl: true })

  await runPetPhotoMulter(req, res)

  if (!req.file) throw new AppError(400, 'Nenhum ficheiro enviado', 'NO_FILE')

  assertFileKind(req.file.buffer, ['image/jpeg', 'image/png', 'image/webp'])

  const buffer = await (
    await createSafeSharp(req.file.buffer)
  )
    .rotate()
    .resize({
      width: PET_PHOTO_MAX_DIMENSION,
      height: PET_PHOTO_MAX_DIMENSION,
      fit: 'cover',
      position: 'centre',
    })
    .jpeg({ quality: PET_PHOTO_JPEG_QUALITY, mozjpeg: true })
    .toBuffer()

  const objectName = `pets/${userId}/${petId}/${randomUUID()}.jpg`
  const url = await uploadFile(objectName, buffer, 'image/jpeg')

  const updated = await prisma.pet.update({
    where: { id: petId },
    data: { photoUrl: url },
    select: PET_SELECT,
  })

  if (pet.photoUrl) {
    await deleteByRef(pet.photoUrl).catch(() => {
      // best-effort
    })
  }

  await logAudit({
    userId,
    action: 'PET_PHOTO_UPLOADED',
    entity: 'pet',
    entityId: petId,
    ipAddress: req.ip,
  })

  res.status(201).json(updated)
})

export const deletePetPhoto = asyncHandler(async (req, res) => {
  const userId = req.user!.userId
  const petId = Number(req.params.id)

  const pet = await loadOwnedPet(petId, userId, { id: true, photoUrl: true })
  if (!pet.photoUrl) {
    throw new AppError(404, 'Este cão não tem fotografia.', 'PET_PHOTO_NOT_FOUND')
  }

  const updated = await prisma.pet.update({
    where: { id: petId },
    data: { photoUrl: null },
    select: PET_SELECT,
  })

  await deleteByRef(pet.photoUrl).catch(() => {
    // best-effort
  })

  await logAudit({
    userId,
    action: 'PET_PHOTO_DELETED',
    entity: 'pet',
    entityId: petId,
    ipAddress: req.ip,
  })

  res.json(updated)
})
