import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MapContainer, TileLayer } from 'react-leaflet'
import { api } from '../../lib/api'
import { PORTUGAL_CENTER, PORTUGAL_ZOOM } from '../../lib/leaflet-setup'
import { MarkerClusterLayer, type MapMarker } from '../../components/map/MarkerClusterLayer'
import { Spinner } from '../../components/ui/Spinner'
import { EmptyState } from '../../components/ui/EmptyState'
import { Skeleton } from '../../components/ui/Skeleton'
import { Select } from '../../components/ui/Select'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { useBreeds, useDistricts } from '../../lib/useLookups'
import { useItemListJsonLd } from '../../hooks/useItemListJsonLd'
import { useLocale } from '../../i18n/LocaleContext'

interface MapBreederResult {
  id: number
  slug: string | null
  businessName: string
  status: string
  district: { id: number; namePt: string }
  municipality: { id: number; namePt: string }
  avgRating: number | null
  reviewCount: number
  latitude: number
  longitude: number
}

interface MapBreedersResponse {
  data: MapBreederResult[]
  total: number
}

interface Props {
  searchParams: URLSearchParams
  setSearchParams: (params: URLSearchParams) => void
}

export function BreedersMapView({ searchParams, setSearchParams }: Props) {
  const { t } = useLocale()
  const districtId = searchParams.get('districtId') || ''
  const breedId = searchParams.get('breedId') || ''
  const query = searchParams.get('query') || ''

  const { data: districtsList = [] } = useDistricts()

  const { data: breedsList = [] } = useBreeds()

  const { data, isLoading, isError } = useQuery<MapBreedersResponse>({
    queryKey: ['breeders-map', { districtId, breedId, query }],
    queryFn: () =>
      api
        .get('/search/breeders/map', {
          params: {
            districtId: districtId || undefined,
            breedId: breedId || undefined,
            query: query || undefined,
          },
        })
        .then((r) => r.data),
  })

  const markers: MapMarker[] = useMemo(() => {
    return (data?.data ?? []).map((b) => ({
      id: b.id,
      slug: b.slug,
      lat: b.latitude,
      lng: b.longitude,
      businessName: b.businessName,
      districtName: b.district.namePt,
      municipalityName: b.municipality.namePt,
      avgRating: b.avgRating,
      reviewCount: b.reviewCount,
      speciesLabels: [],
    }))
  }, [data])

  // ItemList JSON-LD para a vista Mapa: ajuda crawlers/LLMs a entender
  // que `?vista=mapa` lista os mesmos criadores. Limitar a 50 entradas
  // para evitar payloads gigantes em mapas com muitos marcadores.
  useItemListJsonLd(
    (data?.data ?? []).slice(0, 50).map((b) => ({
      path: `/criador/${b.slug ?? b.id}`,
      name: b.businessName,
    })),
    t('breeders.jsonLdListName'),
  )

  function updateFilter(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next)
  }

  function handleSearchSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const q = String(form.get('query') || '').trim()
    updateFilter('query', q)
  }

  function clearFilters() {
    // Mantém vista=mapa
    const next = new URLSearchParams()
    if (searchParams.get('vista')) next.set('vista', searchParams.get('vista')!)
    setSearchParams(next)
  }

  const hasFilters = Boolean(districtId || breedId || query)

  return (
    <>
      <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-col gap-3 md:flex-row md:items-end"
        >
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-gray-700">
              {t('services.searchLabel')}
            </label>
            <Input
              name="query"
              defaultValue={query}
              placeholder={t('breedersMap.searchPlaceholder')}
            />
          </div>
          <div className="md:w-56">
            <label className="mb-1 block text-xs font-medium text-gray-700">
              {t('services.district')}
            </label>
            <Select
              aria-label={t('services.district')}
              value={districtId}
              onChange={(e) => updateFilter('districtId', e.target.value)}
              options={[
                { value: '', label: t('common.allM') },
                ...districtsList.map((d) => ({ value: String(d.id), label: d.namePt })),
              ]}
            />
          </div>
          <div className="md:w-56">
            <label className="mb-1 block text-xs font-medium text-gray-700">
              {t('search.breed')}
            </label>
            <Select
              aria-label={t('search.breed')}
              value={breedId}
              onChange={(e) => updateFilter('breedId', e.target.value)}
              options={[
                { value: '', label: t('common.allF') },
                ...breedsList.map((b) => ({ value: String(b.id), label: b.namePt })),
              ]}
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="primary">
              {t('services.searchLabel')}
            </Button>
            {hasFilters && (
              <Button type="button" variant="secondary" onClick={clearFilters}>
                {t('common.clear')}
              </Button>
            )}
          </div>
        </form>
      </div>

      <div className="mt-4 flex items-center justify-between text-sm">
        <div className="text-gray-600">
          {isLoading ? (
            <Skeleton height="h-4" width="w-40" />
          ) : (
            <p>
              <span className="font-semibold text-gray-900">{data?.total ?? 0}</span>{' '}
              {t((data?.total ?? 0) === 1 ? 'breedersMap.countOne' : 'breedersMap.countMany')}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {isError ? (
          <div className="flex h-[500px] items-center justify-center">
            <EmptyState
              title={t('breedersMap.errorTitle')}
              description={t('breedersMap.errorDesc')}
            />
          </div>
        ) : (
          <div className="relative h-[70vh] min-h-[500px] w-full">
            {isLoading && (
              <div className="pointer-events-none absolute right-4 top-4 z-[1000] rounded-md bg-white/90 px-3 py-2 shadow">
                <Spinner size="sm" />
              </div>
            )}
            <MapContainer
              center={PORTUGAL_CENTER}
              zoom={PORTUGAL_ZOOM}
              minZoom={6}
              maxZoom={18}
              scrollWheelZoom
              style={{ height: '100%', width: '100%' }}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <MarkerClusterLayer markers={markers} />
            </MapContainer>
          </div>
        )}
      </div>
    </>
  )
}
