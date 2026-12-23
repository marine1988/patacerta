import type { Request, Response, NextFunction } from 'express'
import { getRedis } from '../lib/redis.js'

interface RateLimitStore {
  [key: string]: { count: number; resetAt: number }
}

// In-process fallback used when Redis is unavailable. Single-instance only;
// for multi-instance production deployments, set REDIS_URL.
const memoryStore: RateLimitStore = {}

// Periodic cleanup of expired in-memory entries.
setInterval(
  () => {
    const now = Date.now()
    for (const key of Object.keys(memoryStore)) {
      if (memoryStore[key].resetAt <= now) delete memoryStore[key]
    }
  },
  5 * 60 * 1000,
)

interface RateLimitOptions {
  windowMs?: number
  max?: number
  message?: string
  keyGenerator?: (req: Request) => string
  /**
   * Bucket name used to namespace Redis keys. Defaults to 'default'. Use a
   * distinct name per limiter so different policies don't share counters.
   */
  bucket?: string
  /**
   * Predicado de isenção. Quando devolve `true` o pedido passa sem tocar no
   * contador — não incrementa Redis nem o store em memória, e por isso não
   * consome orçamento do balde nem devolve `X-RateLimit-*` (PATA-BUG-3).
   */
  skip?: (req: Request) => boolean
}

/**
 * When true, all rate limiters become no-ops. Controlled by DISABLE_RATE_LIMITS
 * env var. MUST remain false/unset in production.
 */
function rateLimitsDisabled(): boolean {
  const v = process.env.DISABLE_RATE_LIMITS
  return v === '1' || v === 'true' || v === 'TRUE'
}

interface HitResult {
  count: number
  resetAt: number
}

/**
 * Atomic INCR + EXPIRE in Redis. On the first hit within a window we set the
 * TTL; subsequent hits just increment. Failures throw and let the caller
 * fall back to the in-memory store, so a flaky Redis never takes the API down.
 */
async function redisHit(key: string, windowMs: number): Promise<HitResult | null> {
  const redis = getRedis()
  if (!redis) return null

  const redisKey = `rl:${key}`
  // Use a pipeline for INCR + PTTL so we know if this is a fresh window.
  const pipeline = redis.multi()
  pipeline.incr(redisKey)
  pipeline.pttl(redisKey)
  const results = await pipeline.exec()
  if (!results) throw new Error('redis pipeline returned null')

  const [incrErr, count] = results[0]
  const [pttlErr, pttl] = results[1]
  if (incrErr) throw incrErr
  if (pttlErr) throw pttlErr

  let ttlMs = typeof pttl === 'number' ? pttl : -1
  // First hit (or key without TTL): set the window expiry.
  if (ttlMs < 0) {
    await redis.pexpire(redisKey, windowMs)
    ttlMs = windowMs
  }

  return {
    count: typeof count === 'number' ? count : Number(count),
    resetAt: Date.now() + ttlMs,
  }
}

function memoryHit(key: string, windowMs: number): HitResult {
  const now = Date.now()
  const entry = memoryStore[key]
  if (!entry || entry.resetAt <= now) {
    memoryStore[key] = { count: 1, resetAt: now + windowMs }
  } else {
    entry.count++
  }
  return memoryStore[key]
}

/**
 * Rate limiter middleware. Uses Redis when REDIS_URL is configured (required
 * for multi-instance deployments), otherwise falls back to an in-process Map.
 * If Redis is configured but momentarily unhealthy, this falls back to the
 * in-process store rather than failing the request — security over availability
 * trade-off favours availability for short Redis blips, since the fallback
 * still rate-limits per-instance.
 */
