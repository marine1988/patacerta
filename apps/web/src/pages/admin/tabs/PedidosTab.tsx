import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryKeys'
import { formatDateShort } from '../../../lib/dates'
import { extractApiError } from '../../../lib/errors'
import { Pagination } from '../../../components/ui/Pagination'
import type { Paginated } from '../../../lib/pagination'
import { Badge, Select, Spinner, EmptyState } from '../../../components/ui'

type ServiceRequestStatus = 'NEW' | 'CONTACTED' | 'CLOSED'

interface AdminServiceRequestItem {
  id: number
  userId: number | null
  desiredDate: string | null
  frequency: string | null
  petDetails: string | null
  message: string
  contactName: string
  contactEmail: string
  contactPhone: string | null
  status: ServiceRequestStatus
  createdAt: string
  updatedAt: string
  category: { id: number; namePt: string; nameSlug: string }
  district: { id: number; namePt: string }
  municipality: { id: number; namePt: string }
  user: { id: number; firstName: string; lastName: string } | null
}

const STATUS_LABELS: Record<ServiceRequestStatus, string> = {
  NEW: 'Novo',
  CONTACTED: 'Contactado',
  CLOSED: 'Fechado',
}

const STATUS_VARIANTS: Record<ServiceRequestStatus, 'blue' | 'green' | 'gray'> = {
  NEW: 'blue',
  CONTACTED: 'green',
  CLOSED: 'gray',
}

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'Todos' },
  { value: 'NEW', label: 'Novos' },
  { value: 'CONTACTED', label: 'Contactados' },
  { value: 'CLOSED', label: 'Fechados' },
]

const STATUS_CHANGE_OPTIONS = [
  { value: 'NEW', label: 'Novo' },
  { value: 'CONTACTED', label: 'Contactado' },
  { value: 'CLOSED', label: 'Fechado' },
]

