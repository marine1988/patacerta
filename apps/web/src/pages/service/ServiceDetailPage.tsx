import { useState, lazy, Suspense } from 'react'
import { useParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useLocalizedNavigate } from '../../i18n/LocaleContext'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { queryKeys } from '../../lib/queryKeys'
import { extractApiError } from '../../lib/errors'
import type { PaginatedMeta } from '../../lib/pagination'
import type { ServiceReviewItem } from '../../lib/reviews'
import { useAuth } from '../../hooks/useAuth'
import { usePageMeta } from '../../hooks/usePageMeta'
import { serviceLandingPath, slugify } from '@patacerta/shared'
import { serviceJsonLd, breadcrumbListJsonLd } from '../../lib/jsonld'
import { buildServiceMetaDescription } from '../../lib/seo'
import { formatDate } from '../../lib/dates'
import { formatPrice } from '../../lib/format'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Spinner } from '../../components/ui/Spinner'
import { Avatar } from '../../components/ui/Avatar'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/ui/EmptyState'
import { StarRating } from '../../components/shared/StarRating'
import { ImageFallback } from '../../components/ui/ImageFallback'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'
import { NewThreadModal } from '../../components/messages/NewThreadModal'
import { ReportMessageModal } from '../../components/messages/ReportMessageModal'
import { PhotoLightbox } from '../../components/shared/PhotoLightbox'
import { ReviewForm, type ReviewFormValues } from '../../components/reviews/ReviewForm'
import { FlagReviewModal } from '../../components/reviews/FlagReviewModal'
import { RatingHistogram } from '../../components/reviews/RatingHistogram'
import { ReplyReviewModal } from '../../components/reviews/ReplyReviewModal'
import { ReviewCard } from '../../components/reviews/ReviewCard'
import { Pagination } from '../../components/ui/Pagination'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { type ServiceBase, type ServiceCategory, type ServicePhoto } from '../../lib/services'
import { amenityLabel, languageLabel, offeredLabel } from '../../lib/serviceProfile'
import { AdContainer, AD_SLOTS } from '../../components/ads'

const MiniMap = lazy(() =>
  import('../../components/map/MiniMap').then((m) => ({ default: m.MiniMap })),
)

interface ServiceDetail extends ServiceBase {
  photos: ServicePhoto[]
  category: ServiceCategory
  provider: { id: number; firstName: string; lastName: string; avatarUrl: string | null }
  coverageAreas?: Array<{ municipality: { id: number; namePt: string } }>
}

interface ServiceReviewsResponse {
  data: ServiceReviewItem[]
  meta: PaginatedMeta
  summary: {
    avgRating: number | null
    totalReviews: number
    distribution: Record<1 | 2 | 3 | 4 | 5, number>
  } | null
}

type ReviewSort = 'recent' | 'oldest' | 'highest' | 'lowest'

const REVIEWS_PAGE_SIZE = 10

// ─── Skeleton ────────────────────────────────────────────────────────

function ServiceDetailSkeleton() {
  return (
    <div className="page-container animate-pulse">
      <div className="mb-6 h-4 w-64 rounded bg-gray-200" />
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card hover={false}>
            <div className="aspect-[4/3] w-full rounded-lg bg-gray-200" />
            <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="aspect-square rounded-md bg-gray-200" />
              ))}
            </div>
          </Card>
          <Card hover={false}>
            <div className="h-5 w-24 rounded bg-gray-200" />
            <div className="mt-3 h-7 w-3/4 rounded bg-gray-200" />
            <div className="mt-2 h-4 w-1/2 rounded bg-gray-200" />
          </Card>
          <Card hover={false}>
            <div className="h-5 w-32 rounded bg-gray-200" />
            <div className="mt-3 space-y-2">
              <div className="h-4 w-full rounded bg-gray-200" />
              <div className="h-4 w-11/12 rounded bg-gray-200" />
              <div className="h-4 w-4/5 rounded bg-gray-200" />
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card hover={false}>
            <div className="h-5 w-28 rounded bg-gray-200" />
            <div className="mt-3 flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-gray-200" />
              <div className="space-y-2">
                <div className="h-4 w-32 rounded bg-gray-200" />
                <div className="h-3 w-20 rounded bg-gray-200" />
              </div>
            </div>
          </Card>
          <Card hover={false}>
            <div className="h-5 w-24 rounded bg-gray-200" />
            <div className="mt-4 space-y-3">
              <div className="h-10 w-full rounded bg-gray-200" />
              <div className="h-10 w-full rounded bg-gray-200" />
            </div>
          </Card>
          <Card hover={false}>
            <div className="h-5 w-28 rounded bg-gray-200" />
            <div className="mt-3 h-48 w-full rounded-lg bg-gray-200" />
          </Card>
        </div>
      </div>
    </div>
  )
}

