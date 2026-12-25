import { lazy, Suspense, useCallback, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { Skeleton } from '../../components/ui/Skeleton'
import { usePageMeta } from '../../hooks/usePageMeta'
import { breadcrumbListJsonLd } from '../../lib/jsonld'
import { searchCanonicalPath } from '../../lib/seo'
import { useServiceCategories } from '../../lib/useLookups'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'
import { useLocale } from '../../i18n/LocaleContext'
import { HTML_LANG, localizePath } from '../../i18n/routes'

// As views são lazy-loaded para que quem entra em /pesquisar só
// descarregue o código das vistas que efectivamente abre. Em
// particular, as MapViews trazem react-leaflet/leaflet (~50 kB
// gzip) que ficam fora do bundle inicial até o utilizador clicar
// em "Mapa".
const BreedersListView = lazy(() =>
  import('./BreedersListView').then((m) => ({ default: m.BreedersListView })),
)
const ServicesListView = lazy(() =>
  import('./ServicesListView').then((m) => ({ default: m.ServicesListView })),
)
const BreedersMapView = lazy(() =>
  import('./BreedersMapView').then((m) => ({ default: m.BreedersMapView })),
)
const ServicesMapView = lazy(() =>
  import('./ServicesMapView').then((m) => ({ default: m.ServicesMapView })),
)

function ViewFallback() {
  const { t } = useLocale()
  return (
    <div className="py-4 sm:py-6" aria-busy="true" aria-label={t('common.loadingResults')}>
      {/* Filtros stripe */}
      <div className="mb-4 flex flex-wrap gap-2 sm:mb-6">
        <Skeleton height="h-10" width="w-40" rounded="rounded-md" />
        <Skeleton height="h-10" width="w-32" rounded="rounded-md" />
        <Skeleton height="h-10" width="w-32" rounded="rounded-md" />
        <Skeleton height="h-10" width="w-24" rounded="rounded-md" />
      </div>
      {/* Contador */}
      <Skeleton height="h-4" width="w-40" className="mb-4" />
      {/* Grelha de cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="card overflow-hidden">
            <Skeleton className="aspect-[4/3] w-full" animate={false} />
            <div className="card-body space-y-2">
              <Skeleton height="h-5" width="w-3/4" animate={false} />
              <Skeleton height="h-4" width="w-1/2" animate={false} />
              <Skeleton height="h-3" width="w-2/3" animate={false} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

type PesquisarTipo = 'criadores' | 'servicos'
type PesquisarVista = 'lista' | 'mapa'

export function PesquisarPage() {
  const { t, locale } = useLocale()
  const [searchParams, setSearchParams] = useSearchParams()

  // react-router-dom v6 nao memoriza a referencia de `setSearchParams`
  // entre renders deste componente. Como passamos esta funcao como prop
  // para as views lazy (BreedersListView, ServicesListView, ...), cada
  // re-render aqui invalida memos e dispara useEffects nas filhas que
  // dependem de `setSearchParams` nas deps. Memoizamos uma vez para
  // que a identidade permaneca estavel mesmo quando o componente
  // re-renderiza por mudancas de query.
  const stableSetSearchParams = useCallback(
    (params: URLSearchParams) => setSearchParams(params),
    [setSearchParams],
  )

  const tipo: PesquisarTipo = searchParams.get('tipo') === 'servicos' ? 'servicos' : 'criadores'
  const vista: PesquisarVista = searchParams.get('vista') === 'mapa' ? 'mapa' : 'lista'

  // Links de categoria (homepage, página de detalhe) chegam como slug
  // (`?categoria=pet-hotel`), mas o filtro das vistas trabalha com o id
  // numérico (`?categoryId=9`). Traduzimos o slug assim que o catálogo
  // carrega e reescrevemos a URL (replace, sem entrada extra no histórico).
  const { data: categories = [] } = useServiceCategories()
  useEffect(() => {
    if (tipo !== 'servicos') return
    const slug = searchParams.get('categoria')
    if (!slug || searchParams.get('categoryId') || categories.length === 0) return
    const match = categories.find((c) => c.nameSlug === slug)
    if (!match) return
    const params = new URLSearchParams(searchParams)
    params.delete('categoria')
    params.set('categoryId', String(match.id))
    setSearchParams(params, { replace: true })
  }, [tipo, searchParams, categories, setSearchParams])

  // SEO-06: o canónico é o path base da vista (`/pesquisar` para criadores,
  // `/pesquisar?tipo=servicos` para serviços) — os restantes query params
  // (filtros, paginação, vista) são descartados. Ver docs/SEO.md.
  // Breadcrumb partilhada visual + schema.
  const breadcrumbs: BreadcrumbItem[] =
    tipo === 'servicos'
      ? [
          { name: t('breadcrumb.home'), path: '/' },
          { name: t('breadcrumb.services'), path: '/pesquisar?tipo=servicos' },
        ]
      : [
          { name: t('breadcrumb.home'), path: '/' },
          { name: t('breadcrumb.breeders'), path: '/pesquisar' },
        ]
  // Schema aponta para os URLs do idioma activo; o visual usa `Link`
  // (LocalizedLink) com os paths canónicos PT.
  const localizedBreadcrumbs = breadcrumbs.map((item) => ({
    ...item,
    path: localizePath(item.path, locale),
  }))
  // SEO-06: o canónico distingue as DUAS vistas de produto. A vista de
  // serviços (`/pesquisar?tipo=servicos`, `/en/search?tipo=servicos`) é
  // indexável e está na sitemap, com canónico próprio. Todos os restantes
  // filtros (`raca`, `distrito`, `preco`, `vista`, `page`, …) continuam a
  // canonicalizar para o path base da vista (sem query) — ver docs/SEO.md.
  usePageMeta({
    title:
      tipo === 'servicos' ? t('searchPage.metaTitleServices') : t('searchPage.metaTitleBreeders'),
    description:
      tipo === 'servicos' ? t('searchPage.metaDescServices') : t('searchPage.metaDescBreeders'),
    canonicalPath: searchCanonicalPath(tipo === 'servicos' ? 'servicos' : 'criadores'),
    jsonLd: breadcrumbListJsonLd(localizedBreadcrumbs, HTML_LANG[locale]),
  })

  function setTipo(next: PesquisarTipo) {
    const params = new URLSearchParams(searchParams)
    if (next === 'criadores') params.delete('tipo')
    else params.set('tipo', next)
    // Reset paginação e filtros específicos do outro tipo
    params.delete('page')
    if (next === 'servicos') {
      params.delete('speciesId')
    } else {
      params.delete('categoryId')
      params.delete('categoria')
      params.delete('priceMin')
      params.delete('priceMax')
      params.delete('municipalityId')
      params.delete('sort')
      params.delete('radiusKm')
    }
    setSearchParams(params)
  }

  function setVista(next: PesquisarVista) {
    const params = new URLSearchParams(searchParams)
    if (next === 'lista') params.delete('vista')
    else params.set('vista', next)
    // Reset paginação ao mudar de vista (mapa não pagina)
    params.delete('page')
    setSearchParams(params)
  }

  return (
    <div className="page-container">
      <Breadcrumbs items={breadcrumbs} className="mb-4" />
      <div className="page-header">
        <h1 className="page-title">{t('searchPage.title')}</h1>
        <p className="page-subtitle">{t('searchPage.subtitle')}</p>
      </div>

      {/* Barra de controlos: tipo (esquerda) + vista (direita) */}
      <div className="mt-4 flex flex-col gap-3 border-b border-line sm:flex-row sm:items-end sm:justify-between">
        <nav className="-mb-px flex gap-6" aria-label={t('search.typeLabel')}>
          <button
            type="button"
            onClick={() => setTipo('criadores')}
            className={`border-b-2 px-1 py-3 text-sm font-medium transition-colors ${
              tipo === 'criadores'
                ? 'border-caramel-600 text-caramel-700 dark:text-caramel-300'
                : 'border-transparent text-muted hover:border-line hover:text-ink'
            }`}
            aria-current={tipo === 'criadores' ? 'page' : undefined}
          >
            {t('search.typeBreeders')}
          </button>
          <button
            type="button"
            onClick={() => setTipo('servicos')}
            className={`border-b-2 px-1 py-3 text-sm font-medium transition-colors ${
              tipo === 'servicos'
                ? 'border-caramel-600 text-caramel-700 dark:text-caramel-300'
                : 'border-transparent text-muted hover:border-line hover:text-ink'
            }`}
            aria-current={tipo === 'servicos' ? 'page' : undefined}
          >
            {t('search.typeServices')}
          </button>
        </nav>

        <div
          className="mb-2 inline-flex rounded-lg border border-line bg-surface p-0.5"
          role="tablist"
          aria-label={t('searchPage.viewLabel')}
        >
          <button
            type="button"
            onClick={() => setVista('lista')}
            role="tab"
            aria-selected={vista === 'lista'}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              vista === 'lista'
                ? 'bg-caramel-100 text-caramel-700 dark:bg-caramel-900 dark:text-caramel-200'
                : 'text-muted hover:text-ink'
            }`}
          >
            <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20" aria-hidden>
              <path
                fillRule="evenodd"
                d="M2 4.75A.75.75 0 012.75 4h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 4.75zM2 10a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 10zm0 5.25a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75a.75.75 0 01-.75-.75z"
                clipRule="evenodd"
              />
            </svg>
            {t('searchPage.viewList')}
          </button>
          <button
            type="button"
            onClick={() => setVista('mapa')}
            role="tab"
            aria-selected={vista === 'mapa'}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              vista === 'mapa'
                ? 'bg-caramel-100 text-caramel-700 dark:bg-caramel-900 dark:text-caramel-200'
                : 'text-muted hover:text-ink'
            }`}
          >
            <svg
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
              aria-hidden
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
              />
            </svg>
            {t('searchPage.viewMap')}
          </button>
        </div>
      </div>

      <Suspense fallback={<ViewFallback />}>
        {tipo === 'criadores' && vista === 'lista' && (
          <BreedersListView searchParams={searchParams} setSearchParams={stableSetSearchParams} />
        )}
        {tipo === 'criadores' && vista === 'mapa' && (
          <BreedersMapView searchParams={searchParams} setSearchParams={stableSetSearchParams} />
        )}
        {tipo === 'servicos' && vista === 'lista' && (
          <ServicesListView searchParams={searchParams} setSearchParams={stableSetSearchParams} />
        )}
        {tipo === 'servicos' && vista === 'mapa' && (
          <ServicesMapView searchParams={searchParams} setSearchParams={stableSetSearchParams} />
        )}
      </Suspense>

      <CrossPromoBanner currentTipo={tipo} />
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────
// Cross-promotion banner — sugere a outra vertical no rodape
// ─────────────────────────────────────────────────────────────────────

function CrossPromoBanner({ currentTipo }: { currentTipo: PesquisarTipo }) {
  const { t } = useLocale()
  const isCriadores = currentTipo === 'criadores'
  const eyebrow = isCriadores
    ? t('searchPage.promoToServicesEyebrow')
    : t('searchPage.promoToBreedersEyebrow')
  const title = isCriadores
    ? t('searchPage.promoToServicesTitle')
    : t('searchPage.promoToBreedersTitle')
  const description = isCriadores
    ? t('searchPage.promoToServicesDesc')
    : t('searchPage.promoToBreedersDesc')
  const linkTo = isCriadores ? '/pesquisar?tipo=servicos' : '/pesquisar'
  const linkLabel = isCriadores
    ? t('searchPage.promoToServicesCta')
    : t('searchPage.promoToBreedersCta')

  return (
    <section className="mt-10 border-t border-line pt-8 sm:mt-12 sm:pt-10">
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow mb-3">{eyebrow}</p>
          <h2 className="font-serif text-2xl text-ink">{title}</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">{description}</p>
        </div>
        <Link to={linkTo} className="btn-secondary shrink-0">
          {linkLabel} →
        </Link>
      </div>
    </section>
  )
}
