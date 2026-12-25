import { useParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useQuery } from '@tanstack/react-query'
import { serviceLandingPath } from '@patacerta/shared'
import { api } from '../../lib/api'
import { queryKeys } from '../../lib/queryKeys'
import { usePageMeta } from '../../hooks/usePageMeta'
import { useLocale } from '../../i18n/LocaleContext'
import { HTML_LANG, localizePath } from '../../i18n/routes'
import { translate, type TranslationKey } from '../../i18n/dictionary'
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
const CATEGORY_BLURB_KEYS: Record<string, TranslationKey> = {
  passeio: 'landing.blurb.passeio',
  'pet-sitting': 'landing.blurb.pet-sitting',
  treino: 'landing.blurb.treino',
  tosquia: 'landing.blurb.tosquia',
  'pet-hotel': 'landing.blurb.pet-hotel',
  'visitas-diarias': 'landing.blurb.visitas-diarias',
}

export function buildCategoryBlurb(
  nameSlug: string,
  namePt: string,
  localName: string,
  locale: 'pt' | 'en' = 'pt',
): string {
  const key = CATEGORY_BLURB_KEYS[nameSlug]
  if (key) return translate(locale, key)
  return translate(locale, 'landing.blurb.generic', {
    category: namePt.toLowerCase(),
    place: localName,
  })
}

export function ServiceLandingPage() {
  const { t, locale } = useLocale()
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

  // SEO-07: nos pares homónimos (ex.: /servicos/treino/lisboa vs
  // /servicos/treino/lisboa/lisboa) o título e o H1 têm de distinguir
  // distrito de concelho — sem isto as duas páginas ficam duplicadas
  // aos olhos do Google e competem entre si.
  const locationLabel = landing
    ? landing.municipality
      ? t('landing.breadcrumbMunicipality', { place: localName })
      : t('landing.breadcrumbDistrict', { place: localName })
    : localName

  const breadcrumbs: BreadcrumbItem[] = landing
    ? [
        { name: t('breadcrumb.home'), path: '/' },
        { name: t('breadcrumb.services'), path: '/pesquisar?tipo=servicos' },
        {
          name: landing.category.namePt,
          path: `/pesquisar?tipo=servicos&categoryId=${landing.category.id}`,
        },
        { name: locationLabel, path: currentPath },
      ]
    : []
  const localizedBreadcrumbs = breadcrumbs.map((item) => ({
    ...item,
    path: localizePath(item.path, locale),
  }))

  const notFound = isError || (!isLoading && !landing)
  const isEmpty = !!landing && landing.total === 0

  // SEO-07: heading distingue distrito de concelho mesmo quando o nome
  // coincide (Lisboa distrito vs Lisboa concelho).
  const heading = landing
    ? t(landing.municipality ? 'landing.headingMunicipality' : 'landing.headingDistrict', {
        category: landing.category.namePt,
        place: localName,
      })
    : t('landing.defaultHeading')
  const blurb = landing
    ? buildCategoryBlurb(landing.category.nameSlug, landing.category.namePt, localName, locale)
    : ''

  const countSentence = landing
    ? landing.total === 0
      ? t('landing.countEmpty', { place: localName })
      : `${t(landing.total === 1 ? 'landing.countOne' : 'landing.countMany', {
          count: landing.total,
          place: localName,
        })}${
          landing.municipality
            ? t('landing.districtSuffix', { district: landing.district.namePt })
            : ''
        }.`
    : ''

  const searchPath = landing
    ? `/pesquisar?tipo=servicos&categoryId=${landing.category.id}&districtId=${landing.district.id}${
        landing.municipality ? `&municipalityId=${landing.municipality.id}` : ''
      }`
    : '/pesquisar?tipo=servicos'

  usePageMeta({
    title: notFound ? t('landing.metaNotFoundTitle') : heading,
    description: notFound
      ? t('landing.metaNotFoundDesc')
      : heading
        ? `${blurb} ${countSentence}`.replace(/\s+/g, ' ').trim().slice(0, 200)
        : undefined,
    canonicalPath: landing ? currentPath : undefined,
    noIndex: notFound || isLoading || isEmpty,
    jsonLd:
      landing && !notFound
        ? [
            breadcrumbListJsonLd(localizedBreadcrumbs, HTML_LANG[locale]),
            ...(landing.services.length > 0
              ? [
                  itemListJsonLd(
                    landing.services.map((s) => ({
                      path: localizePath(`/servicos/${s.slug ?? s.id}`, locale),
                      name: s.title,
                    })),
                    { name: heading, inLanguage: HTML_LANG[locale] },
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
        <h1 className="mt-4 text-2xl font-bold text-ink">{t('landing.metaNotFoundTitle')}</h1>
        <p className="mt-2 max-w-md text-muted">{t('landing.notFoundDesc')}</p>
        <Link to="/pesquisar?tipo=servicos" className="btn-primary mt-6 inline-block">
          {t('landing.backToSearch')}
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
            {t('landing.viewInSearch')}
          </Link>
          <Link
            to="/pesquisar?tipo=servicos"
            className="btn-secondary btn-sm"
            data-testid="back-to-search"
          >
            {t('landing.backToSearch')}
          </Link>
        </div>
      </div>

      {isEmpty ? (
        <div data-testid="landing-empty">
          <EmptyState
            titleAs="h2"
            title={t('landing.emptyTitle', {
              category: landing.category.namePt.toLowerCase(),
              place: localName,
            })}
            description={t('landing.emptyDesc')}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link to={searchPath} className="btn-primary">
                  {t('landing.searchElsewhere')}
                </Link>
                <Link to="/publicar/servico" className="btn-secondary">
                  {t('landing.offerServices')}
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
          {t('landing.showingPartial', {
            shown: landing.services.length,
            total: landing.total,
          })}{' '}
          <Link to={searchPath} className="text-caramel-600 hover:underline">
            {t('landing.viewAllInSearch')}
          </Link>
        </p>
      )}

      <div className="mt-10 grid gap-8 sm:grid-cols-2">
        {landing.otherLocations.length > 0 && (
          <section data-testid="other-locations" aria-labelledby="other-locations-title">
            <h2 id="other-locations-title" className="text-lg font-semibold text-ink">
              {t('landing.otherLocationsTitle', { category: landing.category.namePt })}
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
              {t('landing.otherCategoriesTitle', { place: localName })}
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
