// ============================================
// PataCerta — Service Requests ("Pedir um serviço")
// ============================================
//
// Pedido público (lead/concierge) recolhido pelo wizard de /pedir-servico.
// - POST /api/service-requests        (público, anónimo ou autenticado)
// - GET  /api/admin/service-requests  (ADMIN, paginado + filtro status)
// - PATCH /api/admin/service-requests/:id (ADMIN, muda status)
//
// Nunca há leitura pública: a resposta do POST é apenas `{ id, status }`.
// O pedido fica visível no painel admin; a notificação por email é
// best-effort e NUNCA inclui dados pessoais (só id, serviço, localização e
// link para o painel) para não expor PII em logs/emails.

import { prisma } from '../../lib/prisma.js'
import { AppError } from '../../middleware/error-handler.js'
import { asyncHandler, parseId, paginatedResponse } from '../../lib/helpers.js'
import { logAudit } from '../../lib/audit.js'
import { logger } from '../../lib/logger.js'
import { isEmailConfigured, sendServiceRequestNotificationEmail } from '../../lib/email.js'
import { CONSENT_TYPE, SERVICE_REQUEST_CONSENT_VERSION } from '@patacerta/shared'
import type {
  CreateServiceRequestInput,
  ListServiceRequestsQuery,
  UpdateServiceRequestStatusInput,
} from '@patacerta/shared'
import { Prisma } from '@prisma/client'

const ADMIN_SELECT = {
  id: true,
  userId: true,
  categoryId: true,
  districtId: true,
  municipalityId: true,
  desiredDate: true,
  frequency: true,
  petDetails: true,
  message: true,
  contactName: true,
  contactEmail: true,
  contactPhone: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, namePt: true, nameSlug: true } },
  district: { select: { id: true, namePt: true } },
  municipality: { select: { id: true, namePt: true } },
  user: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.ServiceRequestSelect

type AdminServiceRequestRow = Prisma.ServiceRequestGetPayload<{ select: typeof ADMIN_SELECT }>

/** Endereço de notificação: env explícita ou o email admin do seed. */
function getNotifyEmail(): string | null {
  const raw =
    process.env.SERVICE_REQUESTS_NOTIFY_EMAIL?.trim() || process.env.ADMIN_EMAIL?.trim() || ''
  return raw.length > 0 ? raw : null
}

/** Notificação best-effort — nunca falha o pedido nem loga dados pessoais. */
async function notifyNewRequest(row: AdminServiceRequestRow): Promise<void> {
  const to = getNotifyEmail()
  if (!to || !isEmailConfigured()) return
  try {
    await sendServiceRequestNotificationEmail(to, {
      requestId: row.id,
      categoryName: row.category.namePt,
      districtName: row.district.namePt,
      municipalityName: row.municipality.namePt,
      desiredDate: row.desiredDate,
      frequency: row.frequency,
    })
  } catch (err) {
    // Só o erro técnico — sem contactos nem mensagem do pedido.
    logger.warn({ err, requestId: row.id }, '[service-requests] falha ao notificar admin')
  }
}

