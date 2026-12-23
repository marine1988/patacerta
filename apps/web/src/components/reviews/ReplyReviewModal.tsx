import { useState, type FormEvent } from 'react'
import { Button, Modal } from '../ui'
import { useLocale } from '../../i18n/LocaleContext'

interface ReplyReviewModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (reply: string) => void
  initialValue?: string
  isSubmitting?: boolean
  errorMessage?: string | null
}

export function ReplyReviewModal({
  isOpen,
  onClose,
  onSubmit,
  initialValue = '',
  isSubmitting,
  errorMessage,
}: ReplyReviewModalProps) {
  const { t } = useLocale()
  const [reply, setReply] = useState(initialValue)
  const [localError, setLocalError] = useState<string | null>(null)

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLocalError(null)
    const trimmed = reply.trim()
    if (trimmed.length < 20) {
      setLocalError(t('review.replyTooShort'))
      return
    }
    if (trimmed.length > 2000) {
      setLocalError(t('review.replyTooLong'))
      return
    }
    onSubmit(trimmed)
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialValue ? t('review.replyTitleEdit') : t('review.replyTitleCreate')}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">{t('review.replyLabel')}</label>
          <textarea
            className="input min-h-[120px]"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder={t('review.replyPlaceholder')}
            maxLength={2000}
            required
          />
          <p
            className={`mt-1 text-xs ${
              reply.trim().length === 0
                ? 'text-gray-400'
                : reply.trim().length < 20
                  ? 'text-amber-600'
                  : 'text-gray-400'
            }`}
          >
            {reply.trim().length < 20
              ? t('review.replyMin', { n: reply.length })
              : t('review.replyChars', { n: reply.length })}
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
            {initialValue ? t('common.save') : t('review.publishReply')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
