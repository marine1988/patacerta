import { useState, lazy, Suspense } from 'react'
import { useParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale, useLocalizedNavigate } from '../../i18n/LocaleContext'
import { HTML_LANG, localizePath } from '../../i18n/routes'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { extractApiError } from '../../lib/errors'
import type { PaginatedMeta } from '../../lib/pagination'
import type { ReviewItem as ReviewItemBase } from '../../lib/reviews'
import { queryKeys } from '../../lib/queryKeys'
import { usePageMeta } from '../../hooks/usePageMeta'
import { buildBreederMetaDescription } from '../../lib/seo'
import { localBusinessJsonLd, breadcrumbListJsonLd } from '../../lib/jsonld'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'

type ReviewItem = ReviewItemBase & {
  breeder: { id: number; businessName: string }
}
import { useAuth } from '../../hooks/useAuth'
import { formatDateForLocale } from '../../lib/dates'
import { VerificationBadge } from '../../components/shared/VerificationBadge'
import { StarRating } from '../../components/shared/StarRating'
import { YouTubeEmbed } from '../../components/shared/YouTubeEmbed'
import { PhotoLightbox } from '../../components/shared/PhotoLightbox'
import { ImageFallback } from '../../components/ui/ImageFallback'
import { Avatar } from '../../components/ui/Avatar'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/ui/EmptyState'
import { Pagination } from '../../components/ui/Pagination'
import { Skeleton, SkeletonText } from '../../components/ui/Skeleton'
import { useConfirm } from '../../components/ui/ConfirmDialog'
import { ReviewForm, type ReviewFormValues } from '../../components/reviews/ReviewForm'
import { FlagReviewModal } from '../../components/reviews/FlagReviewModal'
import { RatingHistogram } from '../../components/reviews/RatingHistogram'
import { ReviewCard } from '../../components/reviews/ReviewCard'
import { NewThreadModal } from '../../components/messages/NewThreadModal'
import { AdContainer, AD_SLOTS } from '../../components/ads'

const MiniMap = lazy(() =>
  import('../../components/map/MiniMap').then((m) => ({ default: m.MiniMap })),
)

interface BreederPhoto {
  id: number
  url: string
  caption: string | null
  sortOrder: number
}

interface BreederDetail {
  id: number
  slug: string | null
  businessName: string
  verifiedAt: string | null
  description: string | null
  website: string | null
  phone: string | null
  status: string
  userId: number
  district: { id: number; namePt: string; latitude: number | null; longitude: number | null }
  municipality: { id: number; namePt: string }
  user: { id: number; firstName: string; lastName: string; avatarUrl: string | null }
  avgRating: number | null
  reviewCount: number
  createdAt: string
  photos?: BreederPhoto[]
  youtubeVideoId?: string | null
  cpcMember?: boolean
  fciAffiliated?: boolean
  vetCheckup?: boolean
  microchip?: boolean
  vaccinations?: boolean
  lopRegistry?: boolean
  kennelName?: boolean
  salesInvoice?: boolean
  food?: boolean
  initialTraining?: boolean
  pickupInPerson?: boolean
  deliveryByCar?: boolean
  deliveryByPlane?: boolean
  pickupNotes?: string | null
  breeds?: Array<{
    breed: { id: number; nameSlug: string; namePt: string; fciGroup: string | null }
  }>
  otherBreedsNote?: string | null
}

interface ReviewsResponse {
  data: ReviewItem[]
  meta: PaginatedMeta
  summary: {
    avgRating: number | null
    totalReviews: number
    distribution: Record<1 | 2 | 3 | 4 | 5, number>
  } | null
}

type SortOption = 'recent' | 'oldest' | 'highest' | 'lowest'

const PAGE_SIZE = 10

// ─── Skeleton ────────────────────────────────────────────────────────
// Espelha a layout real (header com avatar + grid 2/3 + sidebar 1/3)
// para evitar salto/CLS quando os dados chegam.