export const createServiceRequest = asyncHandler(async (req, res) => {
  const data = req.body as CreateServiceRequestInput

  // Defesa em profundidade: o schema Zod já exige `consent: true`, mas um
  // handler chamado directamente nunca pode gravar PII sem consentimento.
  if (data.consent !== true) {
    throw new AppError(
      400,
      'É necessário aceitar o tratamento dos dados',
      'SERVICE_REQUEST_CONSENT_REQUIRED',
    )
  }

  const [category, municipality] = await Promise.all([
    prisma.serviceCategory.findFirst({
      where: { id: data.categoryId, isActive: true },
      select: { id: true, namePt: true },
    }),
    prisma.municipality.findFirst({
      where: { id: data.municipalityId, districtId: data.districtId },
      select: { id: true, namePt: true, district: { select: { namePt: true } } },
    }),
  ])
  if (!category) {
    throw new AppError(
      400,
      'Tipo de serviço inválido ou indisponível',
      'SERVICE_REQUEST_INVALID_CATEGORY',
    )
  }
  if (!municipality) {
    throw new AppError(400, 'Localização inválida', 'SERVICE_REQUEST_INVALID_LOCATION')
  }

  // Associação opcional à conta: só se o token for válido E a conta estiver
  // activa/não suspensa. Caso contrário o pedido fica anónimo (nunca 401).
  let userId: number | null = null
  if (req.user?.userId) {
    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: { isActive: true, suspendedAt: true },
    })
    if (user?.isActive && !user.suspendedAt) userId = req.user.userId
  }

  // Proveniência do consentimento. `req.ip` já respeita o proxy confiável
  // (trust proxy + normalizeClientIp em index.ts); cortes iguais às colunas
  // (VarChar 45/500) para nunca rebentar a inserção.
  const ipAddress = req.ip?.slice(0, 45) ?? null
  const rawUserAgent = req.headers?.['user-agent']
  const userAgent =
    typeof rawUserAgent === 'string' && rawUserAgent.length > 0 ? rawUserAgent.slice(0, 500) : null

  // Pedido + prova de consentimento (RGPD) na mesma transacção: ou ambos
  // existem, ou nenhum. O registo é único por pedido (UNIQUE em
  // `service_request_id`).
  const created = await prisma.$transaction(async (tx) => {
    const request = await tx.serviceRequest.create({
      data: {
        userId,
        categoryId: data.categoryId,
        districtId: data.districtId,
        municipalityId: data.municipalityId,
        desiredDate: data.desiredDate ? new Date(`${data.desiredDate}T00:00:00.000Z`) : null,
        frequency: data.frequency ?? null,
        petDetails: data.petDetails ?? null,
        message: data.message,
        contactName: data.contactName,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone ?? null,
      },
      select: ADMIN_SELECT,
    })

    await tx.serviceRequestConsent.create({
      data: {
        serviceRequestId: request.id,
        consentType: CONSENT_TYPE.SERVICE_REQUEST,
        consentVersion: SERVICE_REQUEST_CONSENT_VERSION,
        granted: true,
        ipAddress,
        userAgent,
      },
      select: { id: true },
    })

    return request
  })

  await logAudit({
    userId,
    action: 'SERVICE_REQUEST_CREATED',
    entity: 'service_request',
    entityId: created.id,
    details: `Categoria: ${category.namePt} | Distrito: ${municipality.district.namePt} | Concelho: ${municipality.namePt}`,
    ipAddress: req.ip,
  })

  await notifyNewRequest(created)

  res.status(201).json({ id: created.id, status: created.status })
})

export const listServiceRequests = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.query as unknown as ListServiceRequestsQuery

  const where: Prisma.ServiceRequestWhereInput = {}
  if (status) where.status = status

  const [requests, total] = await Promise.all([
    prisma.serviceRequest.findMany({
      where,
      select: ADMIN_SELECT,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.serviceRequest.count({ where }),
  ])

  res.json(paginatedResponse(requests, total, page, limit))
})

export const updateServiceRequestStatus = asyncHandler(async (req, res) => {
  const id = parseId(req.params.id)
  const { status } = req.body as UpdateServiceRequestStatusInput

  const existing = await prisma.serviceRequest.findUnique({
    where: { id },
    select: { id: true, status: true },
  })
  if (!existing) {
    throw new AppError(404, 'Pedido não encontrado', 'SERVICE_REQUEST_NOT_FOUND')
  }

  const updated = await prisma.serviceRequest.update({
    where: { id },
    data: { status },
    select: ADMIN_SELECT,
  })

  await logAudit({
    userId: req.user!.userId,
    action: 'SERVICE_REQUEST_STATUS_UPDATED',
    entity: 'service_request',
    entityId: id,
    details: `${existing.status} → ${status}`,
    ipAddress: req.ip,
  })

  res.json(updated)
})
