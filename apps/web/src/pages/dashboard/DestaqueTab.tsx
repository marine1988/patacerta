// ============================================
// PataCerta — Tab "Destaque" (Sponsored Slots) na área pessoal
// ============================================
//
// Permite ao criador VERIFIED:
//   1. Ver os destaques actuais (PAID/PENDING/EXPIRED) com métricas
//      básicas (impressões, cliques, prazo).
//   2. Comprar um novo destaque para uma raça à sua escolha — seleciona
//      raça, vê preço fixo (10€/30 dias), redirecciona para Stripe
//      Checkout (cartão / Multibanco / MB Way / Google/Apple Pay).
//   3. Ver banner de sucesso/cancelamento na volta do Stripe via
//      query params `?checkout=success` ou `?checkout=cancelled`.
//
// O backend impõe um máximo de 3 slots ocupados (PAID+PENDING) por raça
// — verificamos availability antes de mostrar o botão.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { extractApiError } from '../../lib/errors'
import { formatCurrency, formatDateIntl } from '../../i18n/dictionary'
import { queryKeys } from '../../lib/queryKeys'
import { useBreeds, type BreedOption } from '../../lib/useLookups'
import type {
  MySponsoredSlot,
  SponsoredSlotAvailability,
  SponsoredSlotPaymentStatus,
  CreateCheckoutResponse,
} from '../../lib/payments'
import { Card, Badge, Button, Modal, Select, Spinner } from '../../components/ui'

interface BreederProfileProbe {
  id: number
  status: string
}

const PAYMENT_STATUS_KEYS: Record<SponsoredSlotPaymentStatus, string> = {
  LEGACY: 'dash.destaque.statusLegacy',
  PENDING: 'dash.destaque.statusPending',
  PAID: 'dash.destaque.statusPaid',
  FAILED: 'dash.destaque.statusFailed',
  REFUNDED: 'dash.destaque.statusRefunded',
}

function getStatusVariant(slot: MySponsoredSlot): 'green' | 'yellow' | 'red' | 'gray' {
  if (slot.paymentStatus === 'PAID' && slot.status === 'ACTIVE') return 'green'
  if (slot.paymentStatus === 'PENDING') return 'yellow'
  if (slot.paymentStatus === 'FAILED' || slot.paymentStatus === 'REFUNDED') return 'red'
  if (slot.paymentStatus === 'LEGACY' && slot.status === 'ACTIVE') return 'green'
  return 'gray'
}