export function rateLimit(options: RateLimitOptions = {}) {
  const {
    windowMs = 15 * 60 * 1000,
    max = 100,
    message = 'Demasiados pedidos. Tente novamente mais tarde.',
    keyGenerator = (req: Request) => req.ip || 'unknown',
    bucket = 'default',
    skip,
  } = options

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    // Isenção explícita (ex.: endpoints de saúde/SEO): sai antes de tocar no
    // contador — sem hit, sem headers, sem consumir orçamento do balde.
    if (skip?.(req)) {
      next()
      return
    }

    if (rateLimitsDisabled()) {
      next()
      return
    }

    const key = `${bucket}:${keyGenerator(req)}`

    let hit: HitResult
    try {
      const redisResult = await redisHit(key, windowMs)
      hit = redisResult ?? memoryHit(key, windowMs)
    } catch {
      // Redis blip — degrade to per-instance memory store.
      hit = memoryHit(key, windowMs)
    }

    const remaining = Math.max(0, max - hit.count)
    res.set('X-RateLimit-Limit', String(max))
    res.set('X-RateLimit-Remaining', String(remaining))
    res.set('X-RateLimit-Reset', String(Math.ceil(hit.resetAt / 1000)))

    if (hit.count > max) {
      res.status(429).json({ error: message, code: 'RATE_LIMITED' })
      return
    }

    next()
  }
}

// Pre-configured rate limiters
//
// Os endpoints de auth tem perfis de abuso diferentes:
// - login/register: alvo de brute-force, queremos limites apertados.
// - refresh: chamado a cada ~15min em uso normal por cada cliente
//   autenticado. Um limite global agressivo aqui ataca utilizadores
//   legitimos quando varios separadores estao abertos.
// - resend-verification / forgot-password / reset-password: cada um tem
//   ja o seu controlo (token + email-rate-limit) mas queremos protecao
//   IP separada para nao partilharem o balde do login.
//
// Mantemos `authRateLimit` exportado para back-compat (nao e usado mas
// pode estar referenciado). Em producao usar os granulares abaixo.
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Demasiadas tentativas de autenticação. Tente em 15 minutos.',
  bucket: 'auth',
})

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: 'Demasiadas tentativas de início de sessão. Tente em 15 minutos.',
  bucket: 'auth-login',
})

export const registerRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: 'Demasiadas contas criadas a partir deste IP. Tente em 1 hora.',
  bucket: 'auth-register',
})

export const refreshRateLimit = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 30,
  message: 'Demasiadas renovações de sessão. Aguarde alguns minutos.',
  bucket: 'auth-refresh',
})

export const passwordResetRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Demasiadas tentativas de reposição. Tente em 1 hora.',
  bucket: 'auth-pw-reset',
})

/**
 * Caminhos isentos do `apiRateLimit` global (PATA-BUG-3).
 *
 * São endpoints de **infra/observabilidade**, não de produto:
 * - `/api/health`: sondas de uptime, healthcheck do contentor e o fixture
 *   `caps` da suite E2E. Um 429 aqui é indistinguível de "serviço em baixo"
 *   para quem monitoriza, e gera falsos alarmes quando o monitor partilha IP
 *   (NAT/empresa) com outro tráfego.
 * - `/api/status`: a SPA decide manutenção a partir deste endpoint; com 429 o
 *   `MaintenanceContext` deixa de detectar manutenção real durante a janela.
 * - `/sitemap.xml` e `/robots.txt`: SEO. Um crawler bloqueado por rate-limit
 *   não tem como reagir ao `Retry-After` e a sitemap fica por indexar.
 *
 * Custo de abuso destes endpoints é nulo ou desprezável (sem BD pesada,
 * resposta estática/curta), por isso a isenção não abre superfície nova.
 */
const NO_RATE_LIMIT_PATHS: ReadonlySet<string> = new Set([
  '/api/health',
  '/api/status',
  '/sitemap.xml',
  '/robots.txt',
])

/**
 * Compara o caminho normalizado (sem trailing slash, minúsculas) com a lista
 * de isenções. O Express liga rotas sem distinguir maiúsculas/minúsculas nem
 * o trailing slash, por isso `req.path === '/api/health'` só não bastava: um
 * monitor a pedir `/api/health/` continuaria a apanhar 429 (e um `/API/Health`
 * é servido pelo mesmo router).
 */
function isRateLimitExemptPath(path: string): boolean {
  const normalized = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
  return NO_RATE_LIMIT_PATHS.has(normalized.toLowerCase())
}

