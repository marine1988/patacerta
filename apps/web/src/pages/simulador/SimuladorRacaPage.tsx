// ============================================
// PataCerta — Simulador "Encontrar a raça ideal"
// ============================================
//
// Quiz multi-step público. Stateless: as respostas só vivem em
// estado local; quando submetidas chamam POST /api/breed-matcher/match
// e mostram top 5 raças com score e highlights.
//
// Não envolve criadores específicos por raça (modelo BreederBreed
// ainda não existe). Em vez disso, o CTA final aponta para
// /pesquisar?tipo=criadores onde o utilizador pode filtrar por
// distrito/espécie.
//
// i18n: toda a copy vem do dicionário (`t`), incluindo perguntas e opções;
// os highlights vêm da API em PT/EN via `?lang=` (o resultado só tem PT/EN
// para mensagens internas). `Breed.namePt` e `Breed.summaryPt` são dados da
// BD: o nome mantém-se em ambos os idiomas; o `summaryPt` (só PT) é OMITIDO
// em EN — nunca se inventa tradução no cliente (decisão em docs/I18N.md).

import { useState } from 'react'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { HTML_LANG } from '../../i18n/routes'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { BreedMatchInput, BreedMatchResponse } from '@patacerta/shared'
import { api } from '../../lib/api'
import { useAuth } from '../../hooks/useAuth'
import { queryKeys } from '../../lib/queryKeys'
import { usePageMeta } from '../../hooks/usePageMeta'
import { breadcrumbListJsonLd, webApplicationJsonLd } from '../../lib/jsonld'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Spinner } from '../../components/ui/Spinner'
import { Badge } from '../../components/ui/Badge'
import { ImageFallback } from '../../components/ui/ImageFallback'
import { SponsoredBreedersStrip } from '../../components/shared/SponsoredBreedersStrip'

// ─── Definição das perguntas ──────────────────────────────────────
//
// Mantemos isto declarativo para facilitar afinação editorial sem
// tocar na estrutura do componente. Os textos vivem no dicionário
// (`sim.q.<campo>.*`, `sim.o.<campo>.<valor>`, `sim.h.<campo>.<valor>`).

interface QuizOption {
  value: string
  labelKey: string
  hintKey?: string
}

interface QuizStep {
  field: keyof BreedMatchInput
  titleKey: string
  subtitleKey?: string
  options: QuizOption[]
}

