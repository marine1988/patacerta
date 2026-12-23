import { useParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useQuery } from '@tanstack/react-query'
import { serviceLandingPath } from '@patacerta/shared'
import { api } from '../../lib/api'
import { queryKeys } from '../../lib/queryKeys'
import { usePageMeta } from '../../hooks/usePageMeta'
import { breadcrumbListJsonLd, itemListJsonLd } from '../../lib/jsonld'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'
import {
  ServiceCard,
  ServiceCardSkeleton,
  type ServiceCardData,
} from '../../components/shared/ServiceCard'
import { EmptyState } from '../../components/ui/EmptyState'
import { Spinner } from '../../components/ui/Spinner'

interface LandingLocation {
  name: string
  districtSlug: string
  municipalitySlug: string | null
  count: number
}

interface LandingCategory {
  nameSlug: string
  namePt: string
  count: number
}

interface ServiceLanding {
  category: { id: number; nameSlug: string; namePt: string }
  district: { id: number; namePt: string; slug: string }
  municipality: { id: number; namePt: string; slug: string } | null
  services: ServiceCardData[]
  total: number
  otherLocations: LandingLocation[]
  otherCategories: LandingCategory[]
}

/**
 * Template determinístico por categoria: uma landing de Lisboa e outra de
 * Braga partilham o mesmo texto-base (com o local interpolado na página),
 * sem parágrafos duplicados palavra a palavra entre categorias.
 */
const CATEGORY_BLURBS: Record<string, string> = {
  passeio:
    'Encontre passeadores de cães que oferecem passeios diários, pontuais ou em grupo. Compare preços, avaliações e disponibilidade perto de ti.',
  'pet-sitting':
    'Prestadores de pet sitting que cuidam do teu cão em casa própria ou na tua casa. Compare preços, avaliações e disponibilidade na tua zona.',
  treino:
    'Treinadores e especialistas em comportamento canino com treino por reforço positivo. Encontre o apoio certo para o teu cão perto de ti.',
  tosquia:
    'Serviços de tosquia e grooming para cães, com banho, corte e cuidados de higiene. Compare preços e avaliações na tua zona.',
  'pet-hotel':
    'Pet hotels e hospedagem para cães, com estadia e cuidados diários. Compare preços, avaliações e condições na tua zona.',
  'visitas-diarias':
    'Serviços de visitas diárias ao teu cão, com alimentação, passeio e companhia. Compare preços e avaliações na tua zona.',
}

export function buildCategoryBlurb(nameSlug: string, namePt: string, localName: string): string {
  return (
    CATEGORY_BLURBS[nameSlug] ??
    `Encontre serviços de ${namePt.toLowerCase()} para cães em ${localName}. Compare preços, avaliações e disponibilidade perto de ti.`
  )
}

