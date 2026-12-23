import { useEffect, useRef, useState } from 'react'
import { Link } from '../../i18n/LocalizedLink'
import { useMutation } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { extractApiError } from '../../lib/errors'
import { useAuth } from '../../hooks/useAuth'
import { usePageMeta } from '../../hooks/usePageMeta'
import { useDistricts, useMunicipalities, useServiceCategories } from '../../lib/useLookups'

type Frequency = '' | 'uma vez' | 'regular'

interface StepErrors {
  category?: string
  location?: string
  date?: string
  name?: string
  email?: string
  phone?: string
  message?: string
  consent?: string
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function isValidOptionalPhone(raw: string): boolean {
  if (!raw.trim()) return true
  const digits = raw.replace(/[^\d]/g, '').replace(/^(00351|351)/, '')
  return /^\d{9}$/.test(digits)
}

function formatDay(iso: string): string {
  try {
    return new Date(`${iso}T00:00:00.000Z`).toLocaleDateString('pt-PT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
  } catch {
    return iso
  }
}

export function PedirServicoPage() {
  usePageMeta({
    title: 'Pedir um serviço',
    description:
      'Peça um serviço para o seu cão em três passos: escolha o tipo de serviço, o local e as datas, e deixe o seu contacto. Resposta em 24h, sem compromisso.',
    canonicalPath: '/pedir-servico',
  })

  const { user } = useAuth()
  const {
    data: categories,
    isLoading: catLoading,
    isError: catError,
    refetch: refetchCats,
  } = useServiceCategories()
  const {
    data: districts,
    isLoading: distLoading,
    isError: distError,
    refetch: refetchDistricts,
  } = useDistricts()

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [districtId, setDistrictId] = useState<number | null>(null)
  const [municipalityId, setMunicipalityId] = useState<number | null>(null)
  const [desiredDate, setDesiredDate] = useState('')
  const [frequency, setFrequency] = useState<Frequency>('')
  const [petDetails, setPetDetails] = useState('')
  const [contactName, setContactName] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [message, setMessage] = useState('')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<StepErrors>({})
  const [submitError, setSubmitError] = useState('')
  const [successId, setSuccessId] = useState<number | null>(null)

  const headingRef = useRef<HTMLHeadingElement>(null)
  const successRef = useRef<HTMLHeadingElement>(null)

  const { data: municipalities, isLoading: munLoading } = useMunicipalities(districtId)

  // Pré-preenche o contacto quando há sessão (o utilizador pode alterar).
  useEffect(() => {
    if (!user) return
    setContactName((prev) => prev || `${user.firstName} ${user.lastName}`.trim())
    setContactEmail((prev) => prev || user.email)
    setContactPhone((prev) => prev || user.phone || '')
  }, [user])

  // Foco no título do passo (leitores de ecrã e navegação por teclado).
  useEffect(() => {
    if (successId !== null) successRef.current?.focus()
    else headingRef.current?.focus()
  }, [step, successId])

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await api.post<{ id: number; status: string }>('/service-requests', {
        categoryId,
        districtId,
        municipalityId,
        desiredDate: desiredDate || undefined,
        frequency: frequency || undefined,
        petDetails: petDetails.trim() || undefined,
        message: message.trim(),
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim(),
        contactPhone: contactPhone.trim() || undefined,
        consent: true,
      })
      return res.data
    },
    onSuccess: (data) => {
      setSubmitError('')
      setSuccessId(data.id)
    },
    onError: (err: unknown) => {
      setSubmitError(extractApiError(err, 'Não foi possível enviar o pedido. Tente novamente.'))
    },
  })

  function resetForm() {
    setStep(1)
    setCategoryId(null)
    setDistrictId(null)
    setMunicipalityId(null)
    setDesiredDate('')
    setFrequency('')
    setPetDetails('')
    setContactName('')
    setContactEmail('')
    setContactPhone('')
    setMessage('')
    setConsent(false)
    setErrors({})
    setSubmitError('')
    setSuccessId(null)
  }

  function validateStep(current: 1 | 2 | 3): StepErrors {
    const next: StepErrors = {}
    if (current === 1) {
      if (categoryId === null) next.category = 'Escolha o tipo de serviço para continuar.'
    }
    if (current === 2) {
      if (districtId === null) next.location = 'Escolha o distrito onde precisa do serviço.'
      else if (municipalityId === null) next.location = 'Escolha o concelho.'
      if (desiredDate && desiredDate < todayIso()) {
        next.date = 'A data desejada não pode estar no passado.'
      }
    }
    if (current === 3) {
      if (contactName.trim().length < 2) next.name = 'Indique o seu nome.'
      if (!EMAIL_RE.test(contactEmail.trim())) next.email = 'Indique um email válido.'
      if (!isValidOptionalPhone(contactPhone)) {
        next.phone = 'Telefone inválido. Use 9 dígitos (ex: 912 345 678).'
      }
      if (message.trim().length < 10) {
        next.message = 'Descreva o pedido com pelo menos 10 caracteres.'
      }
      if (!consent) next.consent = 'É necessário aceitar o tratamento dos dados para enviar.'
    }
    return next
  }

  function goNext() {
    const stepErrors = validateStep(step)
    setErrors(stepErrors)
    if (Object.keys(stepErrors).length > 0) return
    if (step === 1) setStep(2)
    else if (step === 2) setStep(3)
  }

  function goBack() {
    setErrors({})
    setSubmitError('')
    if (step === 2) setStep(1)
    else if (step === 3) setStep(2)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (step < 3) {
      goNext()
      return
    }
    const stepErrors = validateStep(3)
    setErrors(stepErrors)
    if (Object.keys(stepErrors).length > 0) return
    setSubmitError('')
    mutation.mutate()
  }

  const selectedCategory = categories?.find((c) => c.id === categoryId) ?? null
  const selectedDistrict = districts?.find((d) => d.id === districtId) ?? null
  const selectedMunicipality = municipalities?.find((m) => m.id === municipalityId) ?? null

  const errorClass = (hasError: boolean) => (hasError ? 'input input-error' : 'input')

  if (successId !== null) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6 lg:px-8">
        <div
          className="card p-6 text-center sm:p-10"
          data-testid="pedir-servico-success"
          role="status"
        >
          <p className="eyebrow mb-3">◆ Pedido registado</p>
          <h1
            ref={successRef}
            tabIndex={-1}
            className="font-serif text-2xl leading-tight text-ink outline-none sm:text-3xl"
          >
            Pedido recebido — vamos responder em 24h
          </h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted sm:text-base">
            Obrigado! O seu pedido <strong className="text-ink">#{successId}</strong> ficou
            registado e a equipa PataCerta vai entrar em contacto através do email indicado, no
            prazo máximo de 24 horas.
          </p>
          <p className="mt-2 text-sm text-muted">Resposta em 24h · Sem compromisso.</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button type="button" className="btn-primary" onClick={resetForm}>
              Enviar outro pedido
            </button>
            <Link to="/" className="btn-secondary">
              Voltar ao início
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-6 sm:mb-8">
        <p className="eyebrow mb-2">◆ Pedir um serviço</p>
        <h1 className="font-serif text-3xl leading-tight text-ink sm:text-4xl">
          Diga-nos o que <em className="italic text-caramel-500">precisa</em>.
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
          Três passos rápidos. <strong className="text-ink">Resposta em 24h</strong> · Sem
          compromisso.
        </p>
      </header>

      <div className="mb-6">
        <p
          className="mb-2 text-xs font-medium uppercase tracking-caps text-caramel-600"
          data-testid="pedir-servico-step"
          aria-live="polite"
        >
          Passo {step} de 3
        </p>
        <ol className="grid grid-cols-3 gap-2 text-[11px] uppercase tracking-caps">
          {[
            { n: 1, label: 'Serviço' },
            { n: 2, label: 'Local e datas' },
            { n: 3, label: 'Contacto' },
          ].map(({ n, label }) => (
            <li
              key={n}
              aria-current={step === n ? 'step' : undefined}
              className={`border-t-2 pt-2 ${
                n <= step ? 'border-caramel-500 text-ink' : 'border-line text-muted'
              }`}
            >
              <span className="block font-semibold">0{n}</span>
              <span>{label}</span>
            </li>
          ))}
        </ol>
      </div>

      <form onSubmit={handleSubmit} className="card p-4 sm:p-6" noValidate>
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="mb-4 font-serif text-xl text-ink outline-none sm:text-2xl"
        >
          {step === 1 && 'Que serviço precisa?'}
          {step === 2 && 'Onde e quando?'}
          {step === 3 && 'Como podemos contactá-lo?'}
        </h2>

        {step === 1 && (
          <div className="space-y-4">
            {catLoading && (
              <p className="text-sm text-muted" role="status">
                A carregar tipos de serviço…
              </p>
            )}
            {catError && (
              <div className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                Não foi possível carregar os tipos de serviço.{' '}
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    void refetchCats()
                  }}
                >
                  Tentar novamente
                </button>
              </div>
            )}
            {!catLoading && !catError && (
              <fieldset>
                <legend className="sr-only">Tipo de serviço</legend>
                {errors.category && (
                  <p className="mb-3 text-sm text-red-700" role="alert">
                    {errors.category}
                  </p>
                )}
                <div className="grid gap-2 sm:grid-cols-2">
                  {(categories ?? []).map((category) => {
                    const checked = categoryId === category.id
                    return (
                      <label
                        key={category.id}
                        className={`flex cursor-pointer items-center gap-3 border px-4 py-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-caramel-500 ${
                          checked
                            ? 'border-caramel-500 bg-caramel-50/60 font-medium text-ink'
                            : 'border-line text-ink hover:border-caramel-500'
                        }`}
                      >
                        <input
                          type="radio"
                          name="categoryId"
                          value={category.id}
                          checked={checked}
                          onChange={() => {
                            setCategoryId(category.id)
                            setErrors((prev) => ({ ...prev, category: undefined }))
                          }}
                          className="h-4 w-4 accent-caramel-500"
                        />
                        <span>{category.namePt}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            {distLoading && (
              <p className="text-sm text-muted" role="status">
                A carregar distritos…
              </p>
            )}
            {distError && (
              <div className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                Não foi possível carregar os distritos.{' '}
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    void refetchDistricts()
                  }}
                >
                  Tentar novamente
                </button>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pedir-distrito" className="label">
                  Distrito
                </label>
                <select
                  id="pedir-distrito"
                  name="districtId"
                  className="select"
                  value={districtId ?? ''}
                  aria-invalid={!!errors.location}
                  onChange={(e) => {
                    const raw = e.target.value
                    setDistrictId(raw ? Number(raw) : null)
                    setMunicipalityId(null)
                    setErrors((prev) => ({ ...prev, location: undefined }))
                  }}
                >
                  <option value="">Escolha o distrito</option>
                  {(districts ?? []).map((district) => (
                    <option key={district.id} value={district.id}>
                      {district.namePt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pedir-concelho" className="label">
                  Concelho
                </label>
                <select
                  id="pedir-concelho"
                  name="municipalityId"
                  className="select"
                  value={municipalityId ?? ''}
                  disabled={!districtId || munLoading}
                  aria-invalid={!!errors.location}
                  onChange={(e) => {
                    const raw = e.target.value
                    setMunicipalityId(raw ? Number(raw) : null)
                    setErrors((prev) => ({ ...prev, location: undefined }))
                  }}
                >
                  <option value="">
                    {!districtId
                      ? 'Escolha primeiro o distrito'
                      : munLoading
                        ? 'A carregar…'
                        : 'Escolha o concelho'}
                  </option>
                  {(municipalities ?? []).map((municipality) => (
                    <option key={municipality.id} value={municipality.id}>
                      {municipality.namePt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {errors.location && (
              <p className="text-sm text-red-700" role="alert">
                {errors.location}
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pedir-data" className="label">
                  Data desejada <span className="normal-case tracking-normal">(opcional)</span>
                </label>
                <input
                  id="pedir-data"
                  name="desiredDate"
                  type="date"
                  className={errorClass(!!errors.date)}
                  min={todayIso()}
                  value={desiredDate}
                  aria-invalid={!!errors.date}
                  onChange={(e) => {
                    setDesiredDate(e.target.value)
                    setErrors((prev) => ({ ...prev, date: undefined }))
                  }}
                />
                {errors.date && (
                  <p className="mt-1 text-sm text-red-700" role="alert">
                    {errors.date}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="pedir-frequencia" className="label">
                  Frequência <span className="normal-case tracking-normal">(opcional)</span>
                </label>
                <select
                  id="pedir-frequencia"
                  name="frequency"
                  className="select"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as Frequency)}
                >
                  <option value="">Não sei ainda</option>
                  <option value="uma vez">Uma vez</option>
                  <option value="regular">Regular</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="pedir-detalhes" className="label">
                Detalhes do cão <span className="normal-case tracking-normal">(opcional)</span>
              </label>
              <textarea
                id="pedir-detalhes"
                name="petDetails"
                rows={3}
                maxLength={500}
                className="textarea"
                placeholder="Raça, porte, idade, necessidades especiais…"
                value={petDetails}
                onChange={(e) => setPetDetails(e.target.value)}
              />
              <p className="mt-1 text-xs text-muted">{petDetails.length}/500</p>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div className="border border-line bg-surface-alt p-4 text-sm">
              <p className="mb-2 text-[10px] font-medium uppercase tracking-caps text-caramel-600">
                Resumo do pedido
              </p>
              <dl className="grid gap-1 sm:grid-cols-2">
                <div>
                  <dt className="inline text-muted">Serviço: </dt>
                  <dd className="inline text-ink">{selectedCategory?.namePt ?? '—'}</dd>
                </div>
                <div>
                  <dt className="inline text-muted">Local: </dt>
                  <dd className="inline text-ink">
                    {selectedMunicipality?.namePt ?? '—'}
                    {selectedDistrict ? `, ${selectedDistrict.namePt}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-muted">Data: </dt>
                  <dd className="inline text-ink">
                    {desiredDate ? formatDay(desiredDate) : 'Sem data definida'}
                  </dd>
                </div>
                <div>
                  <dt className="inline text-muted">Frequência: </dt>
                  <dd className="inline text-ink">{frequency || 'Não indicada'}</dd>
                </div>
              </dl>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="pedir-nome" className="label">
                  Nome
                </label>
                <input
                  id="pedir-nome"
                  name="contactName"
                  type="text"
                  autoComplete="name"
                  maxLength={120}
                  className={errorClass(!!errors.name)}
                  value={contactName}
                  aria-invalid={!!errors.name}
                  onChange={(e) => {
                    setContactName(e.target.value)
                    setErrors((prev) => ({ ...prev, name: undefined }))
                  }}
                />
                {errors.name && (
                  <p className="mt-1 text-sm text-red-700" role="alert">
                    {errors.name}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="pedir-email" className="label">
                  Email
                </label>
                <input
                  id="pedir-email"
                  name="contactEmail"
                  type="email"
                  autoComplete="email"
                  maxLength={255}
                  className={errorClass(!!errors.email)}
                  value={contactEmail}
                  aria-invalid={!!errors.email}
                  onChange={(e) => {
                    setContactEmail(e.target.value)
                    setErrors((prev) => ({ ...prev, email: undefined }))
                  }}
                />
                {errors.email && (
                  <p className="mt-1 text-sm text-red-700" role="alert">
                    {errors.email}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="pedir-telefone" className="label">
                Telefone <span className="normal-case tracking-normal">(opcional)</span>
              </label>
              <input
                id="pedir-telefone"
                name="contactPhone"
                type="tel"
                autoComplete="tel"
                maxLength={30}
                className={errorClass(!!errors.phone)}
                placeholder="912 345 678"
                value={contactPhone}
                aria-invalid={!!errors.phone}
                onChange={(e) => {
                  setContactPhone(e.target.value)
                  setErrors((prev) => ({ ...prev, phone: undefined }))
                }}
              />
              {errors.phone && (
                <p className="mt-1 text-sm text-red-700" role="alert">
                  {errors.phone}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="pedir-mensagem" className="label">
                O que precisa?
              </label>
              <textarea
                id="pedir-mensagem"
                name="message"
                rows={5}
                maxLength={2000}
                className="textarea"
                placeholder="Descreva o serviço, horários, local, frequência, necessidades do cão…"
                value={message}
                aria-invalid={!!errors.message}
                onChange={(e) => {
                  setMessage(e.target.value)
                  setErrors((prev) => ({ ...prev, message: undefined }))
                }}
              />
              <p className="mt-1 text-xs text-muted">{message.length}/2000</p>
              {errors.message && (
                <p className="mt-1 text-sm text-red-700" role="alert">
                  {errors.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="pedir-consent" className="flex items-start gap-3 text-sm text-ink">
                <input
                  id="pedir-consent"
                  name="consent"
                  type="checkbox"
                  checked={consent}
                  aria-invalid={!!errors.consent}
                  onChange={(e) => {
                    setConsent(e.target.checked)
                    setErrors((prev) => ({ ...prev, consent: undefined }))
                  }}
                  className="mt-0.5 h-4 w-4 accent-caramel-500"
                />
                <span>
                  Autorizo a PataCerta a usar estes dados para responder a este pedido, nos termos
                  da{' '}
                  <Link to="/politica-privacidade" className="link-inline">
                    Política de Privacidade
                  </Link>
                  .
                </span>
              </label>
              {errors.consent && (
                <p className="mt-1 text-sm text-red-700" role="alert">
                  {errors.consent}
                </p>
              )}
            </div>
          </div>
        )}

        {submitError && (
          <div
            className="mt-5 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            role="alert"
          >
            {submitError}
          </div>
        )}

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          {step > 1 ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={goBack}
              disabled={mutation.isPending}
            >
              ← Voltar
            </button>
          ) : (
            <span className="hidden sm:block" />
          )}
          <button type="submit" className="btn-primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'A enviar…' : step < 3 ? 'Continuar →' : 'Enviar pedido'}
          </button>
        </div>
      </form>
    </div>
  )
}
