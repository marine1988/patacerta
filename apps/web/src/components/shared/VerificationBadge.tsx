import { Badge } from '../ui/Badge'
import { formatDateShortForLocale } from '../../lib/dates'
import { useLocale } from '../../i18n/LocaleContext'
import type { TranslationKey } from '../../i18n/dictionary'

interface VerificationBadgeProps {
  status: string
  size?: 'sm' | 'md'
  dgavNumber?: string | null
  verifiedAt?: string | null
}

const STATUS_VARIANTS: Record<string, 'green' | 'yellow' | 'red' | 'gray'> = {
  VERIFIED: 'green',
  PENDING_VERIFICATION: 'yellow',
  DRAFT: 'gray',
  SUSPENDED: 'red',
  APPROVED: 'green',
  PENDING: 'yellow',
  REJECTED: 'red',
}

const STATUS_LABEL_KEYS: Record<string, TranslationKey> = {
  VERIFIED: 'verification.VERIFIED',
  PENDING_VERIFICATION: 'verification.PENDING_VERIFICATION',
  DRAFT: 'verification.DRAFT',
  SUSPENDED: 'verification.SUSPENDED',
  APPROVED: 'verification.APPROVED',
  PENDING: 'verification.PENDING',
  REJECTED: 'verification.REJECTED',
}

export function VerificationBadge({ status, dgavNumber, verifiedAt }: VerificationBadgeProps) {
  const { t, locale } = useLocale()
  const variant = STATUS_VARIANTS[status] ?? 'gray'
  const statusKey = STATUS_LABEL_KEYS[status]
  const config = {
    variant,
    label: statusKey ? t(statusKey) : status,
  }

  const tooltip =
    status === 'VERIFIED' && dgavNumber
      ? verifiedAt
        ? t('verification.tooltipVerified', {
            number: dgavNumber,
            date: formatDateShortForLocale(verifiedAt, locale),
          })
        : `DGAV: ${dgavNumber}`
      : undefined

  return (
    <span title={tooltip} className="inline-flex">
      <Badge variant={config.variant}>
        {config.variant === 'green' && (
          <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z"
              clipRule="evenodd"
            />
          </svg>
        )}
        {config.label}
      </Badge>
    </span>
  )
}