export const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  bucket: 'api',
  skip: (req) => isRateLimitExemptPath(req.path),
})

export const uploadRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: 'Limite de uploads atingido. Tente novamente em 1 hora.',
  bucket: 'upload',
})

// Per-authenticated-user key generator. Falls back to IP for unauthenticated requests.
const userKey = (req: Request) => {
  const userId = (req as Request & { user?: { userId: number } }).user?.userId
  return userId ? `user:${userId}` : `ip:${req.ip || 'unknown'}`
}

export const reviewCreateRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 5,
  message: 'Limite diário de avaliações atingido. Tente novamente amanhã.',
  keyGenerator: userKey,
  bucket: 'review-create',
})

export const reviewFlagRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Demasiadas denúncias. Tente novamente mais tarde.',
  keyGenerator: userKey,
  bucket: 'review-flag',
})

export const messageSendRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Está a enviar mensagens demasiado depressa. Aguarde um momento.',
  keyGenerator: userKey,
  bucket: 'message-send',
})

export const threadCreateRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 15,
  message: 'Limite de novas conversas atingido. Tente novamente mais tarde.',
  keyGenerator: userKey,
  bucket: 'thread-create',
})

export const serviceCreateRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 10,
  message: 'Limite diário de novos anúncios atingido. Tente novamente amanhã.',
  keyGenerator: userKey,
  bucket: 'service-create',
})

// Criar um perfil de breeder envolve auto-promoção de role e e' irreversivel
// na pratica (delete e' soft + cooldown). Limitamos a 3/dia por utilizador
// para impedir scripts que tentem criar perfis em massa (e.g. para
// abusar de slots de destaque ou inflacionar listagens).
export const breederCreateRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 3,
  message: 'Limite diário de criação de perfis atingido. Tente novamente amanhã.',
  keyGenerator: userKey,
  bucket: 'breeder-create',
})

export const serviceReportRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Demasiadas denúncias. Tente novamente mais tarde.',
  keyGenerator: userKey,
  bucket: 'service-report',
})

export const feedbackCreateRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 10,
  message: 'Limite diário de feedback atingido. Tente novamente amanhã.',
  keyGenerator: userKey,
  bucket: 'feedback-create',
})

// "Pedir um serviço" é público (anónimo ou autenticado) — chave por IP.
// 10 pedidos/hora é folgado para uso humano e trava spam de formulário.
export const serviceRequestCreateRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: 'Limite de pedidos atingido. Tente novamente dentro de uma hora.',
  bucket: 'service-request-create',
})

// Protege as mutacoes owner-side de servicos (PATCH/DELETE/publish/pause)
// de abuso ou scripts mal-comportados. Limite generoso — reflecte uso normal.
export const serviceMutationRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: 'Demasiadas alterações ao anúncio. Aguarde um momento.',
  keyGenerator: userKey,
  bucket: 'service-mutation',
})

// Mesma logica para mutacoes owner-side de perfis de criador
// (PATCH /me, reorder, delete photo, submit-verification, delete profile).
// Sem isto, um cliente comprometido podia spammar reorder ou re-submeter
// para verificacao em loop.
export const breederMutationRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  message: 'Demasiadas alterações ao perfil de criador. Aguarde um momento.',
  keyGenerator: userKey,
  bucket: 'breeder-mutation',
})

// Forgot-password tem dois vectores de abuso distintos:
// 1) Atacante usa um IP para martelar emails de varias vitimas (IP-bound).
// 2) Atacante usa varios IPs para bombardear o email de uma so vitima
//    (target-bound — email-bombing). O rate-limit de auth so trata (1).
// Aplicamos ambos os limites ao endpoint para cobrir as duas dimensoes.
const forgotPwEmailKey = (req: Request) => {
  const email = (req.body as { email?: string } | undefined)?.email?.toLowerCase().trim()
  // Quando nao ha email no body, recai sobre IP — o validador Zod a jusante
  // devolve 400 e este hit acaba por ser inocuo.
  return email ? `email:${email}` : `ip:${req.ip || 'unknown'}`
}

