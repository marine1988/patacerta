import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useLocalizedNavigate, useLocale } from '../../i18n/LocaleContext'
import { api } from '../../lib/api'
import { queryKeys } from '../../lib/queryKeys'
import { useAuth } from '../../hooks/useAuth'
import { usePageMeta } from '../../hooks/usePageMeta'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Spinner } from '../../components/ui/Spinner'
import { extractApiError } from '../../lib/errors'
import { formatDateShortForLocale } from '../../lib/dates'

type FeedbackCategory = 'BUG' | 'SUGESTAO' | 'MELHORIA' | 'OUTRO'

interface FeedbackItem {
  id: number
  userId: number
  category: FeedbackCategory
  title: string
  body: string
  votes: number
  createdAt: string
  updatedAt: string
  user: {
    id: number
    firstName: string
    lastName: string
    avatarUrl: string | null
  }
}

interface FeedbackMineResponse {
  data: FeedbackItem[]
  limit: number
  remaining: number
}

const CATEGORY_LABEL_KEYS: Record<FeedbackCategory, string> = {
  BUG: 'fb.cat.BUG',
  SUGESTAO: 'fb.cat.SUGESTAO',
  MELHORIA: 'fb.cat.MELHORIA',
  OUTRO: 'fb.cat.OUTRO',
}

const CATEGORY_VARIANTS: Record<FeedbackCategory, 'red' | 'blue' | 'green' | 'gray'> = {
  BUG: 'red',
  SUGESTAO: 'blue',
  MELHORIA: 'green',
  OUTRO: 'gray',
}

const FEEDBACK_LIMIT = 5