export function DestaqueTab() {
  const { t, locale } = useLocale()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [msg, setMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null)
  const [purchaseOpen, setPurchaseOpen] = useState(false)
  const [prefillBreedId, setPrefillBreedId] = useState<number | null>(null)

  // ── Confirma estado VERIFIED ────────────────────────────────────
  // Mesmo que a tab só seja exposta a criadores verificados, fazemos
  // a verificação localmente para evitar render do botão se algo
  // mudar entretanto.
  const {
    data: breeder,
    isLoading: breederLoading,
    isError: breederError,
  } = useQuery<BreederProfileProbe>({
    queryKey: queryKeys.breeder.profile(),
    queryFn: () => api.get('/breeders/me/profile').then((r) => r.data),
  })
  const isVerified = breeder?.status === 'VERIFIED'

  // ── Histórico/estado actual dos slots do criador ─────────────────
  // Polling: enquanto houver pelo menos um slot PENDING, refetch a
  // cada 30s para detectar a transicao PENDING → PAID (tipico em
  // pagamentos Multibanco, que sao assincronos — referencia gerada
  // agora pode ser paga dias depois). Quando deixar de haver PENDING,
  // o refetch para automaticamente. Limite implicito: o useQuery
  // continua activo enquanto o componente estiver montado.
  const {
    data: slotsResp,
    isLoading: slotsLoading,
    isError: slotsError,
  } = useQuery<{ data: MySponsoredSlot[] }>({
    queryKey: queryKeys.payments.mySlots(),
    queryFn: () => api.get('/payments/sponsored-slot/mine').then((r) => r.data),
    refetchInterval: (query) => {
      const data = query.state.data as { data: MySponsoredSlot[] } | undefined
      const hasPending = data?.data.some((s) => s.paymentStatus === 'PENDING') ?? false
      return hasPending ? 30_000 : false
    },
    refetchIntervalInBackground: false,
  })
  const slots = slotsResp?.data ?? []
  const activeSlots = slots.filter(
    (s) =>
      s.paymentStatus === 'PAID' ||
      s.paymentStatus === 'PENDING' ||
      (s.paymentStatus === 'LEGACY' && s.status === 'ACTIVE'),
  )
  const pastSlots = slots.filter((s) => !activeSlots.includes(s))

  // ── Detecta transicao PENDING → PAID e notifica ─────────────────
  // Guardamos o snapshot anterior dos IDs PENDING para comparar entre
  // refetches. Quando um ID some da lista PENDING e aparece como PAID,
  // mostramos um toast de sucesso. Usamos useRef para nao re-renderizar
  // a cada update — so reagimos quando ha diff relevante.
  const prevPendingIdsRef = useRef<Set<number>>(new Set())
  useEffect(() => {
    const currentPending = new Set(
      slots.filter((s) => s.paymentStatus === 'PENDING').map((s) => s.id),
    )
    const justPaid = [...prevPendingIdsRef.current].filter((id) => {
      const slot = slots.find((s) => s.id === id)
      return slot && slot.paymentStatus === 'PAID'
    })
    if (justPaid.length > 0) {
      const slot = slots.find((s) => s.id === justPaid[0])
      if (slot) {
        setMsg({
          type: 'success',
          text: t('dash.destaque.paymentConfirmed', { breed: slot.breed.namePt }),
        })
      }
    }
    prevPendingIdsRef.current = currentPending
  }, [slots, t])

  // ── Reagir aos query params de retorno do Stripe ─────────────────
  useEffect(() => {
    const checkout = searchParams.get('checkout')
    const prefill = searchParams.get('prefillBreedId')
    let dirty = false
    const next = new URLSearchParams(searchParams)

    if (checkout === 'success') {
      setMsg({
        type: 'success',
        text: t('dash.destaque.checkoutSuccess'),
      })
      queryClient.invalidateQueries({ queryKey: queryKeys.payments.all() })
      next.delete('checkout')
      next.delete('session_id')
      dirty = true
    } else if (checkout === 'cancelled') {
      setMsg({
        type: 'info',
        text: t('dash.destaque.checkoutCancelled'),
      })
      next.delete('checkout')
      dirty = true
    }

    if (prefill) {
      const id = Number(prefill)
      if (Number.isFinite(id) && id > 0) {
        setPrefillBreedId(id)
        setPurchaseOpen(true)
      }
      next.delete('prefillBreedId')
      dirty = true
    }

    if (dirty) setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams, queryClient, t])

  if (breederLoading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    )
  }

  if (breederError) {
    return (
      <Card>
        <div className="text-center">
          <p className="eyebrow-muted mb-2">{t('dash.destaque.errorEyebrow')}</p>
          <h3 className="font-serif text-xl text-ink">{t('dash.destaque.loadProfileError')}</h3>
          <p className="mt-2 text-sm text-muted">{t('dash.destaque.reloadHint')}</p>
        </div>
      </Card>
    )
  }

  if (!isVerified) {
    return (
      <Card>
        <div className="text-center">
          <p className="eyebrow-muted mb-2">{t('dash.destaque.unavailableEyebrow')}</p>
          <h3 className="font-serif text-xl text-ink">{t('dash.destaque.verifiedOnlyTitle')}</h3>
          <p className="mt-2 text-sm text-muted">{t('dash.destaque.verifiedOnlyDesc')}</p>
        </div>
      </Card>
    )
  }

  const fixedPrice = formatCurrency(1000, locale)

  return (
    <div className="flex flex-col gap-6">
      {msg && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm ${
            msg.type === 'success'
              ? 'border-green-200 bg-green-50 text-green-900'
              : msg.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-900'
                : 'border-caramel-200 bg-caramel-50 text-caramel-900'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Apresentação + CTA */}
      <Card>
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="eyebrow-muted">{t('dash.destaque.eyebrow')}</p>
            <h2 className="font-serif text-xl text-ink">{t('dash.destaque.heroTitle')}</h2>
            <p className="mt-2 text-sm text-muted">
              {t('dash.destaque.heroDescBefore')}{' '}
              <strong className="text-ink">
                {fixedPrice} {t('dash.destaque.pricePerDays')}
              </strong>{' '}
              {t('dash.destaque.heroDescAfter')}
            </p>
          </div>
          <div>
            <Button onClick={() => setPurchaseOpen(true)}>{t('dash.destaque.buy')}</Button>
          </div>
        </div>
      </Card>

      {/* Slots activos / pendentes */}
      <section>
        <h3 className="mb-3 font-serif text-lg text-ink">{t('dash.destaque.activeTitle')}</h3>
        {slotsLoading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : slotsError ? (
          <Card>
            <p className="text-sm text-red-700">{t('dash.destaque.loadError')}</p>
          </Card>
        ) : activeSlots.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">{t('dash.destaque.empty')}</p>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {activeSlots.map((s) => (
              <SlotRow key={s.id} slot={s} />
            ))}
          </div>
        )}
      </section>

      {/* Histórico */}
      {pastSlots.length > 0 && (
        <section>
          <h3 className="mb-3 font-serif text-lg text-ink">{t('dash.destaque.history')}</h3>
          <div className="flex flex-col gap-3">
            {pastSlots.map((s) => (
              <SlotRow key={s.id} slot={s} muted />
            ))}
          </div>
        </section>
      )}

      <PurchaseModal
        open={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        existingBreedIds={activeSlots.map((s) => s.breedId)}
        prefillBreedId={prefillBreedId}
        onError={(text) => setMsg({ type: 'error', text })}
      />
    </div>
  )
}