function BreederDetailSkeleton() {
  return (
    <div className="page-container animate-pulse">
      <Skeleton height="h-4" width="w-64" className="mb-6" />

      {/* Header: avatar + nome + meta */}
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center">
        <Skeleton height="h-24" width="w-24" rounded="rounded-full" animate={false} />
        <div className="flex-1 space-y-3">
          <Skeleton height="h-7" width="w-2/3" animate={false} />
          <Skeleton height="h-4" width="w-1/3" animate={false} />
          <Skeleton height="h-4" width="w-1/4" animate={false} />
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Coluna principal */}
        <div className="space-y-6 lg:col-span-2">
          <Card hover={false}>
            <Skeleton className="aspect-[16/9] w-full" rounded="rounded-lg" animate={false} />
            <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="aspect-square" rounded="rounded-md" animate={false} />
              ))}
            </div>
          </Card>

          <Card hover={false}>
            <Skeleton height="h-5" width="w-32" animate={false} />
            <SkeletonText lines={4} className="mt-3" />
          </Card>

          <Card hover={false}>
            <Skeleton height="h-5" width="w-40" animate={false} />
            <div className="mt-3 flex flex-wrap gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton
                  key={i}
                  height="h-7"
                  width="w-24"
                  rounded="rounded-full"
                  animate={false}
                />
              ))}
            </div>
          </Card>

          <Card hover={false}>
            <Skeleton height="h-5" width="w-36" animate={false} />
            <div className="mt-4 space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="border-b border-line/60 pb-4 last:border-b-0">
                  <div className="flex items-center gap-3">
                    <Skeleton height="h-10" width="w-10" rounded="rounded-full" animate={false} />
                    <div className="flex-1 space-y-2">
                      <Skeleton height="h-4" width="w-1/3" animate={false} />
                      <Skeleton height="h-3" width="w-1/4" animate={false} />
                    </div>
                  </div>
                  <SkeletonText lines={2} className="mt-3" />
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <Card hover={false}>
            <Skeleton height="h-5" width="w-28" animate={false} />
            <div className="mt-3 space-y-3">
              <Skeleton height="h-10" width="w-full" animate={false} />
              <Skeleton height="h-10" width="w-full" animate={false} />
            </div>
          </Card>

          <Card hover={false}>
            <Skeleton height="h-5" width="w-28" animate={false} />
            <Skeleton
              height="h-48"
              width="w-full"
              rounded="rounded-lg"
              className="mt-3"
              animate={false}
            />
          </Card>
        </div>
      </div>
    </div>
  )
}

