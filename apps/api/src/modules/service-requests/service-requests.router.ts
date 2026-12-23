import { Router } from 'express'
import { optionalAuth } from '../../middleware/auth.js'
import { validate } from '../../middleware/validate.js'
import { createServiceRequestSchema } from '@patacerta/shared'
import { serviceRequestCreateRateLimit } from '../../middleware/rate-limit.js'
import * as ctrl from './service-requests.controller.js'

export const serviceRequestsRouter = Router()

// Público (anónimo ou autenticado): submete um pedido de serviço.
// `optionalAuth` associa o pedido à conta quando há um token válido, sem
// exigir sessão. O rate-limit é por IP (balde próprio) e aplica-se antes de
// qualquer trabalho — o pedido nunca é devolvido publicamente (só id+status).
serviceRequestsRouter.post(
  '/',
  serviceRequestCreateRateLimit,
  optionalAuth,
  validate(createServiceRequestSchema),
  ctrl.createServiceRequest,
)
