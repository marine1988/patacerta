import { useState, type FormEvent } from 'react'
import { Button, Modal, Select } from '../ui'
import { useLocale } from '../../i18n/LocaleContext'

interface FlagReviewModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (reason: string) => void
  isSubmitting?: boolean
  errorMessage?: string | null
}

export function FlagReviewModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  errorMessage,
}: FlagReviewModalProps) {
  const { t } = useLocale()
  const [category, setCategory] = useState('')
  const [details, setDetails] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  const flagReasons = [
    { value: '', label: t('review.flagReasonPlaceholder') },
    { value: 'SPAM', label: t('review.flagReasonSpam') },
    { value: 'OFFENSIVE', label: t('review.flagReasonOffensive') },
    { value: 'FAKE', label: t('review.flagReasonFake') },
    { value: 'PRIVACY', label: t('review.flagReasonPrivacy') },
    { value: 'OFF_TOPIC', label: t('review.flagReasonOffTopic') },
    { value: 'OTHER', label: t('review.flagReasonOther') },
  ]

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLocalError(null)
    if (!category) {
      setLocalError(t('review.flagReasonRequired'))
      return
    }
    const trimmedDetails = details.trim()
    if (trimmedDetails.length < 20) {
      setLocalError(t('review.flagDetailsTooShort'))
      return
    }
    const combined = `[${category}] ${trimmedDetails}`
    onSubmit(combined)
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('review.flagTitle')} size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-gray-600">{t('review.flagIntro')}</p>

        <Select
          label={t('review.flagReasonLabel')}
          options={flagReasons}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        />

        <div>
          <label className="label">{t('review.flagDetailsLabel')}</label>
          <textarea
            className="input min-h-[100px]"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder={t('review.flagDetailsPlaceholder')}
            maxLength={400}
          />
          <p className="mt-1 text-xs text-gray-400">
            {t('review.flagDetailsChars', { n: details.length })}
          </p>
        </div>

        {(localError || errorMessage) && (
          <p className="text-sm text-red-600">{localError ?? errorMessage}</p>
        )}

        <div className="flex justify-end gap-3">
          <Button variant="secondary" type="button" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" type="submit" loading={isSubmitting}>
            {t('common.report')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