export function ServiceLandingPage() {
  const {
    categoria = '',
    distrito = '',
    municipio,
  } = useParams<{
    categoria: string
    distrito: string
    municipio?: string
  }>()

  const apiPath = municipio
    ? `/services/landings/${encodeURIComponent(categoria)}/${encodeURIComponent(distrito)}/${encodeURIComponent(municipio)}`
    : `/services/landings/${encodeURIComponent(categoria)}/${encodeURIComponent(distrito)}`

  const {
    data: landing,
    isLoading,
    isError,
  } = useQuery<ServiceLanding>({
    queryKey: queryKeys.services.landing(categoria, distrito, municipio ?? null),
    queryFn: () => api.get(apiPath).then((r) => r.data),
    enabled: !!categoria && !!distrito,
    retry: false,
  })

  const localName = landing
    ? landing.municipality
      ? landing.municipality.namePt
      : landing.district.namePt
    : ''
  const currentPath = landing
    ? serviceLandingPath(
        landing.category.nameSlug,
        landing.district.slug,
        landing.municipality?.slug ?? null,
      )
    : ''

  const breadcrumbs: BreadcrumbItem[] = landing
    ? [
        { name: 'Início', path: '/' },
        { name: 'Serviços', path: '/pesquisar?tipo=servicos' },
        {
          name: landing.category.namePt,
          path: `/pesquisar?tipo=servicos&categoryId=${landing.category.id}`,
        },
        { name: localName, path: currentPath },
      ]
    : []

  const notFound = isError || (!isLoading && !landing)
  const isEmpty = !!landing && landing.total === 0

  const heading = landing ? `${landing.category.namePt} em ${localName}` : 'Serviços para cães'
  const blurb = landing
    ? buildCategoryBlurb(landing.category.nameSlug, landing.category.namePt, localName)
    : ''

  const countSentence = landing
    ? landing.total === 0
      ? `Ainda não há serviços registados em ${localName}.`
      : `${landing.total} ${landing.total === 1 ? 'serviço activo' : 'serviços activos'} em ${localName}${
          landing.municipality ? `, distrito de ${landing.district.namePt}` : ''
        }.`
    : ''

  const searchPath = landing
    ? `/pesquisar?tipo=servicos&categoryId=${landing.category.id}&districtId=${landing.district.id}${
        landing.municipality ? `&municipalityId=${landing.municipality.id}` : ''
      }`
    : '/pesquisar?tipo=servicos'

  usePageMeta({
    title: notFound ? 'Página não encontrada' : heading,
    description: notFound
      ? 'A página que procura não existe ou foi removida.'
      : heading
        ? `${blurb} ${countSentence}`.replace(/\s+/g, ' ').trim().slice(0, 200)
        : undefined,
    canonicalPath: landing ? currentPath : undefined,
    noIndex: notFound || isLoading || isEmpty,
    jsonLd:
      landing && !notFound
        ? [
            breadcrumbListJsonLd(breadcrumbs),
            ...(landing.services.length > 0
              ? [
                  itemListJsonLd(
                    landing.services.map((s) => ({
                      path: `/servicos/${s.slug ?? s.id}`,
                      name: s.title,
                    })),
                    { name: heading },
                  ),
                ]
              : []),
          ]
        : undefined,
  })

  // ── 404 (categoria/local desconhecidos) ─────────────────────────────
  if (notFound) {
    return (
      <div
        className="page-container flex min-h-[50vh] flex-col items-center justify-center text-center"
        data-testid="service-landing-not-found"
      >
        <p className="text-6xl font-bold text-caramel-600">404</p>
        <h1 className="mt-4 text-2xl font-bold text-ink">Página não encontrada</h1>
        <p className="mt-2 max-w-md text-muted">
          Esta categoria ou localização não existe. Pode pesquisar todos os serviços disponíveis.
        </p>
        <Link to="/pesquisar?tipo=servicos" className="btn-primary mt-6 inline-block">
          Voltar a Pesquisar
        </Link>
      </div>
    )
  }

  if (isLoading || !landing) {
    return (
      <div className="page-container" data-testid="service-landing" aria-busy="true">
        <div className="mb-6 h-4 w-64 animate-pulse rounded bg-gray-200" />
        <div className="mb-3 h-9 w-2/3 max-w-xl animate-pulse rounded bg-gray-200" />
        <div className="mb-6 h-4 w-full max-w-2xl animate-pulse rounded bg-gray-200" />
        <div className="my-8 flex justify-center">
          <Spinner size="lg" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <ServiceCardSkeleton key={i} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="page-container" data-testid="service-landing">
      <Breadcrumbs items={breadcrumbs} className="mb-4" />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-ink sm:text-3xl" data-testid="landing-title">
            {heading}
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-muted sm:text-base">{blurb}</p>
          <p className="mt-1 max-w-3xl text-sm text-muted">{countSentence}</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:shrink-0">
          <Link to={searchPath} className="btn-secondary btn-sm" data-testid="landing-search-link">
            Ver na pesquisa
          </Link>
          <Link
            to="/pesquisar?tipo=servicos"
            className="btn-secondary btn-sm"
            data-testid="back-to-search"
          >
            Voltar a Pesquisar
          </Link>
        </div>
      </div>

      {isEmpty ? (
        <div data-testid="landing-empty">
          <EmptyState
            titleAs="h2"
            title={`Ainda não há ${landing.category.namePt.toLowerCase()} em ${localName}`}
            description="Pode pesquisar noutro local ou ser o primeiro a oferecer este serviço nesta zona."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to={searchPath} className="btn-primary">
                  Pesquisar noutro local
                </Link>
                <Link to="/publicar/servico" className="btn-secondary">
                  Oferecer serviços
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <div
          className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3"
          data-testid="landing-services"
        >
          {landing.services.map((s) => (
            <div key={s.id} data-testid="service-landing-card">
              <ServiceCard {...s} />
            </div>
          ))}
        </div>
      )}

      {landing.total > landing.services.length && (
        <p className="mt-4 text-center text-sm text-muted">
          A mostrar {landing.services.length} de {landing.total} serviços.{' '}
          <Link to={searchPath} className="text-caramel-600 hover:underline">
            Ver todos na pesquisa
          </Link>
        </p>
      )}

      <div className="mt-10 grid gap-8 sm:grid-cols-2">
        {landing.otherLocations.length > 0 && (
          <section data-testid="other-locations" aria-labelledby="other-locations-title">
            <h2 id="other-locations-title" className="text-lg font-semibold text-ink">
              {landing.category.namePt} noutras localizações
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {landing.otherLocations.map((loc) => (
                <li key={`${loc.districtSlug}-${loc.municipalitySlug ?? ''}`}>
                  <Link
                    to={serviceLandingPath(
                      landing.category.nameSlug,
                      loc.districtSlug,
                      loc.municipalitySlug,
                    )}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink transition-colors hover:border-caramel-400 hover:text-caramel-700"
                  >
                    {loc.name}
                    <span className="text-xs text-muted">({loc.count})</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {landing.otherCategories.length > 0 && (
          <section data-testid="other-categories" aria-labelledby="other-categories-title">
            <h2 id="other-categories-title" className="text-lg font-semibold text-ink">
              Outras categorias em {localName}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {landing.otherCategories.map((cat) => (
                <li key={cat.nameSlug}>
                  <Link
                    to={serviceLandingPath(
                      cat.nameSlug,
                      landing.district.slug,
                      landing.municipality?.slug ?? null,
                    )}
                    className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-sm text-ink transition-colors hover:border-caramel-400 hover:text-caramel-700"
                  >
                    {cat.namePt}
                    <span className="text-xs text-muted">({cat.count})</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
