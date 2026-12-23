import { useState, type FormEvent } from 'react'
import { Button, Input, Modal } from '../ui'
import { StarRating } from '../shared/StarRating'
import { useLocale } from '../../i18n/LocaleContext'

export interface ReviewFormValues {
  rating: number
  title: string
  body: string
}

interface ReviewFormProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (values: ReviewFormValues) => void
  initialValues?: Partial<ReviewFormValues>
  isSubmitting?: boolean
  errorMessage?: string | null
  mode?: 'create' | 'edit'
}

export function ReviewForm({
  isOpen,
  onClose,
  onSubmit,
  initialValues,
  isSubmitting,
  errorMessage,
  mode = 'create',
}: ReviewFormProps) {
  const { t } = useLocale()
  const [rating, setRating] = useState<number>(initialValues?.rating ?? 0)
  const [title, setTitle] = useState<string>(initialValues?.title ?? '')
  const [body, setBody] = useState<string>(initialValues?.body ?? '')
  const [localError, setLocalError] = useState<string | null>(null)

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLocalError(null)
    if (rating < 1 || rating > 5) {
      setLocalError(t('review.ratingRequired'))
      return
    }
    if (title.trim().length < 3) {
      setLocalError(t('review.titleTooShort'))
      return
    }
    const trimmedBody = body.trim()
    if (trimmedBody.length > 0 && trimmedBody.length < 30) {
      setLocalError(t('review.bodyTooShort'))
      return
    }
    if (body.length > 2000) {
      setLocalError(t('review.bodyTooLong'))
      return
    }
    onSubmit({ rating, title: title.trim(), body: trimmedBody })
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={mode === 'edit' ? t('review.formTitleEdit') : t('review.formTitleCreate')}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">{t('review.ratingLabel')}</label>
          <div className="mt-1">
            <StarRating
              rating={rating}
              size="lg"
              interactive
              onChange={setRating}
              label={t('review.ratingAria')}
            />
          </div>
        </div>

        <Input
          label={t('review.titleLabel')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('review.titlePlaceholder')}
          maxLength={200}
          required
        />

        <div>
          <label className="label">{t('review.bodyLabel')}</label>
          <textarea
            className="input min-h-[120px]"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t('review.bodyPlaceholder')}
            maxLength={2000}
          />
          <p
            className={`mt-1 text-xs ${
              body.trim().length === 0
                ? 'text-gray-400'
                : body.trim().length < 30
                  ? 'text-amber-600'
                  : 'text-gray-400'
            }`}
          >
            {body.trim().length === 0
              ? t('review.bodyOptional', { n: body.length })
              : body.trim().length < 30
                ? t('review.bodyMinOrBlank', { n: body.length })
                : t('review.bodyChars', { n: body.length })}
          </p>
        </div>

        {(localError || errorMessage) && (
          <p className="text-sm text-red-600">{localError ?? errorMessage}</p>
        )}

        <div className="flex justify-end gap-3">
          <Button variant="secondary" type="button" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {mode === 'edit' ? t('review.saveChanges') : t('review.publish')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
