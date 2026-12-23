import { useState } from 'react'
import { Link } from '../../i18n/LocalizedLink'
import { useLocalizedNavigate, useLocale } from '../../i18n/LocaleContext'
import { useAuth } from '../../hooks/useAuth'
import { registerSchema } from '@patacerta/shared'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { PasswordInput } from '../../components/ui/PasswordInput'
import { Card } from '../../components/ui/Card'
import { usePageMeta } from '../../hooks/usePageMeta'
import { validatePasswordLocalized } from '../../lib/validation'
import { extractApiError } from '../../lib/errors'

/**
 * Registo simplificado: nao se escolhe tipo de conta. Todos comecam como
 * OWNER. Ao criar perfil de criador ou um servico, o role e auto-promovido
 * no servidor (BREEDER ou SERVICE_PROVIDER).
 */
export function RegisterPage() {
  const { locale, t } = useLocale()

  usePageMeta({
    title: t('auth.register.metaTitle'),
    description: t('auth.register.metaDescription'),
    canonicalPath: '/registar',
    noIndex: true,
  })

  const [form, setForm] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    lastName: '',
    phone: '',
  })
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [successEmail, setSuccessEmail] = useState<string | null>(null)
  const [successVerificationSent, setSuccessVerificationSent] = useState(true)
  const { register } = useAuth()
  const navigate = useLocalizedNavigate()

  function update(field: string, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[field]
        return next
      })
    }
    // Mudar a password apos confirmar invalida o match — re-avaliar
    // o erro em vez de o deixar 'stale' (e.g. confirmar correcto,
    // depois trocar a password e o aviso so' reaparece no submit).
    if (field === 'password') {
      setFieldErrors((prev) => {
        const next = { ...prev }
        if (form.confirmPassword && form.confirmPassword !== value) {
          next.confirmPassword = t('auth.error.passwordMismatch')
        } else {
          delete next.confirmPassword
        }
        return next
      })
    }
  }

  function handlePasswordBlur() {
    const err = validatePasswordLocalized(form.password, t)
    setFieldErrors((prev) => {
      const next = { ...prev }
      if (err) next.password = err
      else delete next.password
      return next
    })
  }

  function handleConfirmPasswordBlur() {
    setFieldErrors((prev) => {
      const next = { ...prev }
      if (form.confirmPassword && form.confirmPassword !== form.password) {
        next.confirmPassword = t('auth.error.passwordMismatch')
      } else {
        delete next.confirmPassword
      }
      return next
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    const pwErr = validatePasswordLocalized(form.password, t)
    if (pwErr) {
      setFieldErrors((prev) => ({ ...prev, password: pwErr }))
      return
    }

    if (form.password !== form.confirmPassword) {
      setFieldErrors((prev) => ({
        ...prev,
        confirmPassword: t('auth.error.passwordMismatch'),
      }))
      return
    }

    const { confirmPassword: _cp, ...rest } = form
    const input = {
      ...rest,
      phone: form.phone || undefined,
      acceptedTerms,
      locale,
    }
    const parsed = registerSchema.safeParse(input)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const field = issue?.path[0]
      setError(
        field === 'email'
          ? t('auth.error.emailInvalid')
          : field === 'acceptedTerms'
            ? t('auth.error.termsRequired')
            : issue?.message || t('auth.register.error'),
      )
      return
    }

    setLoading(true)
    try {
      const result = await register(parsed.data)
      setSuccessEmail(result.email)
      setSuccessVerificationSent(result.verificationSent)
    } catch (err: unknown) {
      setError(extractApiError(err, t('auth.register.error')))
    } finally {
      setLoading(false)
    }
  }

  if (successEmail) {
    return (
      <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <Card>
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
                <svg
                  className="h-6 w-6 text-green-600"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </div>
              <h1 className="text-xl font-bold text-gray-900">{t('auth.register.success')}</h1>
              {successVerificationSent ? (
                <>
                  <p className="mt-3 text-sm text-gray-600">
                    {t('auth.register.successEmailLead')} <strong>{successEmail}</strong>
                    {t('auth.register.successEmailTail')}
                  </p>
                  <p className="mt-2 text-xs text-gray-500">{t('auth.register.spamNote')}</p>
                </>
              ) : (
                <p className="mt-3 text-sm text-gray-600">
                  {t('auth.register.activeLead')} <strong>{successEmail}</strong>{' '}
                  {t('auth.register.activeTail')}
                </p>
              )}
              <div className="mt-6">
                <Button onClick={() => navigate('/entrar')} className="w-full">
                  {t('auth.register.goLogin')}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900">{t('auth.register.heading')}</h1>
          <p className="mt-2 text-sm text-gray-600">
            {t('auth.register.hasAccount')}{' '}
            <Link to="/entrar" className="font-medium text-caramel-600 hover:text-caramel-500">
              {t('auth.register.login')}
            </Link>
          </p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {error && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <Input
                label={t('auth.register.firstName')}
                value={form.firstName}
                onChange={(e) => update('firstName', e.target.value)}
                required
                autoComplete="given-name"
              />
              <Input
                label={t('auth.register.lastName')}
                value={form.lastName}
                onChange={(e) => update('lastName', e.target.value)}
                required
                autoComplete="family-name"
              />
            </div>

            <Input
              label={t('auth.email')}
              type="email"
              value={form.email}
              onChange={(e) => update('email', e.target.value.trimStart())}
              onBlur={(e) => update('email', e.target.value.trim())}
              placeholder={t('auth.emailPlaceholder')}
              required
              autoComplete="email"
            />

            <PasswordInput
              label={t('auth.password')}
              value={form.password}
              onChange={(e) => update('password', e.target.value)}
              onBlur={handlePasswordBlur}
              required
              autoComplete="new-password"
              hint={t('auth.passwordHint')}
              error={fieldErrors.password}
            />

            <PasswordInput
              label={t('auth.confirmPassword')}
              value={form.confirmPassword}
              onChange={(e) => update('confirmPassword', e.target.value)}
              onBlur={handleConfirmPasswordBlur}
              required
              autoComplete="new-password"
              error={fieldErrors.confirmPassword}
            />

            <Input
              label={t('auth.register.phone')}
              type="tel"
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              placeholder="+351 912 345 678"
              autoComplete="tel"
            />

            <p className="rounded-lg border border-line bg-surface-alt p-3 text-xs text-muted">
              {t('auth.register.info')}
            </p>

            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-caramel-600 focus:ring-caramel-500"
                required
              />
              <span>
                {t('auth.register.termsLead')}{' '}
                <Link
                  to="/termos"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link-inline font-medium"
                >
                  {t('auth.register.termsLink')}
                </Link>{' '}
                {t('auth.register.termsAnd')}{' '}
                <Link
                  to="/politica-privacidade"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link-inline font-medium"
                >
                  {t('auth.register.privacyLink')}
                </Link>
                .
              </span>
            </label>

            <Button type="submit" loading={loading} disabled={!acceptedTerms} className="w-full">
              {t('auth.register.submit')}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  )
}
