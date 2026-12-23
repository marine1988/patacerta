import { useState, type FormEvent, useEffect } from 'react'
import { Button, Input, Modal } from '../ui'
import { useLocale } from '../../i18n/LocaleContext'

interface NewThreadModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (values: { subject: string; body: string }) => void
  breederName?: string
  isSubmitting?: boolean
  errorMessage?: string | null
  defaultSubject?: string
  /** Override do placeholder do assunto. Default = exemplo de criadores. */
  subjectPlaceholder?: string
  /** Override do placeholder do corpo. Default = "Escreva a sua mensagem...". */
  bodyPlaceholder?: string
  /** Override do titulo do modal (default deriva de `breederName`). */
  title?: string
  /** Mínimo de caracteres do assunto (default 3). */
  minSubject?: number
  /** Mínimo de caracteres do corpo (default 20). */
  minBody?: number
}

export function NewThreadModal({
  isOpen,
  onClose,
  onSubmit,
  breederName,
  isSubmitting,
  errorMessage,
  defaultSubject,
  subjectPlaceholder,
  bodyPlaceholder,
  title,
  minSubject = 3,
  minBody = 20,
}: NewThreadModalProps) {
  const { t } = useLocale()
  const [subject, setSubject] = useState(defaultSubject ?? '')
  const [body, setBody] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) {
      setSubject(defaultSubject ?? '')
      setBody('')
      setLocalError(null)
    }
  }, [isOpen, defaultSubject])

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setLocalError(null)
    const subjectTrimmed = subject.trim()
    const bodyTrimmed = body.trim()
    if (subjectTrimmed.length < minSubject) {
      setLocalError(
        minSubject <= 1
          ? t('message.subjectRequired')
          : t('message.subjectTooShort', { n: minSubject }),
      )
      return
    }
    if (bodyTrimmed.length < minBody) {
      setLocalError(
        minBody <= 1 ? t('message.bodyRequired') : t('message.bodyTooShort', { n: minBody }),
      )
      return
    }
    if (bodyTrimmed.length > 5000) {
      setLocalError(t('message.bodyTooLong'))
      return
    }
    onSubmit({ subject: subjectTrimmed, body: bodyTrimmed })
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        title ??
        (breederName ? t('message.contactTitle', { name: breederName }) : t('message.newTitle'))
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label={t('message.subjectLabel')}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder={subjectPlaceholder ?? t('message.subjectPlaceholder')}
          maxLength={200}
          required
        />

        <div>
          <label className="label">{t('message.bodyLabel')}</label>
          <textarea
            className="input min-h-[140px]"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={bodyPlaceholder ?? t('message.bodyPlaceholder')}
            maxLength={5000}
            required
          />
          <p className="mt-1 text-xs text-gray-400">
            {body.length === 0
              ? t('message.minChars', { n: minBody })
              : body.trim().length < minBody
                ? t('message.charsRemaining', { n: minBody - body.trim().length })
                : t('message.chars', { n: body.length })}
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
            {t('message.send')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
