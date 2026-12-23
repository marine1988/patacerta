import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { api } from '../../lib/api'
import { forgotPasswordSchema, resetPasswordSchema } from '@patacerta/shared'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { PasswordInput } from '../../components/ui/PasswordInput'
import { Card } from '../../components/ui/Card'
import { usePageMeta } from '../../hooks/usePageMeta'
import { validatePasswordLocalized } from '../../lib/validation'
import { extractApiError } from '../../lib/errors'

export function ResetPasswordPage() {
  const { t } = useLocale()
  usePageMeta({
    title: t('auth.reset.metaTitle'),
    description: t('auth.reset.metaDescription'),
    canonicalPath: '/recuperar-palavra-passe',
    noIndex: true,
  })

  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')

  // If there's a token in the URL, show the "set new password" form
  // Otherwise show the "request reset" form
  return token ? <SetNewPasswordForm token={token} /> : <RequestResetForm />
}

function RequestResetForm() {
  const { t } = useLocale()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    const result = forgotPasswordSchema.safeParse({ email })
    if (!result.success) {
      setError(t('auth.error.emailInvalid'))
      return
    }

    setLoading(true)
    try {
      await api.post('/auth/forgot-password', result.data)
      setSuccess(true)
    } catch (err: unknown) {
      setError(extractApiError(err, t('auth.reset.errorRequest')))
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4">
        <div className="w-full max-w-md">
          <Card>
            <div className="text-center py-4">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
                <svg
                  className="h-6 w-6 text-green-600"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2}
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
              </div>
              <h1 className="text-2xl font-bold text-gray-900 mb-2">{t('auth.reset.sentTitle')}</h1>
              <p className="text-sm text-gray-600 mb-4">{t('auth.reset.sentBody')}</p>
              <Link
                to="/entrar"
                className="text-sm font-medium text-caramel-600 hover:text-caramel-500"
              >
                {t('auth.backToLogin')}
              </Link>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900">{t('auth.reset.heading')}</h1>
          <p className="mt-2 text-sm text-gray-600">{t('auth.reset.intro')}</p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <Input
              label={t('auth.email')}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value.trimStart())}
              onBlur={(e) => setEmail(e.target.value.trim())}
              placeholder={t('auth.emailPlaceholder')}
              required
              autoComplete="email"
            />

            <Button type="submit" loading={loading} className="w-full">
              {t('auth.reset.submit')}
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-sm text-gray-600">
          <Link to="/entrar" className="font-medium text-caramel-600 hover:text-caramel-500">
            {t('auth.backToLogin')}
          </Link>
        </p>
      </div>
    </div>
  )
}

function SetNewPasswordForm({ token }: { token: string }) {
  const { t, localizePath } = useLocale()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError(t('auth.error.passwordMismatch'))
      return
    }

    // Politica de password unificada com o registo (lib/validation.ts).
    // Sem isto, o reset aceitava passwords mais fracas do que o registo.
    const pwErr = validatePasswordLocalized(password, t)
    if (pwErr) {
      setError(pwErr)
      return
    }

    const result = resetPasswordSchema.safeParse({ token, password })
    if (!result.success) {
      setError(t('auth.reset.errorSubmit'))
      return
    }

    setLoading(true)
    try {
      await api.post('/auth/reset-password', result.data)
      // Limpa o token do URL para evitar:
      //  - permanecer no historico do browser e em referrer
      //  - re-submissao do formulario num refresh (mesmo que o backend
      //    rejeite tokens consumidos, melhor nao expor)
      window.history.replaceState({}, '', localizePath('/recuperar-palavra-passe'))
      setSuccess(true)
    } catch (err: unknown) {
      setError(extractApiError(err, t('auth.reset.errorSubmit')))
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4">
        <div className="w-full max-w-md">
          <Card>
            <div className="text-center py-4">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
                <svg
                  className="h-6 w-6 text-green-600"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2}
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
              </div>
              <h1 className="text-2xl font-bold text-gray-900 mb-2">
                {t('auth.reset.updatedTitle')}
              </h1>
              <p className="text-sm text-gray-600 mb-4">{t('auth.reset.updatedBody')}</p>
              <Link
                to="/entrar"
                className="inline-flex items-center rounded-lg bg-caramel-600 px-4 py-2 text-sm font-medium text-white hover:bg-caramel-700"
              >
                {t('auth.goToLogin')}
              </Link>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900">{t('auth.reset.newHeading')}</h1>
          <p className="mt-2 text-sm text-gray-600">{t('auth.reset.newIntro')}</p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div
                role="alert"
                aria-live="assertive"
                className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <PasswordInput
              label={t('auth.reset.newLabel')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
            />

            <PasswordInput
              label={t('auth.confirmPassword')}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
            />

            <p className="text-xs text-gray-500">{t('auth.passwordHint')}</p>

            <Button type="submit" loading={loading} className="w-full">
              {t('auth.reset.submitNew')}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  )
}