export const forgotPasswordEmailRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: 'Demasiados pedidos de recuperação para este email. Tente novamente em 1 hora.',
  keyGenerator: forgotPwEmailKey,
  bucket: 'forgot-pw-email',
})

// Mesma logica para resend-verification: alem do rate-limit por IP
// (passwordResetRateLimit), aplicamos um limite por email-alvo para
// impedir email-bombing distribuido (atacante em multiplos IPs a
// dispara verifications para a inbox de uma vitima).
const resendVerifyEmailKey = (req: Request) => {
  const email = (req.body as { email?: string } | undefined)?.email?.toLowerCase().trim()
  return email ? `email:${email}` : `ip:${req.ip || 'unknown'}`
}

export const resendVerificationEmailRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  message: 'Demasiados pedidos de reenvio para este email. Tente novamente em 1 hora.',
  keyGenerator: resendVerifyEmailKey,
  bucket: 'resend-verify-email',
})

// Click tracking em sponsored slots e' um vector de fraude obvio: um
// script pode martelar POST /:slotId/click para inflacionar CTR de
// uma campanha (ou deflacionar a de um concorrente cruzando com
// referer falso). O `apiRateLimit` global (200/15min por IP) cobre o
// IP mas nao distingue por slot — um atacante pode dividir o budget
// por varios slots e na mesma alterar significativamente as metricas
// de cada um. Aplicamos um limite extra dedicado: por (IP, slotId),
// 5 cliques / 60s. Sufficient para utilizadores legitimos (cliques
// repetidos sao raros) e impede scripts simples sem state.
const sponsoredClickKey = (req: Request) => {
  const slotId = req.params?.slotId ?? 'unknown'
  return `${req.ip || 'unknown'}:${slotId}`
}

export const sponsoredSlotClickRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  // Mesmo a falhar, o tracking e' best-effort — devolvemos 204
  // silenciosamente em vez de 429 para nao revelar a politica ao
  // atacante. A logica de "silenciar 429" e' feita no controller.
  message: 'Rate limit',
  keyGenerator: sponsoredClickKey,
  bucket: 'sponsored-click',
})

// Search/list endpoints expensivos (full-text-ish ILIKE, joins, aggregates)
// sao alvo de scraping e DoS por volume — scripts que paginam toda a base
// de dados ou disparam queries pesadas em loop tight. O `apiRateLimit`
// global (200/15min) e' demasiado folgado para estes endpoints especificos.
// Usamos chave per-user (autenticado) ou per-IP (anonimo) para nao
// penalizar utilizadores legitimos partilhando NAT.
export const searchRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Demasiadas pesquisas. Aguarde um momento.',
  keyGenerator: userKey,
  bucket: 'search',
})

// `GET /api/home/reviews` corre em cada visita a homepage (tal como
// `/home/featured`), por isso tem bucket proprio e mais folgado — nao deve
// gastar o orcamento de 30/min das pesquisas nem bloquear visitantes que
// navegam para tras e para a frente. O payload e' cacheado 60s na API, logo
// o custo por pedido e' minimo. 60/min/IP da' 1 pedido/segundo sustentado.
export const homeReviewsRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Demasiados pedidos. Aguarde um momento.',
  keyGenerator: userKey,
  bucket: 'home-reviews',
})

// RGPD data export (GET /users/me/export). E' uma query pesada com 12+
// nested includes (breeder, services, threads, messages, reviews,
// reports, consent logs, audit log). Sem limite dedicado, um cliente
// comprometido podia disparar exports em loop e degradar a BD para
// outros utilizadores. RGPD Art. 12(5): pedidos manifestamente infundados
// ou excessivos podem ser limitados. 3 exports/dia/utilizador e' folgado
// para uso legitimo (raramente um humano exporta mais do que uma vez por
// semana) e suficiente para impedir DoS por export.
export const dataExportRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 3,
  message: 'Limite diário de exportações atingido. Tente novamente amanhã.',
  keyGenerator: userKey,
  bucket: 'data-export',
})
