import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { api } from '../../lib/api'
import { forgotPasswordSchema, resetPasswordSchema } from '@patacerta/shared'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { PasswordInput } from '../../components/ui/PasswordInput'
import { Card } from '../../components/ui/Card'
import { usePageMeta } from '../../hooks/usePageMeta'
import { validatePassword } from '../../lib/validation'
import { extractApiError } from '../../lib/errors'

export function ResetPasswordPage() {
  usePageMeta({
    title: 'Recuperar palavra-passe',
    description: 'Recupere o acesso à sua conta PataCerta.',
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
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    const result = forgotPasswordSchema.safeParse({ email })
    if (!result.success) {
      setError(result.error.issues[0].message)
      return
    }

    setLoading(true)
    try {
      await api.post('/auth/forgot-password', result.data)
      setSuccess(true)
    } catch (err: unknown) {
      setError(extractApiError(err, 'Erro ao processar o pedido'))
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
              <h1 className="text-2xl font-bold text-gray-900 mb-2">Email enviado</h1>
              <p className="text-sm text-gray-600 mb-4">
                Se o email existir na nossa plataforma, receberá instruções para repor a
                palavra-passe.
              </p>
              <Link
                to="/entrar"
                className="text-sm font-medium text-caramel-600 hover:text-caramel-500"
              >
                Voltar ao login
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
          <h1 className="text-2xl font-bold text-gray-900">Recuperar palavra-passe</h1>
          <p className="mt-2 text-sm text-gray-600">
            Introduza o email associado à sua conta e enviaremos instruções para repor a
            palavra-passe.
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
              </div>
            )}

            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value.trimStart())}
              onBlur={(e) => setEmail(e.target.value.trim())}
              placeholder="seu@email.pt"
              required
              autoComplete="email"
            />

            <Button type="submit" loading={loading} className="w-full">
              Enviar instruções
            </Button>
          </form>
        </Card>

        <p className="mt-4 text-center text-sm text-gray-600">
          <Link to="/entrar" className="font-medium text-caramel-600 hover:text-caramel-500">
            Voltar ao login
          </Link>
        </p>
      </div>
    </div>
  )
}

function SetNewPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError('As palavras-passe não coincidem.')
      return
    }

    // Politica de password unificada com o registo (lib/validation.ts).
    // Sem isto, o reset aceitava passwords mais fracas do que o registo.
    const pwErr = validatePassword(password)
    if (pwErr) {
      setError(pwErr)
      return
    }

    const result = resetPasswordSchema.safeParse({ token, password })
    if (!result.success) {
      setError(result.error.issues[0].message)
      return
    }

    setLoading(true)
    try {
      await api.post('/auth/reset-password', result.data)
      // Limpa o token do URL para evitar:
      //  - permanecer no historico do browser e em referrer
      //  - re-submissao do formulario num refresh (mesmo que o backend
      //    rejeite tokens consumidos, melhor nao expor)
      window.history.replaceState({}, '', '/recuperar-palavra-passe')
      setSuccess(true)
    } catch (err: unknown) {
      setError(extractApiError(err, 'Erro ao repor a palavra-passe'))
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
              <h1 className="text-2xl font-bold text-gray-900 mb-2">Palavra-passe atualizada</h1>
              <p className="text-sm text-gray-600 mb-4">
                A sua palavra-passe foi alterada com sucesso. Já pode iniciar sessão.
              </p>
              <Link
                to="/entrar"
                className="inline-flex items-center rounded-lg bg-caramel-600 px-4 py-2 text-sm font-medium text-white hover:bg-caramel-700"
              >
                Ir para login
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
          <h1 className="text-2xl font-bold text-gray-900">Nova palavra-passe</h1>
          <p className="mt-2 text-sm text-gray-600">
            Escolha uma palavra-passe diferente da anterior e confirme-a abaixo.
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
              </div>
            )}

            <PasswordInput
              label="Nova palavra-passe"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
            />

            <PasswordInput
              label="Confirmar palavra-passe"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              autoComplete="new-password"
            />

            <p className="text-xs text-gray-500">
              Mínimo 8 caracteres, com maiúscula, minúscula e número.
            </p>

            <Button type="submit" loading={loading} className="w-full">
              Repor palavra-passe
            </Button>
          </form>
        </Card>
      </div>
    </div>
  )
}