export function PedidosTab() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState('')
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  const [actionError, setActionError] = useState<string | null>(null)

  const { data, isLoading, isError } = useQuery<Paginated<AdminServiceRequestItem>>({
    queryKey: queryKeys.admin.serviceRequests(page, statusFilter || null),
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' })
      if (statusFilter) params.set('status', statusFilter)
      return api.get(`/admin/service-requests?${params}`).then((r) => r.data)
    },
  })

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: ServiceRequestStatus }) => {
      const res = await api.patch(`/admin/service-requests/${id}`, { status })
      return res.data as AdminServiceRequestItem
    },
    onSuccess: () => {
      setActionError(null)
      queryClient.invalidateQueries({ queryKey: ['admin-service-requests'] })
    },
    onError: (err: unknown) => {
      setActionError(extractApiError(err, 'Não foi possível actualizar o estado do pedido.'))
    },
  })

  function toggleExpand(id: number) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    )
  }

  if (isError) {
    return (
      <EmptyState
        title="Erro ao carregar os pedidos"
        description="Tente novamente mais tarde."
        titleAs="h2"
      />
    )
  }

  const items = data?.data ?? []

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="sm:max-w-xs">
          <Select
            label="Filtrar por estado"
            name="service-request-status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value)
              setPage(1)
            }}
            options={STATUS_FILTER_OPTIONS}
          />
        </div>
      </div>

      {actionError && (
        <div
          className="mb-4 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          role="alert"
        >
          {actionError}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          title="Ainda não há pedidos de serviço."
          description="Os pedidos submetidos em /pedir-servico aparecem aqui."
          titleAs="h2"
        />
      ) : (
        <>
          <div className="hidden md:block md:overflow-x-auto">
            <table className="w-full table-auto text-sm">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Serviço</th>
                  <th className="px-3 py-2">Local</th>
                  <th className="px-3 py-2">Contacto</th>
                  <th className="px-3 py-2">Estado</th>
                  <th className="px-3 py-2">Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => {
                  const isExpanded = expanded.has(item.id)
                  return (
                    <tr
                      key={item.id}
                      className={`border-b border-line/60 align-top ${
                        i % 2 === 1 ? 'bg-surface-alt/40' : ''
                      }`}
                      data-testid={`service-request-row-${item.id}`}
                    >
                      <td className="whitespace-nowrap px-3 py-2 text-ink">
                        {formatDateShort(item.createdAt)}
                        <span className="block text-xs text-muted">#{item.id}</span>
                      </td>
                      <td className="px-3 py-2 font-medium text-ink">{item.category.namePt}</td>
                      <td className="px-3 py-2 text-ink">
                        {item.municipality.namePt}
                        <span className="block text-xs text-muted">{item.district.namePt}</span>
                      </td>
                      <td className="px-3 py-2 text-ink">
                        <span className="block">{item.contactName}</span>
                        <a href={`mailto:${item.contactEmail}`} className="link-inline text-xs">
                          {item.contactEmail}
                        </a>
                        {item.contactPhone && (
                          <span className="block text-xs text-muted">{item.contactPhone}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Select
                          label="Estado"
                          name={`service-request-status-${item.id}`}
                          aria-label={`Estado do pedido #${item.id}`}
                          value={item.status}
                          disabled={statusMutation.isPending}
                          onChange={(e) =>
                            statusMutation.mutate({
                              id: item.id,
                              status: e.target.value as ServiceRequestStatus,
                            })
                          }
                          options={STATUS_CHANGE_OPTIONS}
                        />
                        <Badge variant={STATUS_VARIANTS[item.status]} title="Estado actual">
                          {STATUS_LABELS[item.status]}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        {isExpanded ? (
                          <div className="space-y-1 text-xs text-muted">
                            <p className="whitespace-pre-wrap text-sm text-ink">{item.message}</p>
                            {item.petDetails && (
                              <p>
                                <span className="font-medium text-ink">Cão:</span> {item.petDetails}
                              </p>
                            )}
                            {item.desiredDate && (
                              <p>Data desejada: {formatDateShort(item.desiredDate)}</p>
                            )}
                            {item.frequency && <p>Frequência: {item.frequency}</p>}
                            {item.user && (
                              <p>
                                Conta: {item.user.firstName} {item.user.lastName} (#{item.user.id})
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="line-clamp-2 text-xs text-muted">{item.message}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleExpand(item.id)}
                          className="mt-1 text-xs text-caramel-600 hover:underline"
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? 'ver menos' : 'ver mais'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <ul className="space-y-3 md:hidden">
            {items.map((item) => {
              const isExpanded = expanded.has(item.id)
              return (
                <li
                  key={item.id}
                  className="rounded-lg border border-line bg-surface p-4 shadow-sm"
                  data-testid={`service-request-card-${item.id}`}
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink">{item.category.namePt}</p>
                      <p className="text-xs text-muted">
                        #{item.id} · {formatDateShort(item.createdAt)}
                      </p>
                    </div>
                    <Badge variant={STATUS_VARIANTS[item.status]}>
                      {STATUS_LABELS[item.status]}
                    </Badge>
                  </div>
                  <p className="mb-1 text-sm text-ink">
                    {item.municipality.namePt}, {item.district.namePt}
                  </p>
                  <p className="mb-1 text-xs text-muted">
                    {item.contactName} · {item.contactEmail}
                    {item.contactPhone ? ` · ${item.contactPhone}` : ''}
                  </p>
                  <p
                    className={
                      isExpanded
                        ? 'whitespace-pre-wrap text-sm text-muted'
                        : 'line-clamp-3 text-sm text-muted'
                    }
                  >
                    {item.message}
                  </p>
                  {isExpanded && (
                    <div className="mt-1 space-y-1 text-xs text-muted">
                      {item.petDetails && <p>Cão: {item.petDetails}</p>}
                      {item.desiredDate && (
                        <p>Data desejada: {formatDateShort(item.desiredDate)}</p>
                      )}
                      {item.frequency && <p>Frequência: {item.frequency}</p>}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.id)}
                    className="mt-1 text-xs text-caramel-600 hover:underline"
                    aria-expanded={isExpanded}
                  >
                    {isExpanded ? 'ver menos' : 'ver mais'}
                  </button>
                  <div className="mt-3">
                    <Select
                      label="Estado"
                      name={`service-request-mobile-status-${item.id}`}
                      aria-label={`Estado do pedido #${item.id}`}
                      value={item.status}
                      disabled={statusMutation.isPending}
                      onChange={(e) =>
                        statusMutation.mutate({
                          id: item.id,
                          status: e.target.value as ServiceRequestStatus,
                        })
                      }
                      options={STATUS_CHANGE_OPTIONS}
                    />
                  </div>
                </li>
              )
            })}
          </ul>

          <Pagination variant="summary" meta={data!.meta} page={page} onChange={setPage} />
        </>
      )}
    </div>
  )
}