const STEPS: QuizStep[] = [
  {
    field: 'housing',
    titleKey: 'sim.q.housing.title',
    subtitleKey: 'sim.q.housing.subtitle',
    options: [
      { value: 'apartment_small', labelKey: 'sim.o.housing.apartment_small' },
      { value: 'apartment_large', labelKey: 'sim.o.housing.apartment_large' },
      { value: 'house_no_garden', labelKey: 'sim.o.housing.house_no_garden' },
      { value: 'house_garden', labelKey: 'sim.o.housing.house_garden' },
      { value: 'rural', labelKey: 'sim.o.housing.rural' },
    ],
  },
  {
    field: 'activity',
    titleKey: 'sim.q.activity.title',
    subtitleKey: 'sim.q.activity.subtitle',
    options: [
      { value: 'low', labelKey: 'sim.o.activity.low', hintKey: 'sim.h.activity.low' },
      { value: 'medium', labelKey: 'sim.o.activity.medium', hintKey: 'sim.h.activity.medium' },
      { value: 'high', labelKey: 'sim.o.activity.high', hintKey: 'sim.h.activity.high' },
      { value: 'athlete', labelKey: 'sim.o.activity.athlete', hintKey: 'sim.h.activity.athlete' },
    ],
  },
  {
    field: 'timeAlone',
    titleKey: 'sim.q.timeAlone.title',
    options: [
      { value: 'rarely', labelKey: 'sim.o.timeAlone.rarely' },
      { value: 'few_hours', labelKey: 'sim.o.timeAlone.few_hours' },
      { value: 'half_day', labelKey: 'sim.o.timeAlone.half_day' },
      { value: 'full_day', labelKey: 'sim.o.timeAlone.full_day' },
    ],
  },
  {
    field: 'experience',
    titleKey: 'sim.q.experience.title',
    options: [
      { value: 'novice', labelKey: 'sim.o.experience.novice' },
      { value: 'some', labelKey: 'sim.o.experience.some' },
      { value: 'experienced', labelKey: 'sim.o.experience.experienced' },
    ],
  },
  {
    field: 'household',
    titleKey: 'sim.q.household.title',
    options: [
      { value: 'single', labelKey: 'sim.o.household.single' },
      { value: 'couple', labelKey: 'sim.o.household.couple' },
      { value: 'kids_small', labelKey: 'sim.o.household.kids_small' },
      { value: 'kids_teen', labelKey: 'sim.o.household.kids_teen' },
      { value: 'elders', labelKey: 'sim.o.household.elders' },
    ],
  },
  {
    field: 'otherDogs',
    titleKey: 'sim.q.otherDogs.title',
    options: [
      { value: 'none', labelKey: 'sim.o.otherDogs.none' },
      { value: 'one', labelKey: 'sim.o.otherDogs.one' },
      { value: 'multiple', labelKey: 'sim.o.otherDogs.multiple' },
    ],
  },
  {
    field: 'allergies',
    titleKey: 'sim.q.allergies.title',
    options: [
      { value: 'none', labelKey: 'sim.o.allergies.none' },
      { value: 'mild', labelKey: 'sim.o.allergies.mild' },
      { value: 'severe', labelKey: 'sim.o.allergies.severe' },
    ],
  },
  {
    field: 'grooming',
    titleKey: 'sim.q.grooming.title',
    options: [
      { value: 'minimal', labelKey: 'sim.o.grooming.minimal' },
      { value: 'moderate', labelKey: 'sim.o.grooming.moderate' },
      { value: 'happy_to_groom', labelKey: 'sim.o.grooming.happy_to_groom' },
    ],
  },
  {
    field: 'noiseTolerance',
    titleKey: 'sim.q.noiseTolerance.title',
    subtitleKey: 'sim.q.noiseTolerance.subtitle',
    options: [
      { value: 'quiet', labelKey: 'sim.o.noiseTolerance.quiet' },
      { value: 'medium', labelKey: 'sim.o.noiseTolerance.medium' },
      { value: 'no_problem', labelKey: 'sim.o.noiseTolerance.no_problem' },
    ],
  },
  {
    field: 'climate',
    titleKey: 'sim.q.climate.title',
    options: [
      { value: 'hot', labelKey: 'sim.o.climate.hot' },
      { value: 'mild', labelKey: 'sim.o.climate.mild' },
      { value: 'cold', labelKey: 'sim.o.climate.cold' },
    ],
  },
  {
    field: 'sizePreference',
    titleKey: 'sim.q.sizePreference.title',
    options: [
      { value: 'any', labelKey: 'sim.o.sizePreference.any' },
      { value: 'small', labelKey: 'sim.o.sizePreference.small' },
      { value: 'medium', labelKey: 'sim.o.sizePreference.medium' },
      { value: 'large', labelKey: 'sim.o.sizePreference.large' },
    ],
  },
]

// ─── Helpers ──────────────────────────────────────────────────────