// ─── Bloco "Partilhar" ───────────────────────────────────────────────

function ShareLinks({ title, url }: { title: string; url: string }) {
  const [copied, setCopied] = useState(false)
  const encodedUrl = encodeURIComponent(url)
  const encodedTitle = encodeURIComponent(title)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback silencioso — o utilizador pode copiar manualmente.
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={handleCopy}
        className="btn-secondary flex-1 text-xs"
        aria-label="Copiar ligação"
      >
        {copied ? 'Ligação copiada' : 'Copiar ligação'}
      </button>
      <a
        href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className="btn-secondary flex-1 text-xs"
        aria-label="Partilhar no WhatsApp"
      >
        WhatsApp
      </a>
      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className="btn-secondary flex-1 text-xs"
        aria-label="Partilhar no Facebook"
      >
        Facebook
      </a>
    </div>
  )
}

// ─── Pagina ──────────────────────────────────────────────────────────

export function ServiceDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const navigate = useLocalizedNavigate()
  const queryClient = useQueryClient()

  const [activePhoto, setActivePhoto] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [threadModalOpen, setThreadModalOpen] = useState(false)
  const [threadError, setThreadError] = useState<string | null>(null)
  const [reportModalOpen, setReportModalOpen] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)
  const [reportSuccess, setReportSuccess] = useState(false)

  // Reviews state
  const [reviewSort, setReviewSort] = useState<ReviewSort>('recent')
  const [reviewPage, setReviewPage] = useState(1)
  const [reviewModalOpen, setReviewModalOpen] = useState(false)
  const [editingReview, setEditingReview] = useState<ServiceReviewItem | null>(null)
  const [flagTarget, setFlagTarget] = useState<ServiceReviewItem | null>(null)
  const [replyTarget, setReplyTarget] = useState<ServiceReviewItem | null>(null)
  const [reviewActionError, setReviewActionError] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirm()

  const {
    data: service,
    isLoading,
    isError,
  } = useQuery<ServiceDetail>({
    queryKey: ['service', id],
    queryFn: () => api.get(`/services/${id}`).then((r) => r.data),
    enabled: !!id,
  })

  // SEO — so' actualiza o head depois de termos os dados; o titulo/descricao
  // sao stable em re-renders gracas a' identidade dos campos.
  // Path canonico: prefere slug. Nginx redirecciona `/servicos/<id>` para
  // `/servicos/<slug>` via 301, logo este path sera' o canonico final.
  const servicePath = service?.slug
    ? `/servicos/${service.slug}`
    : id
      ? `/servicos/${id}`
      : '/servicos'
  // Mesma fonte para Breadcrumbs visuais e JSON-LD: garantimos paridade
  // entre o que o utilizador ve e o que Google indexa.
  const breadcrumbs: BreadcrumbItem[] = service
    ? [
        { name: 'Início', path: '/' },
        { name: 'Serviços', path: '/pesquisar?tipo=servicos' },
        {
          name: service.category.namePt,
          path: `/pesquisar?tipo=servicos&categoria=${service.category.id}`,
        },
        { name: service.title, path: servicePath },
      ]
    : []
  usePageMeta({
    title: service ? `${service.title} — ${service.category.namePt}` : 'Anúncio',
    description: service ? buildServiceMetaDescription(service) : undefined,
    canonicalPath: servicePath,
    imageUrl: service?.photos[0]?.url,
    type: 'article',
    // noIndex defensivo durante loading/erro: evita indexar páginas com
    // title genérico "Anúncio" e canonical truncado.
    noIndex: isError || (!isLoading && !service),
    jsonLd: service
      ? [
          serviceJsonLd({
            path: servicePath,
            name: service.title,
            description: service.description.replace(/\s+/g, ' ').trim().slice(0, 500),
            image: service.photos[0]?.url ?? null,
            priceCents: service.priceCents,
            currency: 'EUR',
            areaServed: `${service.municipality.namePt}, ${service.district.namePt}`,
            providerName:
              `${service.provider.firstName} ${service.provider.lastName}`.trim() || null,
            avgRating: service.avgRating != null ? Number(service.avgRating) : null,
            reviewCount: service.reviewCount,
          }),
          breadcrumbListJsonLd(breadcrumbs),
        ]
      : undefined,
  })

  const isSelf = !!user && !!service && service.providerId === user.id
  const canWriteReview = !!user && !isSelf

  // O `id` da URL pode ser slug ou numero (rota /servicos/:id aceita ambos
  // e getServiceById no backend resolve via isNumericId). Para endpoints
  // que recebem `serviceId` como query param (reviews/eligibility) ou que
  // chamam parseId() no path (contact/report), precisamos do ID numerico.
  // Number(slug) devolvia NaN e batia 400 — pega no service.id resolvido.
  const serviceNumericId = service?.id ?? null

  const eligibilityQuery = useQuery<{
    eligible: boolean
    reason: string | null
    detail: {
      threadFound: boolean
      sentByAuthor: number
      sentByCounterparty: number
      windowDays: number
      minPerSide: number
    }
  }>({
    queryKey: ['service-review-eligibility', { serviceId: serviceNumericId }],
    queryFn: () =>
      api
        .get('/service-reviews/eligibility', { params: { serviceId: serviceNumericId } })
        .then((r) => r.data),
    enabled: !!serviceNumericId && canWriteReview,
    staleTime: 30_000,
  })

  const contactMutation = useMutation({
    mutationFn: (values: { subject: string; body: string }) =>
      api.post(`/services/${serviceNumericId}/contact`, values).then((r) => r.data),
    onSuccess: (res) => {
      setThreadModalOpen(false)
      setThreadError(null)
      navigate(`/area-pessoal?tab=mensagens&threadId=${res.threadId}`)
    },
    onError: (err) => {
      setThreadError(extractApiError(err, 'Erro ao enviar mensagem.'))
    },
  })

  const reportMutation = useMutation({
    mutationFn: (reason: string) =>
      api.post(`/services/${serviceNumericId}/report`, { reason }).then((r) => r.data),
    onSuccess: () => {
      setReportModalOpen(false)
      setReportError(null)
      setReportSuccess(true)
    },
    onError: (err) => {
      setReportError(extractApiError(err, 'Erro ao enviar denúncia.'))
    },
  })

  // ─── Reviews ──────────────────────────────────────────────────────
  const reviewsQuery = useQuery<ServiceReviewsResponse>({
    queryKey: queryKeys.reviews.byService(serviceNumericId, reviewSort, reviewPage),
    queryFn: () =>
      api
        .get('/service-reviews', {
          params: {
            serviceId: serviceNumericId,
            page: reviewPage,
            limit: REVIEWS_PAGE_SIZE,
            sort: reviewSort,
          },
        })
        .then((r) => r.data),
    enabled: !!serviceNumericId,
  })

  // Própria review do autor (todos os status). O listing público filtra a
  // PUBLISHED; sem esta query, uma review em PENDING/HIDDEN/FLAGGED ficaria
  // invisível ao próprio autor e o botão "Escrever avaliação" reapareceria,
  // levando a 409 REVIEW_EXISTS no POST. O backend devolve todos os status
  // quando authorId === requester.userId.
  const myReviewQuery = useQuery<ServiceReviewsResponse>({
    queryKey: queryKeys.reviews.myOnService(serviceNumericId, user?.id),
    queryFn: () =>
      api
        .get('/service-reviews', {
          params: { serviceId: serviceNumericId, authorId: user!.id, page: 1, limit: 1 },
        })
        .then((r) => r.data),
    enabled: !!serviceNumericId && !!user && !isSelf,
    staleTime: 30_000,
  })

  const reviews = reviewsQuery.data?.data ?? []
  const reviewSummary = reviewsQuery.data?.summary
  const reviewMeta = reviewsQuery.data?.meta
  const totalReviewPages = reviewMeta?.totalPages ?? 1
  const myReview =
    myReviewQuery.data?.data?.[0] ??
    (user ? reviews.find((r) => r.authorId === user.id) : undefined)

  function invalidateReviews() {
    queryClient.invalidateQueries({ queryKey: queryKeys.reviews.serviceReviewsAll() })
    queryClient.invalidateQueries({ queryKey: ['service', id] })
    queryClient.invalidateQueries({ queryKey: ['my-service-reviews'] })
  }

  const createReviewMutation = useMutation({
    mutationFn: (values: ReviewFormValues) =>
      api.post('/service-reviews', { serviceId: serviceNumericId, ...values }).then((r) => r.data),
    onSuccess: () => {
      setReviewModalOpen(false)
      setEditingReview(null)
      setReviewActionError(null)
      invalidateReviews()
    },
    onError: (err) => {
      setReviewActionError(extractApiError(err, 'Erro ao publicar avaliação.'))
    },
  })

  const updateReviewMutation = useMutation({
    mutationFn: ({ reviewId, values }: { reviewId: number; values: ReviewFormValues }) =>
      api.patch(`/service-reviews/${reviewId}`, values).then((r) => r.data),
    onSuccess: () => {
      setReviewModalOpen(false)
      setEditingReview(null)
      setReviewActionError(null)
      invalidateReviews()
    },
    onError: (err) => {
      setReviewActionError(extractApiError(err, 'Erro ao atualizar avaliação.'))
    },
  })

  const deleteReviewMutation = useMutation({
    mutationFn: (reviewId: number) => api.delete(`/service-reviews/${reviewId}`),
    onSuccess: () => {
      setReviewActionError(null)
      invalidateReviews()
    },
    onError: (err) => {
      setReviewActionError(extractApiError(err, 'Erro ao eliminar avaliação.'))
    },
  })

  const flagReviewMutation = useMutation({
    mutationFn: ({ reviewId, reason }: { reviewId: number; reason: string }) =>
      api.post(`/service-reviews/${reviewId}/flag`, { reason }).then((r) => r.data),
    onSuccess: () => {
      setFlagTarget(null)
      setReviewActionError(null)
      invalidateReviews()
    },
    onError: (err) => {
      setReviewActionError(extractApiError(err, 'Erro ao denunciar avaliação.'))
    },
  })

  const replyMutation = useMutation({
    mutationFn: ({ reviewId, reply }: { reviewId: number; reply: string }) =>
      api.post(`/service-reviews/${reviewId}/reply`, { reply }).then((r) => r.data),
    onSuccess: () => {
      setReplyTarget(null)
      setReviewActionError(null)
      invalidateReviews()
    },
    onError: (err) => {
      setReviewActionError(extractApiError(err, 'Erro ao publicar resposta.'))
    },
  })

  function handleSendMessageClick() {
    if (!user) {
      navigate('/entrar?next=' + encodeURIComponent(`/servicos/${id}`))
      return
    }
    if (isSelf) return
    setThreadError(null)
    setThreadModalOpen(true)
  }

  function handleReportClick() {
    if (!user) {
      navigate('/entrar?next=' + encodeURIComponent(`/servicos/${id}`))
      return
    }
    setReportError(null)
    setReportSuccess(false)
    setReportModalOpen(true)
  }

  function handleWriteReviewClick() {
    if (!user) {
      navigate('/entrar?next=' + encodeURIComponent(`/servicos/${id}`))
      return
    }
    setEditingReview(myReview ?? null)
    setReviewActionError(null)
    setReviewModalOpen(true)
  }

  function handleReviewSubmit(values: ReviewFormValues) {
    if (editingReview) {
      updateReviewMutation.mutate({ reviewId: editingReview.id, values })
    } else {
      createReviewMutation.mutate(values)
    }
  }

  async function handleDeleteReview(reviewId: number) {
    const ok = await confirm({
      title: 'Eliminar avaliação',
      message: 'Tem a certeza que deseja eliminar a sua avaliação? Esta acção é irreversível.',
      confirmLabel: 'Eliminar',
      variant: 'danger',
    })
    if (ok) {
      deleteReviewMutation.mutate(reviewId)
    }
  }

  function openLightbox(idx: number) {
    setActivePhoto(idx)
    setLightboxOpen(true)
  }

  if (isLoading) {
    return <ServiceDetailSkeleton />
  }

  if (isError || !service) {
    return (
      <div className="page-container">
        <div className="mx-auto max-w-md text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100">
            <svg
              className="h-8 w-8 text-gray-400"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="1.5"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9 5.25h.008v.008H12v-.008z"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Anúncio não encontrado</h1>
          <p className="mt-2 text-gray-600">
            O anúncio que procura não existe, foi removido ou já não está activo.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/pesquisar?tipo=servicos" className="btn-primary">
              Ver outros serviços
            </Link>
            <Link to="/" className="btn-secondary">
              Ir para a página inicial
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const photos = service.photos
  const hasPhotos = photos.length > 0
  const activeUrl = hasPhotos ? photos[activePhoto]?.url : null
  const providerName = `${service.provider.firstName} ${service.provider.lastName}`.trim()
  // Construir o shareUrl a partir do origin + pathname evita propagar
  // query params (e.g. ?utm_source, ?ref) e fragmentos que pertencem
  // a sessao de quem partilha mas nao deveriam viajar com o link.
  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : `https://patacerta.pt/servicos/${id}`

  const hasContactDetails = !!service.phone || !!service.website

  // Perfil do serviço (allowlists). Ausente/[] = secção não aparece — os
  // anúncios anteriores a esta feature ficam iguais.
  const languages = service.languages ?? []
  const amenities = service.amenities ?? []
  const servicesOffered = service.servicesOffered ?? []
  const hasProfile = languages.length > 0 || amenities.length > 0 || servicesOffered.length > 0

  return (
    <div className="page-container">
      <Breadcrumbs items={breadcrumbs} className="mb-6" />

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Main */}
        <div className="space-y-6 lg:col-span-2">
          {/* Gallery */}
          <Card hover={false}>
            <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-gray-100">
              {activeUrl ? (
                <button
                  type="button"
                  onClick={() => openLightbox(activePhoto)}
                  className="group relative block h-full w-full"
                  aria-label="Ampliar foto"
                >
                  <ImageFallback
                    src={activeUrl}
                    alt={service.title}
                    variant="service"
                    className="transition group-hover:opacity-95"
                  />
                  <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/40 p-1.5 text-white opacity-0 transition group-hover:opacity-100">
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth="2"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"
                      />
                    </svg>
                  </span>
                </button>
              ) : (
                <ImageFallback
                  src={null}
                  alt={service.title}
                  variant="service"
                  label="Sem fotos disponíveis"
                />
              )}
            </div>
            {photos.length > 1 && (
              <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                {photos.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      // Primeiro clique: muda a foto activa. Clique numa
                      // miniatura ja' activa: abre o lightbox. Da acesso
                      // ao lightbox por teclado (Enter) sem precisar de
                      // dblclick (que nao tem equivalente kbd).
                      if (idx === activePhoto) openLightbox(idx)
                      else setActivePhoto(idx)
                    }}
                    onDoubleClick={() => openLightbox(idx)}
                    className={`aspect-square overflow-hidden rounded-md border-2 ${
                      idx === activePhoto ? 'border-caramel-600' : 'border-transparent'
                    }`}
                    aria-label={
                      idx === activePhoto
                        ? `Foto ${idx + 1} (activa, premir para ampliar)`
                        : `Foto ${idx + 1}`
                    }
                  >
                    <ImageFallback src={p.url} alt="" variant="service" size="compact" decorative />
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Header */}
          <Card hover={false}>
            <div className="space-y-3">
              <div className="space-y-2 sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-6 sm:space-y-0">
                <Badge variant="blue" className="justify-self-start">
                  {service.category.namePt}
                </Badge>
                <div className="shrink-0 text-left sm:text-right">
                  <p className="whitespace-nowrap text-xl font-bold text-gray-900 sm:text-2xl">
                    {formatPrice(service.priceCents, service.priceUnit)}
                  </p>
                  {service.publishedAt && (
                    <p className="mt-1 text-xs text-gray-500">
                      Publicado em {formatDate(service.publishedAt)}
                    </p>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <h1 className="text-2xl font-bold text-gray-900">{service.title}</h1>
                <p className="mt-1 text-sm text-gray-500">
                  {service.municipality.namePt}, {service.district.namePt}
                  {service.serviceRadiusKm !== null && (
                    <> · Desloca-se até {service.serviceRadiusKm} km</>
                  )}
                  {service.maxDogs != null && (
                    <span data-testid="service-max-dogs">
                      {' '}
                      · Até {service.maxDogs} cães em simultâneo
                    </span>
                  )}
                </p>
                <Link
                  to={serviceLandingPath(
                    service.category.nameSlug,
                    slugify(service.district.namePt),
                    slugify(service.municipality.namePt),
                  )}
                  data-testid="service-landing-link"
                  className="mt-1 inline-block text-sm font-medium text-caramel-700 hover:underline"
                >
                  Ver mais {service.category.namePt} em {service.municipality.namePt}
                </Link>
                {service.coverageAreas && service.coverageAreas.length > 0 && (
                  <p className="mt-1 text-sm text-gray-500">
                    Também presta serviço em:{' '}
                    <span className="text-gray-700">
                      {service.coverageAreas.map((c) => c.municipality.namePt).join(', ')}
                    </span>
                  </p>
                )}
                {service.avgRating != null && service.reviewCount > 0 && (
                  <div className="mt-2 flex items-center gap-2 text-sm">
                    <StarRating rating={Math.round(Number(service.avgRating))} size="sm" />
                    <span className="font-semibold text-gray-900">
                      {Number(service.avgRating).toFixed(1)}
                    </span>
                    <span className="text-gray-500">({service.reviewCount})</span>
                  </div>
                )}
              </div>
            </div>
          </Card>

          {/* Description */}
          <Card hover={false}>
            <h2 className="text-lg font-semibold text-gray-900">Descrição</h2>
            <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-gray-600">
              {service.description}
            </div>
          </Card>

          {/* Perfil do serviço — só aparece quando o anunciante preencheu */}
          {hasProfile && (
            <Card hover={false}>
              <h2 className="text-lg font-semibold text-gray-900">Perfil do serviço</h2>
              <div className="mt-4 space-y-5" data-testid="service-profile">
                {languages.length > 0 && (
                  <div data-testid="service-languages">
                    <h3 className="text-sm font-semibold text-gray-800">Idiomas falados</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {languages.map((code) => (
                        <Badge key={code} variant="gray">
                          {languageLabel(code)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
                {amenities.length > 0 && (
                  <div data-testid="service-amenities">
                    <h3 className="text-sm font-semibold text-gray-800">Ambiente e comodidades</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {amenities.map((code) => (
                        <Badge key={code} variant="green">
                          {amenityLabel(code)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
                {servicesOffered.length > 0 && (
                  <div data-testid="service-offered">
                    <h3 className="text-sm font-semibold text-gray-800">Serviços oferecidos</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {servicesOffered.map((code) => (
                        <Badge key={code} variant="blue">
                          {offeredLabel(code)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* Reviews */}
          <Card hover={false}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-gray-900">
                Avaliações
                {reviewSummary && (
                  <span className="ml-2 text-sm font-normal text-gray-500">
                    ({reviewSummary.totalReviews})
                  </span>
                )}
              </h2>
              {canWriteReview &&
                (() => {
                  if (myReview) {
                    return (
                      <Button size="sm" onClick={handleWriteReviewClick}>
                        Editar avaliação
                      </Button>
                    )
                  }
                  const elig = eligibilityQuery.data
                  const blocked = elig ? !elig.eligible : false
                  return (
                    <Button
                      size="sm"
                      onClick={handleWriteReviewClick}
                      disabled={blocked || eligibilityQuery.isLoading}
                      title={blocked ? (elig?.reason ?? undefined) : undefined}
                    >
                      Escrever avaliação
                    </Button>
                  )
                })()}
            </div>
            {canWriteReview && myReview && myReview.status !== 'PUBLISHED' && (
              <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">
                  {myReview.status === 'HIDDEN'
                    ? 'A sua avaliação foi ocultada pela moderação.'
                    : myReview.status === 'FLAGGED'
                      ? 'A sua avaliação está sob revisão.'
                      : 'A sua avaliação está pendente de moderação.'}
                </p>
                {myReview.moderationReason && (
                  <p className="mt-1 text-xs">Motivo: {myReview.moderationReason}</p>
                )}
                <p className="mt-1 text-xs">
                  Pode editar para corrigir e voltar a submeter para moderação.
                </p>
              </div>
            )}
            {canWriteReview &&
              !myReview &&
              eligibilityQuery.data &&
              !eligibilityQuery.data.eligible && (
                <p className="mt-2 text-sm text-gray-500">{eligibilityQuery.data.reason}</p>
              )}

            {reviewSummary && reviewSummary.totalReviews > 0 && (
              <div className="mt-6">
                <RatingHistogram
                  distribution={reviewSummary.distribution}
                  total={reviewSummary.totalReviews}
                  avgRating={reviewSummary.avgRating}
                />
              </div>
            )}

            {reviewSummary && reviewSummary.totalReviews > 0 && (
              <div className="mt-4 flex items-center justify-between">
                <div className="w-48">
                  <Select
                    label=""
                    aria-label="Ordenar avaliações"
                    options={[
                      { value: 'recent', label: 'Mais recentes' },
                      { value: 'oldest', label: 'Mais antigas' },
                      { value: 'highest', label: 'Melhor avaliadas' },
                      { value: 'lowest', label: 'Pior avaliadas' },
                    ]}
                    value={reviewSort}
                    onChange={(e) => {
                      setReviewSort(e.target.value as ReviewSort)
                      setReviewPage(1)
                    }}
                  />
                </div>
              </div>
            )}

            {reviews.length === 0 ? (
              <div className="py-8">
                <EmptyState
                  title="Ainda sem avaliações"
                  description={
                    canWriteReview
                      ? 'Seja a primeira pessoa a avaliar este serviço.'
                      : isSelf
                        ? 'O seu serviço ainda não tem avaliações.'
                        : !user
                          ? 'Inicie sessão para avaliar este serviço.'
                          : 'Este serviço ainda não tem avaliações.'
                  }
                />
              </div>
            ) : (
              <div className="mt-4 divide-y divide-gray-100">
                {reviews.map((review) => {
                  const isOwn = user?.id === review.authorId
                  return (
                    <ReviewCard
                      key={review.id}
                      variant="list-item"
                      review={review}
                      ownLabel={isOwn ? 'A sua avaliação' : undefined}
                      replyLabel="Resposta do anunciante"
                      actions={
                        isOwn ? (
                          <>
                            <button
                              type="button"
                              onClick={handleWriteReviewClick}
                              className="text-caramel-600 hover:underline"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteReview(review.id)}
                              className="text-red-600 hover:underline"
                              disabled={deleteReviewMutation.isPending}
                            >
                              Eliminar
                            </button>
                          </>
                        ) : isSelf ? (
                          <button
                            type="button"
                            onClick={() => {
                              setReviewActionError(null)
                              setReplyTarget(review)
                            }}
                            className="text-caramel-600 hover:underline"
                          >
                            {review.reply ? 'Editar resposta' : 'Responder'}
                          </button>
                        ) : (
                          user && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewActionError(null)
                                setFlagTarget(review)
                              }}
                              className="text-gray-500 hover:text-red-600 hover:underline"
                            >
                              Denunciar
                            </button>
                          )
                        )
                      }
                    />
                  )
                })}
              </div>
            )}

            <Pagination
              page={reviewPage}
              totalPages={totalReviewPages}
              onChange={setReviewPage}
              disabled={reviewsQuery.isFetching}
              format="full"
              withBorder
            />
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Provider */}
          <Card hover={false}>
            <h3 className="text-base font-semibold text-gray-900">Anunciante</h3>
            <div className="mt-3 flex items-center gap-3">
              <Avatar
                name={providerName || 'Anunciante'}
                imageUrl={service.provider.avatarUrl ?? undefined}
                size="md"
              />
              <div>
                <p className="text-sm font-medium text-gray-900">{providerName || 'Anunciante'}</p>
                <p className="text-xs text-gray-500">Contacto pelas mensagens da PataCerta</p>
              </div>
            </div>
          </Card>

          {/* Contact */}
          <Card hover={false}>
            <h3 className="text-base font-semibold text-gray-900">Contactar</h3>
            <div className="mt-4 space-y-3">
              <Button
                variant="primary"
                className="w-full"
                onClick={handleSendMessageClick}
                disabled={isSelf}
                title={
                  isSelf ? 'Não pode enviar uma mensagem sobre o seu próprio anúncio' : undefined
                }
              >
                {isSelf ? 'O seu anúncio' : 'Enviar mensagem'}
              </Button>

              {service.phone && (
                <a
                  href={`tel:${service.phone.replace(/\s/g, '')}`}
                  className="btn-secondary flex w-full items-center justify-center gap-2"
                >
                  {service.phone}
                </a>
              )}

              {service.website && (
                <a
                  href={service.website}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="btn-secondary flex w-full items-center justify-center gap-2"
                >
                  Website do anunciante
                </a>
              )}

              {!hasContactDetails && !isSelf && (
                <p className="text-center text-xs text-gray-500">
                  O anunciante não indicou um contacto directo. Envie uma mensagem para esclarecer
                  dúvidas.
                </p>
              )}

              {!isSelf && (
                <button
                  type="button"
                  onClick={handleReportClick}
                  className="block w-full text-center text-xs text-gray-500 hover:text-red-600 hover:underline"
                >
                  Denunciar anúncio
                </button>
              )}

              {reportSuccess && (
                <p className="text-center text-xs text-green-600">Denúncia registada. Obrigado.</p>
              )}
            </div>
          </Card>

          {/* Share */}
          <Card hover={false}>
            <h3 className="text-base font-semibold text-gray-900">Partilhar</h3>
            <p className="mt-1 text-xs text-gray-500">Conhece alguém que precise deste serviço?</p>
            <div className="mt-3">
              <ShareLinks title={service.title} url={shareUrl} />
            </div>
          </Card>

          {/* Slot de publicidade — só renderiza se VITE_ADSENSE_ENABLED */}
          <AdContainer
            slot={AD_SLOTS.serviceDetail}
            placement="service-detail-sidebar"
            minHeight={250}
          />

          {/* Location */}
          <Card hover={false}>
            <h3 className="text-base font-semibold text-gray-900">Localização</h3>
            {service.latitude !== null && service.longitude !== null ? (
              <div className="mt-3">
                <Suspense
                  fallback={
                    <div className="flex h-48 items-center justify-center rounded-lg bg-gray-100">
                      <Spinner size="sm" />
                    </div>
                  }
                >
                  <MiniMap
                    latitude={service.latitude}
                    longitude={service.longitude}
                    label={`${service.title} · ${service.municipality.namePt}`}
                  />
                </Suspense>
              </div>
            ) : (
              <div className="mt-3 flex h-48 items-center justify-center rounded-lg bg-gray-100 text-sm text-gray-400">
                Localização não disponível
              </div>
            )}
            <p className="mt-2 text-sm text-gray-500">
              {service.municipality.namePt}, {service.district.namePt}
            </p>
          </Card>
        </div>
      </div>

      <PhotoLightbox
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        photos={photos}
        startIndex={activePhoto}
        alt={service.title}
      />

      <NewThreadModal
        isOpen={threadModalOpen}
        onClose={() => setThreadModalOpen(false)}
        onSubmit={(values) => contactMutation.mutate(values)}
        title={`Contactar sobre: ${service.title}`}
        defaultSubject={`Interesse em: ${service.title}`}
        subjectPlaceholder="Ex.: disponibilidade e preço"
        bodyPlaceholder="Olá, gostava de saber mais sobre este serviço…"
        isSubmitting={contactMutation.isPending}
        errorMessage={threadError}
      />

      <ReportMessageModal
        isOpen={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        onSubmit={(reason) => reportMutation.mutate(reason)}
        title="Denunciar anúncio"
        description="Indique o motivo da denúncia. A nossa equipa analisa o anúncio com a maior brevidade possível."
        placeholder="Ex.: anúncio enganador, conteúdo impróprio, suspeita de fraude…"
        isSubmitting={reportMutation.isPending}
        errorMessage={reportError}
      />

      <ReviewForm
        isOpen={reviewModalOpen}
        onClose={() => {
          setReviewModalOpen(false)
          setEditingReview(null)
        }}
        onSubmit={handleReviewSubmit}
        mode={editingReview ? 'edit' : 'create'}
        initialValues={
          editingReview
            ? {
                rating: editingReview.rating,
                title: editingReview.title,
                body: editingReview.body ?? '',
              }
            : undefined
        }
        isSubmitting={createReviewMutation.isPending || updateReviewMutation.isPending}
        errorMessage={reviewActionError}
      />

      <FlagReviewModal
        isOpen={!!flagTarget}
        onClose={() => setFlagTarget(null)}
        onSubmit={(reason) =>
          flagTarget && flagReviewMutation.mutate({ reviewId: flagTarget.id, reason })
        }
        isSubmitting={flagReviewMutation.isPending}
        errorMessage={reviewActionError}
      />

      <ReplyReviewModal
        isOpen={!!replyTarget}
        onClose={() => setReplyTarget(null)}
        onSubmit={(reply) =>
          replyTarget && replyMutation.mutate({ reviewId: replyTarget.id, reply })
        }
        initialValue={replyTarget?.reply ?? ''}
        isSubmitting={replyMutation.isPending}
        errorMessage={reviewActionError}
      />
      {confirmDialog}
    </div>
  )
}
