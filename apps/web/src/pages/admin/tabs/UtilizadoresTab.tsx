import { useEffect, useState } from 'react'
import { Link } from '../../../i18n/LocalizedLink'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../../lib/api'
import { queryKeys } from '../../../lib/queryKeys'
import { formatDateShort } from '../../../lib/dates'
import { extractApiError } from '../../../lib/errors'
import { Pagination } from '../../../components/ui/Pagination'
import type { Paginated } from '../../../lib/pagination'
import {
  Badge,
  Button,
  SearchInput,
  Spinner,
  EmptyState,
  Select,
  Modal,
} from '../../../components/ui'
import { type User, statusBadgeVariant, roleBadgeVariant, statusLabel, roleLabel } from '../_shared'

export function UtilizadoresTab() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [roleFilter, setRoleFilter] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [suspendingUser, setSuspendingUser] = useState<User | null>(null)
  const [suspendReason, setSuspendReason] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)

  // Debounce do input de pesquisa: evita uma query por keystroke.
  // 300ms e' o sweet-spot tipico para search-as-you-type em admin.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [searchInput])

  const { data, isLoading, isError } = useQuery<Paginated<User>>({
    queryKey: queryKeys.admin.users(page, roleFilter || undefined, search || undefined),
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' })
      if (roleFilter) params.set('role', roleFilter)
      if (search) params.set('q', search)
      return api.get(`/admin/users?${params}`).then((r) => r.data)
    },
  })

  const suspendMutation = useMutation({
    mutationFn: ({ userId, reason }: { userId: number; reason: string }) =>
      api.patch(`/admin/users/${userId}/suspend`, { reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.stats() })
      setSuspendingUser(null)
      setSuspendReason('')
      setActionError(null)
    },
    onError: (err: unknown) => {
      setActionError(extractApiError(err, 'Erro ao suspender utilizador.'))
    },
  })

  function handleSuspend(user: User) {
    setSuspendingUser(user)
    setSuspendReason('')
    setActionError(null)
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
      <EmptyState title="Erro ao carregar utilizadores" description="Tente novamente mais tarde." />
    )
  }

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 sm:max-w-sm">
          <label className="label" htmlFor="user-search">
            Pesquisar
          </label>
          <SearchInput
            id="user-search"
            placeholder="Nome ou email..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onClear={() => setSearchInput('')}
          />
        </div>
        <div className="sm:max-w-xs sm:flex-1">
          <Select
            label="Filtrar por papel"
            name="roleFilter"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value)
              setPage(1)
            }}
            options={[
              { value: '', label: 'Todos' },
              { value: 'ADMIN', label: 'Administrador' },
              { value: 'BREEDER', label: 'Criador' },
              { value: 'SERVICE_PROVIDER', label: 'Serviços' },
              { value: 'OWNER', label: 'Utilizador' },
            ]}
          />
        </div>
      </div>

      {!data || data.data.length === 0 ? (
        <EmptyState
          title="Sem utilizadores"
          description="Nenhum utilizador corresponde à pesquisa ou ao papel seleccionado."
        />
      ) : (
        <>
          {/* Mobile: lista de cards. Tabela em <md> ficava cortada/scrollavel
              sem indicacao visual; cards garantem que toda a info e accoes
              ficam acessiveis em 360-430px. */}
          <ul className="space-y-3 md:hidden">
            {data.data.map((user) => (
              <li key={user.id} className="rounded-lg border border-line bg-surface p-4 shadow-sm">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/admin/utilizadores/${user.id}`}
                      className="block truncate font-medium text-ink hover:text-caramel-700 hover:underline"
                    >
                      {user.firstName} {user.lastName}
                    </Link>
                    <p className="truncate text-sm text-muted">{user.email}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge variant={roleBadgeVariant[user.role] ?? 'gray'}>
                      {roleLabel[user.role] ?? user.role}
                    </Badge>
                    {!user.isActive && (
                      <Badge variant="red" title={user.suspendedReason ?? undefined}>
                        Suspenso
                      </Badge>
                    )}
                  </div>
                </div>
                <dl className="mb-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted">Criador</dt>
                  <dd>
                    {user.breeder ? (
                      <Badge variant={statusBadgeVariant[user.breeder.status] ?? 'gray'}>
                        {statusLabel[user.breeder.status] ?? user.breeder.status}
                      </Badge>
                    ) : (
                      <span className="text-subtle">{String.fromCharCode(8212)}</span>
                    )}
                  </dd>
                  <dt className="text-muted">Registado</dt>
                  <dd className="text-ink">{formatDateShort(user.createdAt)}</dd>
                </dl>
                <div className="flex justify-end gap-2">
                  <Link
                    to={`/admin/utilizadores/${user.id}`}
                    className="inline-flex items-center justify-center rounded border border-line px-3 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
                  >
                    Ver detalhe
                  </Link>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={suspendMutation.isPending || !user.isActive}
                    title={!user.isActive ? 'Utilizador já suspenso' : undefined}
                    onClick={() => handleSuspend(user)}
                  >
                    Suspender
                  </Button>
                </div>
              </li>
            ))}
          </ul>

          {/* Desktop: tabela tradicional */}
          <div className="hidden md:block md:overflow-x-auto">
            <table className="w-full table-auto text-sm">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="px-3 py-2">Nome</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Papel</th>
                  <th className="px-3 py-2">Criador</th>
                  <th className="px-3 py-2">Data de registo</th>
                  <th className="px-3 py-2">Acções</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((user, i) => (
                  <tr
                    key={user.id}
                    className={`border-b border-line/60 ${i % 2 === 1 ? 'bg-surface-alt/40' : ''}`}
                  >
                    <td className="px-3 py-2 font-medium text-ink">
                      <Link
                        to={`/admin/utilizadores/${user.id}`}
                        className="hover:text-caramel-700 hover:underline"
                      >
                        {user.firstName} {user.lastName}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-ink">{user.email}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant={roleBadgeVariant[user.role] ?? 'gray'}>
                          {roleLabel[user.role] ?? user.role}
                        </Badge>
                        {!user.isActive && (
                          <Badge variant="red" title={user.suspendedReason ?? undefined}>
                            Suspenso
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      {user.breeder ? (
                        <Badge variant={statusBadgeVariant[user.breeder.status] ?? 'gray'}>
                          {statusLabel[user.breeder.status] ?? user.breeder.status}
                        </Badge>
                      ) : (
                        <span className="text-subtle">{String.fromCharCode(8212)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-ink">{formatDateShort(user.createdAt)}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/admin/utilizadores/${user.id}`}
                          className="inline-flex items-center justify-center rounded border border-line px-2 py-1 text-xs font-medium text-ink hover:bg-surface-alt"
                        >
                          Detalhe
                        </Link>
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={suspendMutation.isPending || !user.isActive}
                          title={!user.isActive ? 'Utilizador já suspenso' : undefined}
                          onClick={() => handleSuspend(user)}
                        >
                          Suspender
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination variant="summary" meta={data.meta} page={page} onChange={setPage} />
        </>
      )}

      {/* Suspend modal */}
      <Modal
        isOpen={suspendingUser !== null}
        onClose={() => setSuspendingUser(null)}
        title="Suspender utilizador"
        size="md"
      >
        <div className="space-y-3">
          <p className="text-sm text-muted">
            A conta deixa de poder iniciar sessão e, se for criador, o perfil também fica suspenso.
            O motivo fica registado no histórico de auditoria.
          </p>
          <div>
            <label className="label">Motivo (mín. 15, máx. 500)</label>
            <textarea
              className="input min-h-[80px]"
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              minLength={15}
              maxLength={500}
            />
            <p className="mt-1 text-xs text-subtle">{suspendReason.length}/500</p>
          </div>
          {actionError && <p className="text-sm text-red-600">{actionError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setSuspendingUser(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={suspendReason.trim().length < 15}
              loading={suspendMutation.isPending}
              onClick={() =>
                suspendingUser &&
                suspendMutation.mutate({
                  userId: suspendingUser.id,
                  reason: suspendReason.trim(),
                })
              }
            >
              Suspender
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
