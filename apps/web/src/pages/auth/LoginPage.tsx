import { useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useLocalizedNavigate, useLocale } from '../../i18n/LocaleContext'
import { useAuth } from '../../hooks/useAuth'
import { loginSchema } from '@patacerta/shared'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { PasswordInput } from '../../components/ui/PasswordInput'
import { Card } from '../../components/ui/Card'
import { usePageMeta } from '../../hooks/usePageMeta'
import { extractApiErrorInfo } from '../../lib/errors'
import { safeRedirect } from '../../lib/redirect'

export function LoginPage() {
  const { t } = useLocale()

  usePageMeta({
    title: t('auth.login.metaTitle'),
    description: t('auth.login.metaDescription'),
    canonicalPath: '/entrar',
    noIndex: true,
  })

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [needsVerification, setNeedsVerification] = useState(false)
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useLocalizedNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  // Suporta dois mecanismos de redirect:
  //   1) ?next=/caminho   — usado pelo interceptor de auth (api.ts) e por
  //      links que enviam o utilizador a' pagina de login.
  //   2) location.state.from — usado por ProtectedRoute quando intercepta
  //      uma navegacao directa via React Router.
  // Ambos sao validados via safeRedirect() para evitar open-redirect.
  const nextParam = searchParams.get('next')
  const fromState = (location.state as { from?: { pathname?: string } })?.from?.pathname
  const redirectTo = safeRedirect(nextParam ?? fromState ?? null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setNeedsVerification(false)

    const result = loginSchema.safeParse({ email, password })
    if (!result.success) {
      const issue = result.error.issues[0]
      setError(
        issue?.path[0] === 'password'
          ? t('auth.error.passwordRequired')
          : t('auth.error.emailInvalid'),
      )
      return
    }

    setLoading(true)
    try {
      await login(result.data)
      // Pos-login vai sempre para `redirectTo` (validado via safeRedirect)
      // ou `/`. O painel adapta-se ao que o utilizador tem (perfil de
      // criador, servicos) sem depender do role.
      navigate(redirectTo, { replace: true })
    } catch (err: unknown) {
      const info = extractApiErrorInfo(err, t('auth.login.error'))
      setError(info.message)
      if (info.code === 'EMAIL_NOT_VERIFIED') setNeedsVerification(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold text-gray-900">{t('auth.login.heading')}</h1>
          <p className="mt-2 text-sm text-gray-600">
            {t('auth.login.noAccount')}{' '}
            <Link to="/registar" className="font-medium text-caramel-600 hover:text-caramel-500">
              {t('auth.login.createAccount')}
            </Link>
          </p>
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
                {needsVerification && (
                  <div className="mt-2">
                    <Link
                      to={`/verificar-email?email=${encodeURIComponent(email)}`}
                      className="font-medium text-caramel-600 hover:text-caramel-500"
                    >
                      {t('auth.login.resend')}
                    </Link>
                  </div>
                )}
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

            <PasswordInput
              label={t('auth.password')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />

            <Button type="submit" loading={loading} className="w-full">
              {t('auth.login.submit')}
            </Button>

            <p className="text-center text-sm text-gray-600">
              <Link
                to="/recuperar-palavra-passe"
                className="font-medium text-caramel-600 hover:text-caramel-500"
              >
                {t('auth.login.forgot')}
              </Link>
            </p>
          </form>
        </Card>
      </div>
    </div>
  )
}