function ScoreBadge({ score }: { score: number }) {
  const { t } = useLocale()
  // Cor por faixa — não exageramos, mantemos paleta editorial
  const tone =
    score >= 85
      ? 'bg-caramel-500 text-white'
      : score >= 70
        ? 'bg-caramel-500/15 text-caramel-500'
        : 'bg-line text-muted'
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full px-3 py-1 text-sm font-semibold ${tone}`}
    >
      {t('sim.compatible', { score })}
    </span>
  )
}

// Imagem da raça com fallback gracioso. As raças autóctones portuguesas
// historicamente não tinham URL no seed (Dog CEO não as cobre); apos o
// backfill manual de imagens curadas (commit posterior), a maioria tem.
// O componente partilhado <ImageFallback> assegura silhueta editorial
// quando uma URL nova falhar ou ainda nao estiver definida.
function BreedImage({
  src,
  name,
  className = '',
}: {
  src: string | null
  name: string
  className?: string
}) {
  return <ImageFallback src={src} alt={name} variant="breed" className={className} />
}

// ─── Página ───────────────────────────────────────────────────────

export function SimuladorRacaPage() {
  const { locale, t, localizePath } = useLocale()

  const breadcrumbs: BreadcrumbItem[] = [
    { name: t('sim.breadcrumbHome'), path: '/' },
    { name: t('sim.breadcrumbSimulator'), path: '/simulador-raca' },
  ]
  usePageMeta({
    title: t('sim.metaTitle'),
    description: t('sim.metaDescription'),
    canonicalPath: '/simulador-raca',
    jsonLd: [
      webApplicationJsonLd({
        path: localizePath('/simulador-raca'),
        name: t('sim.jsonLdName'),
        description: t('sim.jsonLdDescription'),
        applicationCategory: 'LifestyleApplication',
        inLanguage: HTML_LANG[locale],
      }),
      breadcrumbListJsonLd(breadcrumbs),
    ],
  })

  const [stepIndex, setStepIndex] = useState(0)
  const [answers, setAnswers] = useState<Partial<BreedMatchInput>>({})

  const mutation = useMutation({
    mutationFn: async (input: BreedMatchInput) => {
      const res = await api.post<BreedMatchResponse>('/breed-matcher/match', input, {
        params: { lang: locale },
      })
      return res.data
    },
  })

  const totalSteps = STEPS.length
  const progress = Math.round(((stepIndex + 1) / totalSteps) * 100)
  const currentStep = STEPS[stepIndex]
  const isLastStep = stepIndex === totalSteps - 1
  const showResults = mutation.isSuccess

  function handleSelect(value: string) {
    const next = { ...answers, [currentStep.field]: value } as Partial<BreedMatchInput>
    setAnswers(next)

    if (isLastStep) {
      // Submeter — todos os campos devem estar presentes
      mutation.mutate(next as BreedMatchInput)
    } else {
      setStepIndex(stepIndex + 1)
    }
  }

  function handleBack() {
    if (stepIndex > 0) setStepIndex(stepIndex - 1)
  }

  function handleRestart() {
    setStepIndex(0)
    setAnswers({})
    mutation.reset()
  }

  // ─── Resultados ─────────────────────────────────────────────────
  if (showResults && mutation.data) {
    const { results } = mutation.data
    return (
      <div className="mx-auto max-w-[60rem] px-6 py-12 lg:px-8">
        <header className="mb-10 text-center">
          <p className="text-[11px] font-medium uppercase tracking-caps text-caramel-500">
            {t('sim.resultsEyebrow')}
          </p>
          <h1 className="mt-2 font-serif text-3xl text-ink md:text-4xl">{t('sim.resultsTitle')}</h1>
          <p className="mt-3 text-muted">{t('sim.resultsIntro')}</p>
        </header>

        {results.length === 0 ? (
          <Card>
            <p className="text-center text-muted">{t('sim.resultsEmpty')}</p>
          </Card>
        ) : (
          <div className="flex flex-col gap-6">
            {results.map((r, idx) => (
              <Card key={r.breed.id} hover={false}>
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  {/* Imagem da raça (à esquerda em desktop, no topo em mobile) */}
                  <BreedImage
                    src={r.breed.imageUrl}
                    name={r.breed.namePt}
                    className="h-40 w-full shrink-0 md:h-32 md:w-32"
                  />
                  <div className="flex-1">
                    <div className="flex items-center gap-3">
                      <span className="font-serif text-2xl text-caramel-500">#{idx + 1}</span>
                      <h2 className="font-serif text-xl text-ink">{r.breed.namePt}</h2>
                    </div>
                    {/* `summaryPt` só existe em PT (dado da BD) — omitido em EN. */}
                    {locale === 'pt' && r.breed.summaryPt && (
                      <p className="mt-2 text-sm text-muted">{r.breed.summaryPt}</p>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2">
                      <Badge>{t(`sim.size.${r.breed.size}`)}</Badge>
                      <Badge>
                        {r.breed.weightMinKg}–{r.breed.weightMaxKg} kg
                      </Badge>
                      <Badge>
                        {t('sim.years', {
                          min: r.breed.lifespanMinYrs,
                          max: r.breed.lifespanMaxYrs,
                        })}
                      </Badge>
                      <Badge>{t('sim.energy', { level: r.breed.energyLevel })}</Badge>
                      {r.breed.hypoallergenic && <Badge>{t('sim.hypo')}</Badge>}
                      {r.breed.apartmentFriendly && <Badge>{t('sim.apartmentFriendly')}</Badge>}
                      {r.breed.noviceFriendly && <Badge>{t('sim.noviceFriendly')}</Badge>}
                    </div>

                    {r.highlights.length > 0 && (
                      <ul className="mt-4 space-y-1 text-sm text-ink">
                        {r.highlights.map((h, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="text-caramel-500">•</span>
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-3">
                    <ScoreBadge score={r.score} />
                  </div>
                </div>

                <SponsoredBreedersStrip
                  breeders={r.sponsoredBreeders}
                  breedId={r.breed.id}
                  breedNamePt={r.breed.namePt}
                />
                <SponsorThisBreedCTA breedId={r.breed.id} breedNamePt={r.breed.namePt} />
              </Card>
            ))}
          </div>
        )}

        <div className="mt-10 border-t border-line pt-8">
          <p className="eyebrow-muted mb-3">{t('sim.warningEyebrow')}</p>
          <div className="space-y-3 text-xs leading-relaxed text-muted">
            <p>
              {t('sim.warning1a')}{' '}
              <em className="not-italic font-medium text-ink">{t('sim.warning1Em')}</em>
              {t('sim.warning1b')}
            </p>
            <p>{t('sim.warning2')}</p>
            <p>
              {t('sim.warning3a')}{' '}
              <em className="not-italic font-medium text-ink">{t('sim.warning3Em')}</em>
              {t('sim.warning3b')}
            </p>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center gap-4 border-t border-line pt-8">
          <p className="text-center text-muted">{t('sim.resultsCta')}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link to="/pesquisar" className="btn-primary">
              {t('sim.resultsCtaSearch')}
            </Link>
            <button onClick={handleRestart} className="btn-secondary">
              {t('sim.resultsCtaRestart')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ─── Loading ────────────────────────────────────────────────────
  if (mutation.isPending) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-[40rem] flex-col items-center justify-center gap-4 px-6">
        <Spinner size="lg" />
        <p className="text-muted">{t('sim.loading')}</p>
      </div>
    )
  }

  // ─── Erro ───────────────────────────────────────────────────────
  if (mutation.isError) {
    return (
      <div className="mx-auto max-w-[40rem] px-6 py-16 text-center">
        <h1 className="font-serif text-2xl text-ink">{t('sim.errorTitle')}</h1>
        <p className="mt-3 text-muted">{t('sim.errorBody')}</p>
        <div className="mt-6">
          <Button onClick={handleRestart}>{t('sim.errorRetry')}</Button>
        </div>
      </div>
    )
  }

  // ─── Quiz ───────────────────────────────────────────────────────
  return (
    <div className="mx-auto max-w-[60rem] px-4 py-3 sm:px-6 sm:py-6 md:py-10 lg:px-8">
      <Breadcrumbs items={breadcrumbs} className="mb-3 sm:mb-6" />
      <div className="mx-auto max-w-[48rem]">
        <header className="relative isolate mb-5 overflow-hidden px-4 py-8 text-center sm:mb-6 sm:px-8 sm:py-10 md:mb-8">
          <img
            src="/97e66299-877e-4534-a96d-994c239bc11a.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover object-[center_18%] opacity-25 dark:opacity-20"
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-bg/35 via-bg/85 to-bg" />
          <p className="text-[11px] font-medium uppercase tracking-caps text-caramel-500">
            {t('sim.eyebrow')}
          </p>
          <h1 className="mt-2 font-serif text-xl leading-tight text-ink sm:text-2xl md:text-3xl">
            {t('sim.title')}
          </h1>
          <p className="mt-2 text-sm text-muted sm:mt-3 sm:text-base">
            {t('sim.intro', { count: totalSteps })}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted sm:mt-3">
            {t('sim.disclaimerShort')}
          </p>
        </header>

        <div>
          {/* Barra de progresso */}
          <div className="mb-4 sm:mb-6 md:mb-8">
            <div className="flex items-center justify-between text-xs text-muted">
              <span>{t('sim.progress', { current: stepIndex + 1, total: totalSteps })}</span>
              <span>{progress}%</span>
            </div>
            <div className="mt-2 h-1 w-full overflow-hidden bg-line">
              <div
                className="h-full bg-caramel-500 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <Card>
            <div>
              <h2
                id={`quiz-q-${stepIndex}`}
                className="font-serif text-lg leading-tight text-ink sm:text-xl md:text-2xl"
              >
                {t(currentStep.titleKey)}
              </h2>
              {currentStep.subtitleKey && (
                <p className="mt-2 text-sm text-muted">{t(currentStep.subtitleKey)}</p>
              )}

              {/* role="radiogroup" + role="radio" + aria-checked daoa a
              leitores de ecra a relacao entre as opcoes e a pergunta.
              Como avancamos automaticamente ao clicar, nao usamos
              <input type="radio"> nativo (que precisaria de submit
              separado). aria-labelledby aponta para o titulo da
              pergunta. Navegacao por setas e' feita pelo browser
              quando os elementos tem tabindex correcto. */}
              <div
                role="radiogroup"
                aria-labelledby={`quiz-q-${stepIndex}`}
                className="mt-4 flex flex-col gap-2 sm:mt-6 sm:gap-3"
                onKeyDown={(e) => {
                  // ARIA radiogroup keyboard pattern: setas movem foco entre
                  // opcoes (sem alterar a seleccao actual ate Enter/Space).
                  // Sem isto, o tabIndex={-1} das opcoes nao seleccionadas
                  // tornava-as inalcancaveis por teclado, contrariando a
                  // expectativa de utilizadores de teclado/AT.
                  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
                  e.preventDefault()
                  const buttons = Array.from(
                    e.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="radio"]'),
                  )
                  const active = document.activeElement as HTMLButtonElement | null
                  const currentIdx = active ? buttons.indexOf(active) : -1
                  const total = buttons.length
                  if (total === 0) return
                  const delta = e.key === 'ArrowDown' ? 1 : -1
                  const nextIdx = currentIdx === -1 ? 0 : (currentIdx + delta + total) % total
                  const target = buttons[nextIdx]
                  // Garantir que o foco e' alcancavel mesmo se tabIndex=-1.
                  target.tabIndex = 0
                  target.focus()
                }}
              >
                {currentStep.options.map((opt, idx) => {
                  const selected = answers[currentStep.field] === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={selected || (!answers[currentStep.field] && idx === 0) ? 0 : -1}
                      onClick={() => handleSelect(opt.value)}
                      className={`flex flex-col items-start gap-1 border px-4 py-3 text-left transition-colors ${
                        selected
                          ? 'border-caramel-500 bg-caramel-100/40'
                          : 'border-line hover:border-caramel-500'
                      }`}
                    >
                      <span className="text-sm font-medium text-ink">{t(opt.labelKey)}</span>
                      {opt.hintKey && <span className="text-xs text-muted">{t(opt.hintKey)}</span>}
                    </button>
                  )
                })}
              </div>

              {/* Affordance: ao escolher uma opcao avancamos automaticamente.
              O utilizador pode pensar que ficou bloqueado se quiser
              mudar — clarificamos aqui (so a partir da pergunta 2). */}
              {stepIndex > 0 && <p className="mt-4 text-xs text-subtle">{t('sim.backHint')}</p>}
            </div>
          </Card>

          <div className="mt-4 flex justify-between md:mt-6">
            <button
              type="button"
              onClick={handleBack}
              disabled={stepIndex === 0}
              className={`inline-flex items-center gap-1 border px-3 py-2 text-xs font-medium uppercase tracking-caps transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                stepIndex === 0
                  ? 'border-line text-muted'
                  : 'border-line text-ink hover:border-caramel-500 hover:text-caramel-500'
              }`}
              aria-label={t('sim.backAria')}
            >
              {t('sim.back')}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="text-[11px] font-medium uppercase tracking-caps text-muted hover:text-ink"
            >
              {t('sim.restart')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default SimuladorRacaPage

// ─── CTA: Comprar destaque nesta raça ──────────────────────────────
//
// Pequena chamada para criadores autenticados e VERIFIED. Para
// utilizadores anónimos / não-criadores não rendermos nada (silencioso).
// Click leva à área pessoal, tab "Destaque", com a raça pré-seleccionada
// via query param `?prefillBreedId=...` que o tab consome para abrir o
// modal de compra automaticamente.
//
// O fetch de `/breeders/me/profile` partilha cache com BreederTab e
// DashboardPage probe (mesma queryKey), portanto não acrescenta um
// request quando o utilizador já visitou a área pessoal.

interface SponsorThisBreedCTAProps {
  breedId: number
  breedNamePt: string
}

function SponsorThisBreedCTA({ breedId, breedNamePt }: SponsorThisBreedCTAProps) {
  const { t } = useLocale()
  const { user } = useAuth()

  const { data: breeder } = useQuery<{ id: number; status: string } | null>({
    queryKey: queryKeys.breeder.profile(),
    queryFn: () =>
      api
        .get('/breeders/me/profile')
        .then((r) => ({ id: r.data.id as number, status: r.data.status as string }))
        .catch(() => null),
    enabled: !!user,
    retry: false,
    staleTime: 60_000,
  })

  if (!user || breeder?.status !== 'VERIFIED') return null

  const href = `/area-pessoal?tab=destaque&prefillBreedId=${breedId}`
  return (
    <div className="mt-3 rounded-lg border border-dashed border-caramel-500/40 bg-caramel-500/10 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-caramel-500">
          {t('sim.sponsorLead')} <strong>{breedNamePt}</strong>
          {t('sim.sponsorTail')}
        </p>
        <Link to={href} className="btn-primary btn-sm">
          {t('sim.sponsorButton')}
        </Link>
      </div>
    </div>
  )
}