export function FeedbackPage() {
  const { locale, t } = useLocale()

  usePageMeta({
    title: t('fb.metaTitle'),
    description: t('fb.metaDescription'),
    canonicalPath: '/feedback',
    // SEO-18g: página de formulário sem valor de busca — fora do índice
    // (e já fora da sitemap). Decisão de produto registada em docs/SEO.md.
    noIndex: true,
  })

  const { isAuthenticated } = useAuth()
  const queryClient = useQueryClient()
  const navigate = useLocalizedNavigate()

  const [formCategory, setFormCategory] = useState<FeedbackCategory>('SUGESTAO')
  const [formTitle, setFormTitle] = useState('')
  const [formBody, setFormBody] = useState('')
  const [formError, setFormError] = useState('')

  const {
    data: mineData,
    isLoading: mineLoading,
    isError: mineError,
    refetch: refetchMine,
  } = useQuery<FeedbackMineResponse>({
    queryKey: queryKeys.feedback.mine(),
    queryFn: async () => {
      const res = await api.get<FeedbackMineResponse>('/feedback/mine')
      return res.data
    },
    enabled: isAuthenticated,
  })

  const items = mineData?.data ?? []
  const limit = mineData?.limit ?? FEEDBACK_LIMIT
  const remaining = mineData?.remaining ?? FEEDBACK_LIMIT
  const canSubmit = remaining > 0

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<FeedbackItem>('/feedback', {
        category: formCategory,
        title: formTitle.trim(),
        body: formBody.trim(),
      })
      return res.data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.feedback.mine() })
      queryClient.invalidateQueries({ queryKey: queryKeys.feedback.all() })
      setFormTitle('')
      setFormBody('')
      setFormError('')
    },
    onError: (err: unknown) => {
      setFormError(extractApiError(err, t('fb.errorSubmit')))
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    if (formTitle.trim().length < 5) {
      setFormError(t('fb.errorTitleShort'))
      return
    }
    if (formBody.trim().length < 20) {
      setFormError(t('fb.errorBodyShort'))
      return
    }
    createMutation.mutate()
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="mb-8 text-center">
        <h1 className="font-serif text-3xl font-bold text-ink sm:text-4xl">{t('fb.heading')}</h1>
        <p className="mt-2 text-muted">{t('fb.intro')}</p>
      </div>

      {/* Not authenticated */}
      {!isAuthenticated && (
        <Card className="mx-auto max-w-md">
          <div className="p-6 text-center">
            <p className="mb-4 text-muted">{t('fb.loginPrompt')}</p>
            <Button onClick={() => navigate('/entrar')}>{t('fb.loginCta')}</Button>
          </div>
        </Card>
      )}

      {/* Authenticated, loading */}
      {isAuthenticated && mineLoading && (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      )}

      {/* Authenticated, error */}
      {isAuthenticated && !mineLoading && mineError && (
        <Card>
          <div className="p-6 text-center">
            <p className="mb-4 text-sm text-red-700">{t('fb.loadError')}</p>
            <Button onClick={() => refetchMine()}>{t('fb.retry')}</Button>
          </div>
        </Card>
      )}

      {/* Authenticated, loaded */}
      {isAuthenticated && !mineLoading && !mineError && (
        <>
          {/* Form or limit reached */}
          {canSubmit ? (
            <Card className="mb-6">
              <form onSubmit={handleSubmit} className="space-y-4 p-4 md:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-ink">{t('fb.cardTitle')}</h2>
                  <span className="text-xs text-muted">
                    {t('fb.counter', { count: items.length, limit })}
                  </span>
                </div>

                {formError && (
                  <div className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {formError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="feedback-category"
                    className="mb-1 block text-sm font-medium text-ink"
                  >
                    {t('fb.category')}
                  </label>
                  <select
                    id="feedback-category"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as FeedbackCategory)}
                    className="w-full rounded border border-line bg-bg px-3 py-2 text-ink"
                  >
                    {Object.entries(CATEGORY_LABEL_KEYS).map(([value, labelKey]) => (
                      <option key={value} value={value}>
                        {t(labelKey)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="feedback-title"
                    className="mb-1 block text-sm font-medium text-ink"
                  >
                    {t('fb.title')}
                  </label>
                  <input
                    id="feedback-title"
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    maxLength={200}
                    placeholder={t('fb.titlePlaceholder')}
                    className="w-full rounded border border-line bg-bg px-3 py-2 text-ink placeholder:text-muted"
                  />
                  <p className="mt-1 text-xs text-muted">{formTitle.length}/200</p>
                </div>

                <div>
                  <label
                    htmlFor="feedback-body"
                    className="mb-1 block text-sm font-medium text-ink"
                  >
                    {t('fb.description')}
                  </label>
                  <textarea
                    id="feedback-body"
                    value={formBody}
                    onChange={(e) => setFormBody(e.target.value)}
                    rows={5}
                    maxLength={5000}
                    placeholder={t('fb.descriptionPlaceholder')}
                    className="w-full rounded border border-line bg-bg px-3 py-2 text-ink placeholder:text-muted"
                  />
                  <p className="mt-1 text-xs text-muted">{formBody.length}/5000</p>
                </div>

                <div className="flex gap-3">
                  <Button type="submit" loading={createMutation.isPending}>
                    {t('fb.submit')}
                  </Button>
                </div>
              </form>
            </Card>
          ) : (
            <Card className="mb-6">
              <div className="p-4 text-sm text-muted">{t('fb.limitReached')}</div>
            </Card>
          )}

          {/* List of my feedbacks */}
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{t('fb.listTitle')}</h2>
            {items.length === 0 ? (
              <Card>
                <div className="p-6 text-center text-sm text-muted">{t('fb.empty')}</div>
              </Card>
            ) : (
              items.map((item) => (
                <Card key={item.id}>
                  <div className="p-4 md:p-6">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <Badge variant={CATEGORY_VARIANTS[item.category]}>
                        {t(CATEGORY_LABEL_KEYS[item.category])}
                      </Badge>
                      <span className="text-xs text-muted">
                        {formatDateShortForLocale(item.createdAt, locale)}
                      </span>
                    </div>
                    <h3 className="mb-2 font-semibold text-ink">{item.title}</h3>
                    <p className="whitespace-pre-wrap text-sm text-muted">{item.body}</p>
                  </div>
                </Card>
              ))
            )}
          </div>
        </>
      )}
    </div>
  )
}