// ── Linha de slot ──────────────────────────────────────────────────

interface SlotRowProps {
  slot: MySponsoredSlot
  muted?: boolean
}

function SlotRow({ slot, muted }: SlotRowProps) {
  const { t, locale } = useLocale()
  const variant = getStatusVariant(slot)
  return (
    <Card className={muted ? 'opacity-70' : undefined}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="font-serif text-lg text-ink">{slot.breed.namePt}</h4>
            <Badge variant={variant}>{t(PAYMENT_STATUS_KEYS[slot.paymentStatus])}</Badge>
          </div>
          <p className="mt-1 text-xs text-muted">
            {slot.paymentStatus === 'PAID' || slot.paymentStatus === 'LEGACY' ? (
              <>
                {t('dash.destaque.activeFromTo', {
                  from: formatDateIntl(slot.startsAt, locale),
                  to: formatDateIntl(slot.endsAt, locale),
                })}
              </>
            ) : slot.paymentStatus === 'PENDING' ? (
              <>
                {t('dash.destaque.awaitingPayment', {
                  to: formatDateIntl(slot.endsAt, locale),
                })}
              </>
            ) : (
              <>
                {t('dash.destaque.startedOn', {
                  date: formatDateIntl(slot.createdAt, locale),
                })}
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
          <span>
            <strong className="text-ink">{slot.impressionCount}</strong>{' '}
            {t('dash.destaque.impressions')}
          </span>
          <span>
            <strong className="text-ink">{slot.clickCount}</strong> {t('dash.destaque.clicks')}
          </span>
          <span>{slot.priceCents == null ? '—' : formatCurrency(slot.priceCents, locale)}</span>
          {slot.stripeReceiptUrl && (
            <a
              href={slot.stripeReceiptUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-caramel-600 underline-offset-2 hover:underline"
            >
              {t('dash.destaque.receipt')}
            </a>
          )}
        </div>
      </div>
    </Card>
  )
}

// ── Modal de compra ────────────────────────────────────────────────
//
// Pede ao utilizador qual raça destacar, mostra availability em
// tempo real (chama /availability quando muda a raça seleccionada) e
// inicia a Checkout Session redireccionando para o Stripe.

interface PurchaseModalProps {
  open: boolean
  onClose: () => void
  existingBreedIds: number[]
  prefillBreedId: number | null
  onError: (text: string) => void
}

function PurchaseModal({
  open,
  onClose,
  existingBreedIds,
  prefillBreedId,
  onError,
}: PurchaseModalProps) {
  const { t, locale } = useLocale()
  const { data: breeds } = useBreeds()
  const [breedId, setBreedId] = useState<number | null>(null)

  // Reset selecção sempre que reabrir; aplica prefill se existir.
  useEffect(() => {
    if (open) setBreedId(prefillBreedId)
  }, [open, prefillBreedId])

  const sortedBreeds = useMemo<BreedOption[]>(() => {
    if (!breeds) return []
    return [...breeds].sort((a, b) => a.namePt.localeCompare(b.namePt, 'pt'))
  }, [breeds])

  const { data: availability, isFetching: availFetching } = useQuery<SponsoredSlotAvailability>({
    queryKey: queryKeys.payments.availability(breedId),
    queryFn: () =>
      api.get('/payments/sponsored-slot/availability', { params: { breedId } }).then((r) => r.data),
    enabled: !!breedId,
  })

  const checkoutMutation = useMutation<CreateCheckoutResponse, unknown, { breedId: number }>({
    mutationFn: (vars) => api.post('/payments/sponsored-slot/checkout', vars).then((r) => r.data),
    onSuccess: (data) => {
      // Stripe Checkout é hosted — redirect full-page. Não usamos
      // loadStripe() / redirectToCheckout porque a API já devolve a
      // URL canónica da sessão (mais simples e reduz JS no FE).
      // Allowlist defensivo: aceita apenas hosts oficiais Stripe Checkout
      // para evitar redirect aberto caso a resposta seja comprometida.
      let target: URL
      try {
        target = new URL(data.url)
      } catch {
        onError(t('dash.destaque.invalidPaymentResponse'))
        return
      }
      const allowedHosts = ['checkout.stripe.com']
      if (target.protocol !== 'https:' || !allowedHosts.includes(target.hostname)) {
        onError(t('dash.destaque.unauthorizedPaymentUrl'))
        return
      }
      window.location.href = target.toString()
    },
    onError: (err) => {
      onError(extractApiError(err, t('dash.destaque.checkoutError')))
    },
  })

  function handleSubmit() {
    if (!breedId) return
    checkoutMutation.mutate({ breedId })
  }

  const alreadyOwned = breedId != null && existingBreedIds.includes(breedId)
  const noVacancy = availability != null && availability.available <= 0 && !alreadyOwned
  const canBuy = !!breedId && !alreadyOwned && !noVacancy && !availFetching
  const fixedPrice = formatCurrency(1000, locale)

  return (
    <Modal isOpen={open} onClose={onClose} title={t('dash.destaque.buy')} size="md">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          {t('dash.destaque.modalIntroBefore')}{' '}
          <strong className="text-ink">
            {fixedPrice} {t('dash.destaque.pricePerDays')}
          </strong>
          {t('dash.destaque.modalIntroAfter')}
        </p>

        <Select
          label={t('dash.destaque.breedLabel')}
          value={breedId == null ? '' : String(breedId)}
          onChange={(e) => {
            const v = e.target.value
            setBreedId(v ? Number(v) : null)
          }}
          placeholder={t('dash.destaque.breedPlaceholder')}
          options={sortedBreeds.map((b) => ({ value: String(b.id), label: b.namePt }))}
        />

        {breedId && (
          <div className="rounded-lg border border-line bg-cream-50 px-4 py-3 text-sm">
            {availFetching ? (
              <p className="text-muted">{t('dash.destaque.checking')}</p>
            ) : alreadyOwned ? (
              <p className="text-amber-800">{t('dash.destaque.alreadyOwned')}</p>
            ) : availability ? (
              availability.available > 0 ? (
                <p className="text-ink">
                  {t('dash.destaque.availability', {
                    available: availability.available,
                    max: availability.maxSlots,
                  })}
                </p>
              ) : (
                <p className="text-red-800">
                  {t('dash.destaque.full', { max: availability.maxSlots })}
                </p>
              )
            ) : null}
          </div>
        )}

        <div className="flex flex-col gap-3 pt-2">
          <p className="text-xs text-subtle">
            {t('dash.destaque.termsBefore')}{' '}
            <Link to="/termos-pagamento" className="link-inline">
              {t('dash.destaque.termsLink')}
            </Link>
            .
          </p>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={onClose} disabled={checkoutMutation.isPending}>
              {t('common.cancel')}
            </Button>
            <Button onClick={handleSubmit} disabled={!canBuy} loading={checkoutMutation.isPending}>
              {t('dash.destaque.continueToPayment')}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
