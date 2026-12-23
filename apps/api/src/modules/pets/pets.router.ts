import { Router } from 'express'
import { createPetSchema, updatePetSchema, petIdParamSchema } from '@patacerta/shared'
import { requireAuth, requireActiveUser } from '../../middleware/auth.js'
import { validate } from '../../middleware/validate.js'
import { uploadRateLimit } from '../../middleware/rate-limit.js'
import * as ctrl from './pets.controller.js'

export const petsRouter = Router()

// Todas as rotas de "A minha matilha" exigem sessão activa. O ownership é
// sempre por `req.user.userId` no controller — nunca por um `userId` do body.
petsRouter.use(requireAuth, requireActiveUser)

// GET /api/pets — cães do utilizador (ordem estável: createdAt asc) + limite.
petsRouter.get('/', ctrl.listPets)

// POST /api/pets — cria cão (limite atómico de 5/utilizador no controller).
petsRouter.post('/', validate(createPetSchema), ctrl.createPet)

// PATCH /api/pets/:id — edita o próprio cão (isPublic incluído; foto não).
petsRouter.patch(
  '/:id',
  validate(petIdParamSchema, 'params'),
  validate(updatePetSchema),
  ctrl.updatePet,
)

// DELETE /api/pets/:id — apaga o próprio cão (foto removida em best-effort).
petsRouter.delete('/:id', validate(petIdParamSchema, 'params'), ctrl.deletePet)

// Foto do cão (multipart "file"). uploadRateLimit limita o custo CPU (sharp) + I/O.
petsRouter.post(
  '/:id/photo',
  validate(petIdParamSchema, 'params'),
  uploadRateLimit,
  ctrl.uploadPetPhoto,
)
petsRouter.delete(
  '/:id/photo',
  validate(petIdParamSchema, 'params'),
  uploadRateLimit,
  ctrl.deletePetPhoto,
)
