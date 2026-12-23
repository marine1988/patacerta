import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { extractApiError } from '../../lib/errors'
import { useLocale } from '../../i18n/LocaleContext'
import {
  Button,
  EmptyState,
  SkeletonAvatarLine,
  SkeletonText,
  useConfirm,
} from '../../components/ui'
import { Pagination } from '../../components/ui/Pagination'
import { ReviewCard } from '../../components/reviews/ReviewCard'
import type { PaginatedMeta } from '../../lib/pagination'
import type { DashboardReviewItem, DashboardServiceReviewItem } from '../../lib/reviews'

type BreederReview = DashboardReviewItem & {
  breeder: { id: number; businessName: string }
}

type ServiceReview = DashboardServiceReviewItem & {
  service: { id: number; slug: string; title: string; providerId: number }
}

// União anotada com kind, para o render saber a que tipo chamar.
type UnifiedReview = (BreederReview & { kind: 'breeder' }) | (ServiceReview & { kind: 'service' })

/**
 * Tab "As minhas avaliações" no painel — todas as avaliações que o utilizador
 * escreveu, sobre criadores E sobre serviços, intercaladas por data
 * descendente. Permite eliminar (chama o endpoint correto consoante o tipo).
 */
export function MyReviewsTab() {
  const { t } = useLocale()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [confirm, confirmDialog] = useConfirm()
  const limit = 20

  // Dois pedidos paralelos. Ambos usam a mesma `page` para simplificar; com
  // volumes baixos isto não é problema. Se um dia for crítico, substituímos
  // por endpoint unificado paginado no backend.
  const breederQuery = useQuery<{ data: BreederReview[]; meta: PaginatedMeta }>({
    queryKey: ['my-reviews', 'breeder', page],
    queryFn: () => api.get(`/reviews/mine?page=${page}&limit=${limit}`).then((r) => r.data),
  })
  const serviceQuery = useQuery<{ data: ServiceReview[]; meta: PaginatedMeta }>({
    queryKey: ['my-reviews', 'service', page],
    queryFn: () => api.get(`/service-reviews/mine?page=${page}&limit=${limit}`).then((r) => r.data),
  })

  const deleteBreederReview = useMutation({
    mutationFn: (reviewId: number) => api.delete(`/reviews/${reviewId}`),
    onSuccess: () => {
      setDeleteError(null)
      queryClient.invalidateQueries({ queryKey: ['my-reviews'] })
    },
    onError: (err) => {
      setDeleteError(extractApiError(err, t('dash.myReviews.deleteError')))
    },
  })
  const deleteServiceReview = useMutation({
    mutationFn: (reviewId: number) => api.delete(`/service-reviews/${reviewId}`),
    onSuccess: () => {
      setDeleteError(null)
      queryClient.invalidateQueries({ queryKey: ['my-reviews'] })
    },
    onError: (err) => {
      setDeleteError(extractApiError(err, t('dash.myReviews.deleteError')))
    },
  })

  if (breederQuery.isLoading || serviceQuery.isLoading) {
    return (
      <div className="space-y-4 py-4" aria-busy="true" aria-label={t('dash.reviews.loadingAria')}>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-line/60 bg-surface p-4">
            <SkeletonAvatarLine size={40} lines={2} />
            <SkeletonText lines={2} className="mt-3" />
          </div>
        ))}
      </div>
    )
  }

  if (breederQuery.isError && serviceQuery.isError) {
    return (
      <EmptyState
        title={t('dash.reviews.loadErrorTitle')}
        description={t('dash.reviews.loadErrorDesc')}
      />
    )
  }

  const breederReviews: UnifiedReview[] = (breederQuery.data?.data ?? []).map((r) => ({
    ...r,
    kind: 'breeder' as const,
  }))
  const serviceReviews: UnifiedReview[] = (serviceQuery.data?.data ?? []).map((r) => ({
    ...r,
    kind: 'service' as const,
  }))
  const reviews = [...breederReviews, ...serviceReviews].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  // Total combinado para paginação aproximada — mostramos a maior contagem
  // de páginas das duas para não cortar resultados de uma fonte.
  const totalPages = Math.max(
    breederQuery.data?.meta.totalPages ?? 1,
    serviceQuery.data?.meta.totalPages ?? 1,
  )

  if (reviews.length === 0) {
    return (
      <EmptyState
        title={t('dash.myReviews.emptyTitle')}
        description={t('dash.myReviews.emptyDesc')}
      />
    )
  }

  return (
    <div className="space-y-3">
      {deleteError && (
        <div
          className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          role="alert"
        >
          {deleteError}
        </div>
      )}
      {reviews.map((r) => {
        const isService = r.kind === 'service'
        const targetName = isService ? r.service.title : r.breeder.businessName
        const contextLabel = isService
          ? t('dash.reviews.contextService', { name: targetName })
          : t('dash.reviews.contextBreeder', { name: targetName })
        const contextTo = isService ? `/servicos/${r.service.slug ?? r.service.id}` : undefined
        return (
          <ReviewCard
            key={`${r.kind}-${r.id}`}
            review={r}
            context={{ label: contextLabel, to: contextTo }}
            showAuthor={false}
            showStatusBadge
            showModerationReason
            replyLabel={
              isService ? t('dash.reviews.replyProvider') : t('dash.reviews.replyBreeder')
            }
            actions={
              <Button
                variant="danger"
                size="sm"
                loading={isService ? deleteServiceReview.isPending : deleteBreederReview.isPending}
                onClick={async () => {
                  const ok = await confirm({
                    title: t('dash.myReviews.deleteTitle'),
                    message: t('dash.myReviews.deleteMsg'),
                    confirmLabel: t('common.delete'),
                    variant: 'danger',
                  })
                  if (!ok) return
                  setDeleteError(null)
                  if (isService) deleteServiceReview.mutate(r.id)
                  else deleteBreederReview.mutate(r.id)
                }}
              >
                {t('common.delete')}
              </Button>
            }
          />
        )
      })}

      {totalPages > 1 && <Pagination page={page} totalPages={totalPages} onChange={setPage} />}
      {confirmDialog}
    </div>
  )
}