export function BreederProfilePage() {
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const { t, locale } = useLocale()
  const navigate = useLocalizedNavigate()
  const queryClient = useQueryClient()

  const [sort, setSort] = useState<SortOption>('recent')
  const [page, setPage] = useState(1)
  const [reviewModalOpen, setReviewModalOpen] = useState(false)
  const [editingReview, setEditingReview] = useState<ReviewItem | null>(null)
  const [flagTarget, setFlagTarget] = useState<ReviewItem | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const [threadModalOpen, setThreadModalOpen] = useState(false)
  const [threadError, setThreadError] = useState<string | null>(null)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)

  const {
    data: breeder,
    isLoading,
    isError,
  } = useQuery<BreederDetail>({
    queryKey: ['breeder', id],
    queryFn: () => api.get(`/breeders/${id}`).then((r) => r.data),
    enabled: !!id,
  })

  // SEO: actualiza head com dados reais do criador, incluindo JSON-LD
  // LocalBusiness + AggregateRating + BreadcrumbList. Quando ainda não
  // há dados, usamos um título genérico "noindex" implícito (mas como o
  // crawler vai re-renderizar, o estado final é o que importa).
  // Path canonico = slug se disponivel, senao id (durante backfill).
  // Quando o utilizador entra em `/criador/<id-numerico>`, o nginx ja'
  // redirecciona 301 para `/criador/<slug>` antes de chegar ao SPA, logo
  // este path acaba sempre por ser slug em estado estavel.
  const breederPath = breeder?.slug
    ? `/criador/${breeder.slug}`
    : id
      ? `/criador/${id}`
      : '/criador'
  const breederPhotoUrl = breeder?.photos?.[0]?.url ?? null
  // Mesma fonte para Breadcrumbs visuais e JSON-LD: garantimos paridade
  // entre o que o utilizador ve e o que Google indexa.
  const breadcrumbs: BreadcrumbItem[] = breeder
    ? [
        { name: t('breadcrumb.home'), path: '/' },
        { name: t('breadcrumb.breeders'), path: '/pesquisar' },
        { name: breeder.businessName, path: breederPath },
      ]
    : []
  const localizedBreadcrumbs = breadcrumbs.map((item) => ({
    ...item,
    path: localizePath(item.path, locale),
  }))
  usePageMeta({
    title: breeder
      ? t('breeder.metaTitleWithPlace', {
          name: breeder.businessName,
          place: breeder.municipality.namePt,
        })
      : t('breeder.metaTitleGeneric'),
    description: breeder ? buildBreederMetaDescription(breeder, locale) : undefined,
    canonicalPath: breederPath,
    imageUrl: breederPhotoUrl ?? undefined,
    imageAlt: breeder ? t('breeder.heroAlt', { name: breeder.businessName }) : undefined,
    type: 'profile',
    // noIndex defensivo: enquanto carrega ou em erro/404, o head poderia
    // ser indexado com title genérico "Criador" e canonical truncado;
    // sinalizamos noindex até termos dados estáveis para evitar duplicação
    // SEO e indexação de páginas de erro.
    noIndex: isError || (!isLoading && !breeder),
    jsonLd: breeder
      ? [
          localBusinessJsonLd({
            path: breederPath,
            name: breeder.businessName,
            description: breeder.description,
            image: breederPhotoUrl,
            telephone: breeder.phone,
            addressLocality: breeder.municipality.namePt,
            addressRegion: breeder.district.namePt,
            latitude: breeder.district.latitude,
            longitude: breeder.district.longitude,
            avgRating: breeder.avgRating,
            reviewCount: breeder.reviewCount,
            sameAs: breeder.website ? [breeder.website] : null,
            inLanguage: HTML_LANG[locale],
          }),
          breadcrumbListJsonLd(localizedBreadcrumbs, HTML_LANG[locale]),
        ]
      : undefined,
  })

  const isSelf = !!user && !!breeder && breeder.userId === user.id
  // Alinhado com o backend (apps/api/src/modules/reviews/reviews.controller.ts):
  // qualquer utilizador autenticado pode avaliar um criador, desde que não seja
  // o próprio. A restrição anterior a `role === 'OWNER'` excluía indevidamente
  // outros criadores/prestadores e era inconsistente com ServiceDetailPage.
  const canWriteReview = !!user && !isSelf

  // O `id` da URL pode ser um slug (canil-malinois-do-tejo) ou um numero;
  // o backend /breeders/:idOrSlug aceita ambos. Para as APIs de reviews
  // e messages que recebem `breederId`, precisamos do ID numerico — tira-mo
  // da resposta de /breeders (breeder.id), nao de Number(id) que devolvia
  // NaN para slugs e causava 400 nos endpoints downstream.
  const breederNumericId = breeder?.id ?? null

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
    queryKey: ['review-eligibility', { breederId: breederNumericId }],
    queryFn: () =>
      api
        .get('/reviews/eligibility', { params: { breederId: breederNumericId } })
        .then((r) => r.data),
    enabled: !!breederNumericId && canWriteReview,
    staleTime: 30_000,
  })

  const reviewsQuery = useQuery<ReviewsResponse>({
    queryKey: ['reviews', { breederId: breederNumericId, sort, page }],
    queryFn: () =>
      api
        .get('/reviews', {
          params: { breederId: breederNumericId, page, limit: PAGE_SIZE, sort },
        })
        .then((r) => r.data),
    enabled: !!breederNumericId,
  })

  // Própria review do autor para este criador, independentemente do status
  // (PENDING/HIDDEN/FLAGGED não aparecem no listing público). O backend
  // permite ver TODOS os status quando authorId === requester.userId.
  // Sem isto, o botão "Escrever avaliação" reapareceria após moderação
  // ocultar a review do autor, levando a 409 REVIEW_EXISTS no POST.
  const myReviewQuery = useQuery<ReviewsResponse>({
    queryKey: queryKeys.reviews.myOnBreeder(breederNumericId, user?.id),
    queryFn: () =>
      api
        .get('/reviews', {
          params: { breederId: breederNumericId, authorId: user!.id, page: 1, limit: 1 },
        })
        .then((r) => r.data),
    enabled: !!breederNumericId && !!user && !isSelf,
    staleTime: 30_000,
  })

  const reviews = reviewsQuery.data?.data ?? []
  const reviewSummary = reviewsQuery.data?.summary
  const reviewMeta = reviewsQuery.data?.meta

  // Preferir resultado da query dedicada (todos os status); cair no listing
  // local apenas como fallback (autor que ainda não disparou myReviewQuery).
  const myReview =
    myReviewQuery.data?.data?.[0] ??
    (user ? reviews.find((r) => r.authorId === user.id) : undefined)

  const createReviewMutation = useMutation({
    mutationFn: (values: ReviewFormValues) =>
      api.post('/reviews', { breederId: breederNumericId, ...values }).then((r) => r.data),
    onSuccess: () => {
      setReviewModalOpen(false)
      setEditingReview(null)
      setActionError(null)
      queryClient.invalidateQueries({ queryKey: ['reviews', { breederId: breederNumericId }] })
      queryClient.invalidateQueries({
        queryKey: queryKeys.reviews.myOnBreeder(breederNumericId, user?.id),
      })
      queryClient.invalidateQueries({ queryKey: ['breeder', id] })
      queryClient.invalidateQueries({ queryKey: ['my-reviews'] })
    },
    onError: (err) => {
      setActionError(extractApiError(err, t('breeder.errorPublishReview')))
    },
  })

  const updateReviewMutation = useMutation({
    mutationFn: ({ reviewId, values }: { reviewId: number; values: ReviewFormValues }) =>
      api.patch(`/reviews/${reviewId}`, values).then((r) => r.data),
    onSuccess: () => {
      setReviewModalOpen(false)
      setEditingReview(null)
      setActionError(null)
      queryClient.invalidateQueries({ queryKey: ['reviews', { breederId: breederNumericId }] })
      queryClient.invalidateQueries({
        queryKey: queryKeys.reviews.myOnBreeder(breederNumericId, user?.id),
      })
      queryClient.invalidateQueries({ queryKey: ['breeder', id] })
      queryClient.invalidateQueries({ queryKey: ['my-reviews'] })
    },
    onError: (err) => {
      setActionError(extractApiError(err, t('breeder.errorUpdateReview')))
    },
  })

  const deleteReviewMutation = useMutation({
    mutationFn: (reviewId: number) => api.delete(`/reviews/${reviewId}`),
    onSuccess: () => {
      setActionError(null)
      queryClient.invalidateQueries({ queryKey: ['reviews', { breederId: breederNumericId }] })
      queryClient.invalidateQueries({
        queryKey: queryKeys.reviews.myOnBreeder(breederNumericId, user?.id),
      })
      queryClient.invalidateQueries({ queryKey: ['breeder', id] })
      queryClient.invalidateQueries({ queryKey: ['my-reviews'] })
    },
    onError: (err) => {
      setActionError(extractApiError(err, t('breeder.errorDeleteReview')))
    },
  })

  const flagMutation = useMutation({
    mutationFn: ({ reviewId, reason }: { reviewId: number; reason: string }) =>
      api.post(`/reviews/${reviewId}/flag`, { reason }).then((r) => r.data),
    onSuccess: () => {
      setFlagTarget(null)
      setActionError(null)
      queryClient.invalidateQueries({ queryKey: ['reviews', { breederId: breederNumericId }] })
    },
    onError: (err) => {
      setActionError(extractApiError(err, t('breeder.errorFlagReview')))
    },
  })

  const createThreadMutation = useMutation({
    mutationFn: (values: { subject: string; body: string }) =>
      api.post('/messages/threads', { breederId: breederNumericId, ...values }).then((r) => r.data),
    onSuccess: (res) => {
      setThreadModalOpen(false)
      setThreadError(null)
      navigate(`/area-pessoal?tab=mensagens&threadId=${res.threadId}`)
    },
    onError: (err) => {
      setThreadError(extractApiError(err, t('breeder.errorSendMessage')))
    },
  })

  function handleSendMessageClick() {
    if (!user) {
      navigate('/entrar?next=' + encodeURIComponent(`/criador/${id}`))
      return
    }
    if (isSelf) return
    setThreadError(null)
    setThreadModalOpen(true)
  }

  function handleWriteReviewClick() {
    if (!user) {
      navigate('/entrar?next=' + encodeURIComponent(`/criador/${id}`))
      return
    }
    setEditingReview(myReview ?? null)
    setActionError(null)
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
      title: t('breeder.deleteReviewTitle'),
      message: t('breeder.deleteReviewMessage'),
      confirmLabel: t('breeder.deleteReviewConfirm'),
      variant: 'danger',
    })
    if (ok) {
      deleteReviewMutation.mutate(reviewId)
    }
  }

  if (isLoading) {
    return <BreederDetailSkeleton />
  }

  if (isError || !breeder) {
    return (
      <div className="page-container text-center">
        <h1 className="text-2xl font-bold text-gray-900">{t('breeder.notFoundTitle')}</h1>
        <p className="mt-2 text-gray-600">{t('breeder.notFoundDesc')}</p>
        <Link to="/pesquisar" className="btn-primary mt-6 inline-block">
          {t('breeder.backToDirectory')}
        </Link>
      </div>
    )
  }

  const totalPages = reviewMeta?.totalPages ?? 1

  return (
    <div className="page-container">
      <Breadcrumbs items={breadcrumbs} className="mb-6" />

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Main content */}
        <div className="space-y-6 lg:col-span-2">
          {/* Header card */}
          <Card>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <Avatar name={breeder.businessName} size="xl" />
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-2xl font-bold text-gray-900">{breeder.businessName}</h1>
                  <VerificationBadge status={breeder.status} verifiedAt={breeder.verifiedAt} />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-gray-500">
                  <span>
                    {breeder.municipality.namePt}, {breeder.district.namePt}
                  </span>
                  <span>
                    {t('breeder.memberSince', {
                      date: formatDateForLocale(breeder.createdAt, locale),
                    })}
                  </span>
                  {breeder.avgRating != null && (
                    <span className="flex items-center gap-1">
                      <StarRating rating={Math.round(breeder.avgRating)} size="sm" />
                      <span className="font-semibold">{breeder.avgRating.toFixed(1)}</span>
                      <span className="text-gray-400">({breeder.reviewCount})</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
          </Card>

          {/* Galeria */}
          {breeder.photos && breeder.photos.length > 0 && (
            <Card>
              {/* Hero: foto de capa grande + miniaturas */}
              <button
                type="button"
                onClick={() => setLightboxIndex(0)}
                className="block w-full overflow-hidden rounded-lg"
                aria-label={t('breeder.openGallery')}
              >
                <div className="aspect-[16/9] w-full bg-gray-100">
                  <ImageFallback
                    src={breeder.photos[0].url}
                    alt={t('breeder.heroAlt', { name: breeder.businessName })}
                    variant="breeder"
                    className="h-full w-full"
                    label={t('breeders.noPhoto')}
                  />
                </div>
              </button>
              {breeder.photos.length > 1 && (
                <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {breeder.photos.slice(1, 7).map((photo, idx) => {
                    // A ultima miniatura mostra um overlay "+N" quando ha
                    // mais fotos do que cabem na grelha. Para AT, o numero
                    // tem de fazer parte do aria-label — caso contrario
                    // anuncia apenas "Abrir foto 7" e perde-se a indicacao
                    // de que ha mais fotos.
                    const isLast = idx === 5
                    const hasMore = isLast && breeder.photos!.length > 7
                    const extraCount = hasMore ? breeder.photos!.length - 7 : 0
                    const label = hasMore
                      ? t(
                          extraCount === 1
                            ? 'breeder.openGalleryMoreOne'
                            : 'breeder.openGalleryMoreMany',
                          { count: extraCount },
                        )
                      : t('breeder.openPhoto', { n: idx + 2 })
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setLightboxIndex(idx + 1)}
                        className="relative aspect-square overflow-hidden rounded-md bg-gray-100"
                        aria-label={label}
                      >
                        <ImageFallback
                          src={photo.url}
                          alt={label}
                          variant="breeder"
                          size="compact"
                          className="h-full w-full"
                        />
                        {hasMore && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-semibold text-white"
                          >
                            +{extraCount}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </Card>
          )}

          {breeder.description && (
            <Card>
              <h2 className="text-lg font-semibold text-gray-900">
                {t('breeder.aboutTitle', { name: breeder.businessName })}
              </h2>
              <div className="mt-3 whitespace-pre-line text-sm leading-relaxed text-gray-600">
                {breeder.description}
              </div>
            </Card>
          )}

          {/* Racas */}
          {((breeder.breeds && breeder.breeds.length > 0) || breeder.otherBreedsNote) && (
            <Card>
              <h2 className="text-lg font-semibold text-gray-900">{t('breeder.breedsTitle')}</h2>
              {breeder.breeds && breeder.breeds.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {breeder.breeds.map((b) => (
                    <span
                      key={b.breed.id}
                      className="inline-flex items-center rounded-full border border-caramel-200 bg-caramel-50 px-3 py-1 text-sm text-caramel-700"
                    >
                      {b.breed.namePt}
                    </span>
                  ))}
                </div>
              )}
              {breeder.otherBreedsNote && (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t('breeder.otherBreeds')}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm text-gray-700">
                    {breeder.otherBreedsNote}
                  </p>
                </div>
              )}
            </Card>
          )}

          {breeder.youtubeVideoId && (
            <Card>
              <h2 className="text-lg font-semibold text-gray-900">{t('breeder.videoTitle')}</h2>
              <div className="mt-3">
                <YouTubeEmbed videoId={breeder.youtubeVideoId} title={breeder.businessName} />
              </div>
            </Card>
          )}

          {/* Reconhecimentos oficiais */}
          {(breeder.cpcMember || breeder.fciAffiliated) && (
            <Card>
              <h2 className="text-lg font-semibold text-gray-900">
                {t('breeder.recognitionsTitle')}
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {breeder.cpcMember && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                      {t('breeder.cpcMember')}
                    </p>
                    <p className="mt-1 text-sm text-blue-900">{t('breeder.cpcName')}</p>
                  </div>
                )}
                {breeder.fciAffiliated && (
                  <div className="rounded-lg border border-purple-200 bg-purple-50 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-purple-700">
                      {t('breeder.fciAffiliated')}
                    </p>
                    <p className="mt-1 text-sm text-purple-900">{t('breeder.fciName')}</p>
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* O que está incluído */}
          {(() => {
            const items = [
              {
                key: 'vetCheckup',
                label: t('breeder.itemVetCheckup'),
                icon: '🩺',
                col: 'health',
              },
              {
                key: 'microchip',
                label: t('breeder.itemMicrochip'),
                icon: '🔬',
                col: 'health',
              },
              {
                key: 'vaccinations',
                label: t('breeder.itemVaccinations'),
                icon: '💉',
                col: 'health',
              },
              {
                key: 'lopRegistry',
                label: t('breeder.itemLopRegistry'),
                icon: '📜',
                col: 'docs',
              },
              { key: 'kennelName', label: t('breeder.itemKennelName'), icon: '🏷️', col: 'docs' },
              {
                key: 'salesInvoice',
                label: t('breeder.itemSalesInvoice'),
                icon: '🧾',
                col: 'docs',
              },
              { key: 'food', label: t('breeder.itemFood'), icon: '🥣', col: 'extras' },
              {
                key: 'initialTraining',
                label: t('breeder.itemInitialTraining'),
                icon: '🐾',
                col: 'extras',
              },
            ] as const
            const active = items.filter((it) => breeder[it.key])
            if (active.length === 0) return null
            const groups: Record<string, { title: string; rows: typeof active }> = {
              health: { title: t('breeder.groupHealth'), rows: [] },
              docs: { title: t('breeder.groupDocs'), rows: [] },
              extras: { title: t('breeder.groupExtras'), rows: [] },
            }
            for (const it of active) groups[it.col].rows.push(it)
            return (
              <Card>
                <h2 className="text-lg font-semibold text-gray-900">
                  {t('breeder.includedTitle')}
                </h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  {Object.entries(groups).map(([key, g]) =>
                    g.rows.length > 0 ? (
                      <div key={key}>
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                          {g.title}
                        </h3>
                        <ul className="space-y-1.5">
                          {g.rows.map((it) => (
                            <li
                              key={it.key}
                              className="flex items-center gap-2 text-sm text-gray-700"
                            >
                              <span aria-hidden="true">{it.icon}</span>
                              <span>{it.label}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null,
                  )}
                </div>
              </Card>
            )
          })()}

          {/* Levar para casa */}
          {(() => {
            const opts = [
              { key: 'pickupInPerson', label: t('breeder.pickupInPerson'), icon: '🏠' },
              { key: 'deliveryByCar', label: t('breeder.deliveryByCar'), icon: '🚗' },
              { key: 'deliveryByPlane', label: t('breeder.deliveryByPlane'), icon: '✈️' },
            ] as const
            const active = opts.filter((o) => breeder[o.key])
            if (active.length === 0 && !breeder.pickupNotes) return null
            return (
              <Card>
                <h2 className="text-lg font-semibold text-gray-900">
                  {t('breeder.takeHomeTitle')}
                </h2>
                {active.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {active.map((o) => (
                      <li key={o.key} className="flex items-center gap-2 text-sm text-gray-700">
                        <span aria-hidden="true">{o.icon}</span>
                        <span>{o.label}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {breeder.pickupNotes && (
                  <p className="mt-3 whitespace-pre-line text-sm text-gray-600">
                    {breeder.pickupNotes}
                  </p>
                )}
              </Card>
            )
          })()}

          {/* Reviews section */}
          <Card>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-gray-900">
                {t('breeder.reviewsTitle')}
                {reviewSummary && (
                  <span className="ml-2 text-sm font-normal text-gray-500">
                    ({reviewSummary.totalReviews})
                  </span>
                )}
              </h2>
              {canWriteReview &&
                (() => {
                  // Editar uma avaliação já existente é sempre permitido — só
                  // a criação inicial é bloqueada por falta de interação.
                  if (myReview) {
                    return (
                      <Button size="sm" onClick={handleWriteReviewClick}>
                        {t('breeder.editReview')}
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
                      {t('breeder.writeReview')}
                    </Button>
                  )
                })()}
            </div>
            {canWriteReview && myReview && myReview.status !== 'PUBLISHED' && (
              <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">
                  {myReview.status === 'HIDDEN'
                    ? t('breeder.reviewHidden')
                    : myReview.status === 'FLAGGED'
                      ? t('breeder.reviewFlagged')
                      : t('breeder.reviewPending')}
                </p>
                {myReview.moderationReason && (
                  <p className="mt-1 text-xs">
                    {t('breeder.moderationReason', { reason: myReview.moderationReason })}
                  </p>
                )}
                <p className="mt-1 text-xs">{t('breeder.reviewEditHint')}</p>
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
                    aria-label={t('breeder.sortReviewsAria')}
                    label=""
                    options={[
                      { value: 'recent', label: t('breeder.sortRecent') },
                      { value: 'oldest', label: t('breeder.sortOldest') },
                      { value: 'highest', label: t('breeder.sortHighest') },
                      { value: 'lowest', label: t('breeder.sortLowest') },
                    ]}
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value as SortOption)
                      setPage(1)
                    }}
                  />
                </div>
              </div>
            )}

            {reviews.length === 0 ? (
              <div className="py-8">
                <EmptyState
                  title={t('breeder.noReviewsTitle')}
                  description={
                    canWriteReview ? t('breeder.noReviewsCanWrite') : t('breeder.noReviewsOther')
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
                      ownLabel={isOwn ? t('breeder.ownReview') : undefined}
                      replyLabel={t('breeder.replyLabel')}
                      actions={
                        isOwn ? (
                          <>
                            <button
                              type="button"
                              onClick={handleWriteReviewClick}
                              className="text-caramel-600 hover:underline"
                            >
                              {t('common.edit')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteReview(review.id)}
                              className="text-red-600 hover:underline"
                              disabled={deleteReviewMutation.isPending}
                            >
                              {t('common.delete')}
                            </button>
                          </>
                        ) : (
                          user && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(null)
                                setFlagTarget(review)
                              }}
                              className="text-gray-500 hover:text-red-600 hover:underline"
                            >
                              {t('common.report')}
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
              page={page}
              totalPages={totalPages}
              onChange={setPage}
              disabled={reviewsQuery.isFetching}
              format="full"
              withBorder
            />
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          <Card>
            <h3 className="text-base font-semibold text-gray-900">{t('breeder.contactTitle')}</h3>
            <div className="mt-4 space-y-3">
              <Button
                variant="primary"
                className="w-full"
                onClick={handleSendMessageClick}
                disabled={isSelf}
                title={isSelf ? t('breeder.selfMessage') : undefined}
              >
                {t('breeder.sendMessage')}
              </Button>

              {breeder.phone && (
                <a
                  href={`tel:${breeder.phone.replace(/\s/g, '')}`}
                  className="btn-secondary flex w-full items-center justify-center gap-2"
                >
                  {breeder.phone}
                </a>
              )}

              {breeder.website && (
                <a
                  href={breeder.website}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="btn-secondary flex w-full items-center justify-center gap-2"
                >
                  {t('breeder.website')}
                </a>
              )}
            </div>
          </Card>

          {/* Slot de publicidade — só renderiza se VITE_ADSENSE_ENABLED */}
          <AdContainer
            slot={AD_SLOTS.breederDetail}
            placement="breeder-detail-sidebar"
            minHeight={250}
          />

          <Card>
            <h3 className="text-base font-semibold text-gray-900">{t('breeder.locationTitle')}</h3>
            {breeder.district.latitude !== null && breeder.district.longitude !== null ? (
              <div className="mt-3">
                <Suspense
                  fallback={
                    <div className="flex h-48 items-center justify-center rounded-lg bg-gray-100">
                      <Spinner size="sm" />
                    </div>
                  }
                >
                  <MiniMap
                    latitude={breeder.district.latitude}
                    longitude={breeder.district.longitude}
                    label={`${breeder.businessName} · ${breeder.municipality.namePt}`}
                  />
                </Suspense>
              </div>
            ) : (
              <div className="mt-3 flex h-48 items-center justify-center rounded-lg bg-gray-100 text-sm text-gray-400">
                {t('breeder.locationUnavailable')}
              </div>
            )}
            <p className="mt-2 text-sm text-gray-500">
              {breeder.municipality.namePt}, {breeder.district.namePt}
            </p>
          </Card>
        </div>
      </div>

      <PhotoLightbox
        isOpen={lightboxIndex !== null}
        onClose={() => setLightboxIndex(null)}
        photos={breeder.photos ?? []}
        startIndex={lightboxIndex ?? 0}
        alt={breeder.businessName}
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
        errorMessage={actionError}
      />

      <FlagReviewModal
        isOpen={!!flagTarget}
        onClose={() => setFlagTarget(null)}
        onSubmit={(reason) =>
          flagTarget && flagMutation.mutate({ reviewId: flagTarget.id, reason })
        }
        isSubmitting={flagMutation.isPending}
        errorMessage={actionError}
      />

      <NewThreadModal
        isOpen={threadModalOpen}
        onClose={() => setThreadModalOpen(false)}
        onSubmit={(values) => createThreadMutation.mutate(values)}
        breederName={breeder.businessName}
        defaultSubject={t('breeder.defaultSubject', { name: breeder.businessName })}
        isSubmitting={createThreadMutation.isPending}
        errorMessage={threadError}
      />
      {confirmDialog}
    </div>
  )
}
