import { useState, useEffect, type FormEvent } from 'react'
import { Button, Modal } from '../ui'
import { useLocale } from '../../i18n/LocaleContext'

interface ReportMessageModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (reason: string) => void
  isSubmitting?: boolean
  errorMessage?: string | null
  /** Override do titulo do modal (default = "Denunciar mensagem"). */
  title?: string
  /** Override do paragrafo introdutorio. */
  description?: string
  /** Override do placeholder do textarea. */
  placeholder?: string
}

export function ReportMessageModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
  errorMessage,
  title,
  description,
  placeholder,
}: ReportMessageModalProps) {
  const { t } = useLocale()
  const [reason, setReason] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) {
      setReason('')
      setLocalError(null)
    }
  }, [isOpen])

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLocalError(null)
    const trimmed = reason.trim()
    if (trimmed.length < 20) {
      setLocalError(t('message.reportTooShort'))
      return
    }
    if (trimmed.length > 500) {
      setLocalError(t('message.reportTooLong'))
      return
    }
    onSubmit(trimmed)
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title ?? t('message.reportTitle')} size="md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-sm text-gray-600">{description ?? t('message.reportIntro')}</p>
        <div>
          <label className="label">{t('message.reportReasonLabel')}</label>
          <textarea
            className="input min-h-[120px]"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={placeholder ?? t('message.reportPlaceholder')}
            maxLength={500}
            required
          />
          <p className="mt-1 text-xs text-gray-400">
            {t('message.reportChars', { n: reason.length })}
          </p>
        </div>

        {(localError || errorMessage) && (
          <p className="text-sm text-red-600">{localError ?? errorMessage}</p>
        )}

        <div className="flex justify-end gap-3">
          <Button variant="secondary" type="button" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger" loading={isSubmitting}>
            {t('message.reportSubmit')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
