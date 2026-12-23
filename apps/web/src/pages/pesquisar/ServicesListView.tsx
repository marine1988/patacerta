import { useEffect, useMemo, type FormEvent } from 'react'
import { Link } from '../../i18n/LocalizedLink'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import {
  ServiceCard,
  ServiceCardSkeleton,
  type ServiceCardData,
} from '../../components/shared/ServiceCard'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { useGeolocation } from '../../hooks/useGeolocation'
import { useItemListJsonLd } from '../../hooks/useItemListJsonLd'
import type { MunicipalityOption } from '../../lib/lookups'
import { useDistricts, useServiceCategories } from '../../lib/useLookups'
import {
  serviceAmenityOptions,
  serviceLanguageOptions,
  serviceOfferedOptions,
} from '../../lib/serviceProfile'
import { useLocale } from '../../i18n/LocaleContext'

interface ServicesPaginatedResponse {
  data: ServiceCardData[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

interface Props {
  searchParams: URLSearchParams
  setSearchParams: (params: URLSearchParams) => void
}

export function ServicesListView({ searchParams, setSearchParams }: Props) {
  const { t, locale } = useLocale()
  const categoryId = searchParams.get('categoryId') || ''
  const districtId = searchParams.get('districtId') || ''
  const municipalityId = searchParams.get('municipalityId') || ''
  const query = searchParams.get('query') || ''
  const priceMin = searchParams.get('priceMin') || ''
  const priceMax = searchParams.get('priceMax') || ''
  const sort =
    (searchParams.get('sort') as 'recent' | 'price_asc' | 'price_desc' | 'distance') || 'recent'
  const radiusKm = searchParams.get('radiusKm') || ''
  // Perfil do serviço (allowlists partilhadas) — filtros por código.
  const language = searchParams.get('language') || ''
  const amenity = searchParams.get('amenity') || ''
  const offered = searchParams.get('offered') || ''

  const geo = useGeolocation()

  // Tamanho da "página" lógica do botão "Carregar mais".
  const PAGE_SIZE = 12
  // Máximo de itens carregados numa única vista (limite do backend).
  const MAX_LIMIT = 120
  // O ?page=N na URL persiste o número de páginas que o utilizador
  // já carregou. Ao recarregar a página ou usar back/forward,
  // pedimos `page=1, limit=N*PAGE_SIZE` num único request para
  // repor o estado visível.
  const pageFromUrl = Math.max(
    1,
    Math.min(Math.floor(MAX_LIMIT / PAGE_SIZE), Number(searchParams.get('page')) || 1),
  )
  const limit = Math.min(MAX_LIMIT, pageFromUrl * PAGE_SIZE)

  const filtersKey = useMemo(
    () =>
      JSON.stringify({
        categoryId,
        districtId,
        municipalityId,
        query,
        priceMin,
        priceMax,
        sort,
        radiusKm,
        language,
        amenity,
        offered,
        lat: geo.coords ? Math.round(geo.coords.lat * 1000) / 1000 : null,
        lng: geo.coords ? Math.round(geo.coords.lng * 1000) / 1000 : null,
      }),
    [
      categoryId,
      districtId,
      municipalityId,
      query,
      priceMin,
      priceMax,
      sort,
      radiusKm,
      language,
      amenity,
      offered,
      geo.coords,
    ],
  )

  // Ao mudar de filtros, voltamos sempre à página 1 (limpa `?page=` se existir).
  useEffect(() => {
    if (searchParams.get('page') && Number(searchParams.get('page')) !== 1) {
      const next = new URLSearchParams(searchParams)
      next.delete('page')
      setSearchParams(next)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersKey])

  const { data: categories = [] } = useServiceCategories()

  const { data: districts = [] } = useDistricts()

  const { data: municipalities = [] } = useQuery<MunicipalityOption[]>({
    queryKey: ['municipalities', districtId],
    queryFn: () =>
      api.get(`/search/districts/${districtId}/municipalities`).then((r) =>
        (r.data as Array<{ id: number; name?: string; namePt?: string }>).map((m) => ({
          id: m.id,
          namePt: m.namePt ?? m.name ?? '',
        })),
      ),
    enabled: !!districtId,
  })

  const radiusActive = !!geo.coords && !!radiusKm && Number(radiusKm) > 0
  const effectiveSort: typeof sort = !radiusActive && sort === 'distance' ? 'recent' : sort

  /**
   * Converte um valor textual de preço (€) para cêntimos inteiros.
   * Devolve `undefined` para vazios, NaN, negativos ou não-finitos —
   * evita enviar `priceMin=NaN` que faz o backend 400.
   */
  function priceParamToCents(raw: string): number | undefined {
    if (!raw) return undefined
    const n = Number(raw.replace(',', '.'))
    if (!Number.isFinite(n) || n < 0) return undefined
    return Math.round(n * 100)
  }

  const priceMinValid = priceMin === '' || priceParamToCents(priceMin) !== undefined
  const priceMaxValid = priceMax === '' || priceParamToCents(priceMax) !== undefined
  const priceRangeValid = (() => {
    const mn = priceParamToCents(priceMin)
    const mx = priceParamToCents(priceMax)
    if (mn !== undefined && mx !== undefined && mn > mx) return false
    return true
  })()
  const filtersValid = priceMinValid && priceMaxValid && priceRangeValid

  const { data, isLoading, isFetching, isError, refetch } = useQuery<ServicesPaginatedResponse>({
    queryKey: ['services', filtersKey, limit],
    queryFn: () =>
      api
        .get('/services', {
          params: {
            categoryId: categoryId || undefined,
            districtId: districtId || undefined,
            municipalityId: municipalityId || undefined,
            q: query || undefined,
            priceMin: priceParamToCents(priceMin),
            priceMax: priceParamToCents(priceMax),
            language: language || undefined,
            amenity: amenity || undefined,
            offered: offered || undefined,
            lat: radiusActive ? geo.coords!.lat : undefined,
            lng: radiusActive ? geo.coords!.lng : undefined,
            radiusKm: radiusActive ? Number(radiusKm) : undefined,
            sort: effectiveSort,
            page: 1,
            limit,
          },
        })
        .then((r) => r.data),
    enabled: filtersValid,
  })

  const meta = data?.meta
  const accumulated = data?.data ?? []
  const hasMore = !!meta && accumulated.length < meta.total && limit < MAX_LIMIT

  function loadMore() {
    const next = new URLSearchParams(searchParams)
    next.set('page', String(pageFromUrl + 1))
    setSearchParams(next)
  }

  // ItemList JSON-LD: apenas a primeira página (carregada inicialmente).
  // O "carregar mais" não traz benefício SEO acrescido para os crawlers.
  const firstPageServices = accumulated.slice(0, PAGE_SIZE)
  useItemListJsonLd(
    firstPageServices.map((s) => ({
      path: `/servicos/${s.slug ?? s.id}`,
      name: s.title,
    })),
    t('services.jsonLdListName'),
  )

  function updateFilter(updates: Record<string, string>) {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    next.delete('page')
    setSearchParams(next)
  }

  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const q = String(form.get('query') || '').trim()
    const pMin = String(form.get('priceMin') || '').trim()
    const pMax = String(form.get('priceMax') || '').trim()
    updateFilter({ query: q, priceMin: pMin, priceMax: pMax })
  }

  function clearFilters() {
    const next = new URLSearchParams()
    next.set('tipo', 'servicos')
    setSearchParams(next)
    geo.clear()
  }

  function handleUseLocation() {
    if (geo.coords) {
      geo.clear()
      const next = new URLSearchParams(searchParams)
      next.delete('radiusKm')
      if (sort === 'distance') next.set('sort', 'recent')
      next.delete('page')
      setSearchParams(next)
      return
    }
    geo.request()
  }

  useEffect(() => {
    if (geo.coords && !radiusKm) {
      const next = new URLSearchParams(searchParams)
      next.set('radiusKm', '25')
      next.delete('page')
      setSearchParams(next)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo.coords])

  const hasFilters = Boolean(
    categoryId ||
    districtId ||
    municipalityId ||
    query ||
    priceMin ||
    priceMax ||
    radiusKm ||
    language ||
    amenity ||
    offered ||
    geo.coords,
  )

  const showInitialSkeleton = isLoading && accumulated.length === 0

  return (
    <>
      <div className="mt-4 rounded-xl border border-line bg-surface p-3 text-ink shadow-sm sm:mt-6 sm:p-4">
        <form onSubmit={handleSearchSubmit} className="space-y-2 sm:space-y-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                {t('services.searchLabel')}
              </label>
              <Input
                name="query"
                defaultValue={query}
                placeholder={t('services.searchPlaceholder')}
              />
            </div>
            <div className="md:w-56">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                {t('services.category')}
              </label>
              <Select
                aria-label={t('services.category')}
                value={categoryId}
                onChange={(e) => updateFilter({ categoryId: e.target.value })}
                options={[
                  { value: '', label: t('common.allF') },
                  ...categories.map((c) => ({ value: String(c.id), label: c.namePt })),
                ]}
              />
            </div>
            <div className="md:w-48">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                {t('services.sort')}
              </label>
              <Select
                aria-label={t('services.sort')}
                value={sort}
                onChange={(e) => updateFilter({ sort: e.target.value })}
                options={[
                  { value: 'recent', label: t('services.sortRecent') },
                  { value: 'price_asc', label: t('services.sortPriceAsc') },
                  { value: 'price_desc', label: t('services.sortPriceDesc') },
                  ...(geo.coords && radiusKm
                    ? [{ value: 'distance', label: t('services.sortDistance') }]
                    : []),
                ]}
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="md:w-56">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                {t('services.district')}
              </label>
              <Select
                aria-label={t('services.district')}
                value={districtId}
                onChange={(e) => updateFilter({ districtId: e.target.value, municipalityId: '' })}
                options={[
                  { value: '', label: t('common.allM') },
                  ...districts.map((d) => ({ value: String(d.id), label: d.namePt })),
                ]}
              />
            </div>
            <div className="md:w-56">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                {t('services.municipality')}
              </label>
              <Select
                aria-label={t('services.municipality')}
                value={municipalityId}
                onChange={(e) => updateFilter({ municipalityId: e.target.value })}
                disabled={!districtId}
                options={[
                  { value: '', label: t('common.allM') },
                  ...municipalities.map((m) => ({ value: String(m.id), label: m.namePt })),
                ]}
              />
            </div>
            <div className="md:w-32">
              <label
                htmlFor="services-price-min"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                {t('services.priceMin')}
              </label>
              <Input
                id="services-price-min"
                name="priceMin"
                defaultValue={priceMin}
                placeholder="0"
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
              />
            </div>
            <div className="md:w-32">
              <label
                htmlFor="services-price-max"
                className="mb-1 block text-xs font-medium text-gray-700"
              >
                {t('services.priceMax')}
              </label>
              <Input
                id="services-price-max"
                name="priceMax"
                defaultValue={priceMax}
                placeholder="∞"
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" variant="primary">
                {t('services.apply')}
              </Button>
              {hasFilters && (
                <Button type="button" variant="secondary" onClick={clearFilters}>
                  {t('common.clear')}
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-3 md:flex-row md:items-end">
            <div className="md:w-44">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                {t('services.language')}
              </label>
              <Select
                aria-label={t('services.language')}
                value={language}
                onChange={(e) => updateFilter({ language: e.target.value })}
                options={[
                  { value: '', label: t('common.allM') },
                  ...serviceLanguageOptions(locale),
                ]}
              />
            </div>
            <div className="md:w-56">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                {t('services.amenity')}
              </label>
              <Select
                aria-label={t('services.amenity')}
                value={amenity}
                onChange={(e) => updateFilter({ amenity: e.target.value })}
                options={[{ value: '', label: t('common.allF') }, ...serviceAmenityOptions(locale)]}
              />
            </div>
            <div className="md:w-60">
              <label className="mb-1 block text-xs font-medium text-gray-700">
                {t('services.offered')}
              </label>
              <Select
                aria-label={t('services.offered')}
                value={offered}
                onChange={(e) => updateFilter({ offered: e.target.value })}
                options={[{ value: '', label: t('common.allM') }, ...serviceOfferedOptions(locale)]}
              />
            </div>
          </div>

          {!filtersValid && (
            <p className="text-sm text-red-600">
              {!priceMinValid || !priceMaxValid
                ? t('services.invalidPrice')
                : t('services.invalidRange')}
            </p>
          )}

          <div className="flex flex-col gap-3 border-t border-gray-100 pt-3 md:flex-row md:items-end">
            <div className="flex-1">
              <Button
                type="button"
                variant={geo.coords ? 'primary' : 'secondary'}
                onClick={handleUseLocation}
                loading={geo.loading}
              >
                {geo.coords ? t('services.usingLocation') : t('services.useLocation')}
              </Button>
              {geo.error && <p className="mt-1 text-xs text-red-600">{geo.error}</p>}
              {!geo.coords && !geo.error && (
                <p className="mt-1 text-xs text-gray-500">{t('services.locationHint')}</p>
              )}
            </div>
            {geo.coords && (
              <div className="md:w-48">
                <label className="mb-1 block text-xs font-medium text-gray-700">
                  {t('services.radius')}
                </label>
                <Select
                  aria-label={t('services.radiusAria')}
                  value={radiusKm || '25'}
                  onChange={(e) => updateFilter({ radiusKm: e.target.value })}
                  options={[
                    { value: '5', label: '5 km' },
                    { value: '10', label: '10 km' },
                    { value: '25', label: '25 km' },
                    { value: '50', label: '50 km' },
                    { value: '100', label: '100 km' },
                  ]}
                />
              </div>
            )}
          </div>
        </form>
      </div>

      <div className="mt-4 flex items-center justify-between sm:mt-6">
        <div className="text-sm text-gray-600">
          {meta ? (
            <p>
              <span className="font-semibold text-gray-900">{meta.total}</span>{' '}
              {t(meta.total === 1 ? 'services.countOne' : 'services.countMany')}
            </p>
          ) : (
            <Skeleton height="h-4" width="w-40" />
          )}
        </div>
      </div>

      {showInitialSkeleton ? (
        <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <ServiceCardSkeleton key={i} />
          ))}
        </div>
      ) : isError && accumulated.length === 0 ? (
        <EmptyState
          title={t('services.errorTitle')}
          description={t('services.errorDesc')}
          action={
            <Button variant="primary" onClick={() => refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : meta && meta.total === 0 ? (
        hasFilters ? (
          <EmptyState
            title={t('services.emptyFilteredTitle')}
            description={t('services.emptyFilteredDesc')}
            action={
              <Button variant="secondary" onClick={clearFilters}>
                {t('breeders.clearFilters')}
              </Button>
            }
          />
        ) : (
          <EmptyState
            title={t('services.emptyTitle')}
            description={t('services.emptyDesc')}
            action={
              <Link to="/area-pessoal?tab=servicos" className="btn-primary">
                {t('services.emptyCta')}
              </Link>
            }
          />
        )
      ) : (
        <>
          <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {accumulated.map((s) => (
              <ServiceCard key={s.id} {...s} />
            ))}
          </div>

          {hasMore && (
            <div className="mt-6 flex justify-center sm:mt-8">
              <Button
                variant="secondary"
                onClick={loadMore}
                loading={isFetching && pageFromUrl > 1}
              >
                {t('services.loadMore')}
              </Button>
            </div>
          )}
          {!hasMore && meta && limit >= MAX_LIMIT && accumulated.length < meta.total && (
            <p className="mt-6 text-center text-sm text-gray-500">
              {t('services.showingFirst', { count: accumulated.length })}
            </p>
          )}
        </>
      )}
    </>
  )
}
