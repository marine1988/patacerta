import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { api } from '../../lib/api'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Card } from '../../components/ui/Card'
import { usePageMeta } from '../../hooks/usePageMeta'
import { extractApiError } from '../../lib/errors'

type Status = 'idle' | 'verifying' | 'success' | 'error'

export function VerifyEmailPage() {
  const { locale, t, localizePath } = useLocale()

  usePageMeta({
    title: t('auth.verify.metaTitle'),
    description: t('auth.verify.metaDescription'),
    canonicalPath: '/verificar-email',
    noIndex: true,
  })

  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  // LoginPage envia o utilizador com `?email=...` quando o login falha
  // por EMAIL_NOT_VERIFIED. Sem prefill, obrigamos o user a re-digitar
  // o email que acabou de submeter.
  const prefilledEmail = searchParams.get('email') ?? ''

  const [status, setStatus] = useState<Status>(token ? 'verifying' : 'idle')
  const [message, setMessage] = useState('')

  // Resend form
  const [resendEmail, setResendEmail] = useState(prefilledEmail)
  const [resendLoading, setResendLoading] = useState(false)
  const [resendMessage, setResendMessage] = useState('')

  // Guard contra invocacao dupla em React StrictMode (dev) ou re-renders
  // rapidos. O `cancelled` so' protegia o setState pos-resposta, nao o
  // pedido POST — que era enviado duas vezes em dev e podia ser duas
  // vezes em prod se o componente remontasse. O token de verificacao e'
  // single-use no backend, pelo que o segundo pedido devolveria erro e
  // o utilizador via "Verificação falhou" apesar de ter sido bem
  // sucedida da primeira vez.
  const verifyStartedRef = useRef(false)

  useEffect(() => {
    if (!token) return
    if (verifyStartedRef.current) return
    verifyStartedRef.current = true
    let cancelled = false
    ;(async () => {
      try {
        const res = await api.post('/auth/verify-email', { token })
        if (!cancelled) {
          setStatus('success')
          // A mensagem do servidor é sempre PT; em EN usamos a localizada.
          setMessage(
            locale === 'en'
              ? t('auth.verify.successDefault')
              : res.data.message || t('auth.verify.successDefault'),
          )
          // Apaga o token do URL para nao ficar em history/referrer.
          window.history.replaceState({}, '', localizePath('/verificar-email'))
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setStatus('error')
          setMessage(extractApiError(err, t('auth.verify.failedBody')))
          // Mesmo em caso de erro, remove o token (ja' foi consumido ou
          // e' invalido) para evitar retries automaticos em refresh.
          window.history.replaceState({}, '', localizePath('/verificar-email'))
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token, locale, t, localizePath])

  async function handleResend(e: React.FormEvent) {
    e.preventDefault()
    setResendMessage('')
    setResendLoading(true)
    try {
      const res = await api.post('/auth/resend-verification', { email: resendEmail })
      setResendMessage(
        locale === 'en'
          ? t('auth.verify.resendDefault')
          : res.data.message || t('auth.verify.resendDefault'),
      )
    } catch (err: unknown) {
      setResendMessage(extractApiError(err, t('auth.verify.resendError')))
    } finally {
      setResendLoading(false)
    }
  }

  return (
    <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4 py-8">
      <div className="w-full max-w-md">
        <Card>
          {status === 'verifying' && (
            <div className="text-center">
              <h1 className="text-xl font-bold text-gray-900">{t('auth.verify.verifying')}</h1>
              <p className="mt-2 text-sm text-gray-600">{t('auth.verify.wait')}</p>
            </div>
          )}

          {status === 'success' && (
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
              <h1 className="text-xl font-bold text-gray-900">{t('auth.verify.successTitle')}</h1>
              <p className="mt-2 text-sm text-gray-600">{message}</p>
              <div className="mt-6">
                <Link to="/entrar">
                  <Button className="w-full">{t('auth.goToLogin')}</Button>
                </Link>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div role="alert" aria-live="assertive">
              <div className="mb-4 text-center">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
                  <svg
                    className="h-6 w-6 text-red-600"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </div>
                <h1 className="text-xl font-bold text-gray-900">{t('auth.verify.failedTitle')}</h1>
                <p className="mt-2 text-sm text-gray-600">{message}</p>
                <p className="mt-2 text-xs text-gray-500">{t('auth.verify.expiredNote')}</p>
              </div>

              <form onSubmit={handleResend} className="mt-6 space-y-3">
                <Input
                  label={t('auth.email')}
                  type="email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  required
                />
                {resendMessage && (
                  <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
                    {resendMessage}
                  </div>
                )}
                <Button type="submit" loading={resendLoading} className="w-full">
                  {t('auth.verify.resend')}
                </Button>
              </form>
            </div>
          )}

          {status === 'idle' && (
            <div>
              <h1 className="text-xl font-bold text-gray-900 text-center">
                {t('auth.verify.idleTitle')}
              </h1>
              <p className="mt-2 text-sm text-gray-600 text-center">{t('auth.verify.idleBody')}</p>

              <form onSubmit={handleResend} className="mt-6 space-y-3">
                <Input
                  label={t('auth.email')}
                  type="email"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  required
                />
                {resendMessage && (
                  <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
                    {resendMessage}
                  </div>
                )}
                <Button type="submit" loading={resendLoading} className="w-full">
                  {t('auth.verify.resend')}
                </Button>
              </form>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
