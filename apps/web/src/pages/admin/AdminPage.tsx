import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Select, Spinner } from '../../components/ui'
import { api } from '../../lib/api'
import { queryKeys } from '../../lib/queryKeys'
import { pollingQueryDefaults } from '../../lib/queryDefaults'
import { usePageMeta } from '../../hooks/usePageMeta'
import { PatrocinadosTab } from './PatrocinadosTab'

/* ============================================================
 * AdminPage — shell com lazy loading dos tabs
 *
 * Cada tab é code-split via React.lazy, reduzindo o bundle
 * inicial do painel de admin. PatrocinadosTab fica eager por
 * já estar num ficheiro próprio com bundle leve.
 * ============================================================ */

const ResumoTab = lazy(() => import('./tabs/ResumoTab').then((m) => ({ default: m.ResumoTab })))
const VerificacoesTab = lazy(() =>
  import('./tabs/VerificacoesTab').then((m) => ({ default: m.VerificacoesTab })),
)
const UtilizadoresTab = lazy(() =>
  import('./tabs/UtilizadoresTab').then((m) => ({ default: m.UtilizadoresTab })),
)
const CriadoresTab = lazy(() =>
  import('./tabs/CriadoresTab').then((m) => ({ default: m.CriadoresTab })),
)
const ServicosTab = lazy(() =>
  import('./tabs/ServicosTab').then((m) => ({ default: m.ServicosTab })),
)
const ModeracaoTab = lazy(() =>
  import('./tabs/DenunciasTab').then((m) => ({ default: m.DenunciasTab })),
)
const AuditoriaTab = lazy(() =>
  import('./tabs/AuditoriaTab').then((m) => ({ default: m.AuditoriaTab })),
)
const FeedbackTab = lazy(() =>
  import('./tabs/FeedbackTab').then((m) => ({ default: m.FeedbackTab })),
)
const PedidosTab = lazy(() => import('./tabs/PedidosTab').then((m) => ({ default: m.PedidosTab })))

interface TabDef {
  id: string
  label: string
  icon: ReactNode
  content: ReactNode
  badge?: number
}

// Chave localStorage para o estado collapsed da sidebar do admin.
// Mantida fora do componente para nao recriar a cada render.
const SIDEBAR_COLLAPSED_KEY = 'pc-admin-sidebar-collapsed'

export function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  // Lista de ids validos — se o URL traz um id desconhecido (link partilhado
  // antigo, typo, etc), cair para 'resumo' em vez de mostrar sidebar quebrada.
  const VALID_TAB_IDS = [
    'resumo',
    'utilizadores',
    'criadores',
    'verificacoes',
    'servicos',
    'patrocinados',
    'denuncias',
    'auditoria',
    'feedback',
    'pedidos',
  ] as const
  const initialTab =
    tabParam && (VALID_TAB_IDS as readonly string[]).includes(tabParam) ? tabParam : 'resumo'
  const [activeTab, setActiveTab] = useState<string>(initialTab)

  // Estado collapsed da sidebar — persistido em localStorage para se
  // lembrar entre sessoes. Lazy initializer para evitar ler localStorage
  // em SSR ou em cada render. Tolerante a localStorage inacessivel
  // (private mode, quotas, etc) — falha silenciosamente para "expandida".
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1'
    } catch {
      return false
    }
  })

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0')
      } catch {
        // ignore — nao bloqueia UX se localStorage estiver indisponivel
      }
      return next
    })
  }

  // Painel privado — noIndex em complemento ao robots.txt.
  usePageMeta({
    title: 'Administração',
    canonicalPath: '/admin',
    noIndex: true,
  })

  // Contagens de items pendentes para mostrar badges na sidebar.
  // Reutiliza a mesma query key da Navbar — partilha cache, polling
  // suave de 60s.
  const { data: pending } = useQuery({
    queryKey: queryKeys.admin.pendingCounts(),
    queryFn: async () => {
      const res = await api.get<{
        pendingDocs: number
        pendingBreeders: number
        flaggedReviews: number
        pendingMessageReports: number
        pendingServiceReports: number
        total: number
      }>('/admin/pending-counts')
      return res.data
    },
    ...pollingQueryDefaults(),
  })

  const verificacoesPending = (pending?.pendingDocs ?? 0) + (pending?.pendingBreeders ?? 0)
  const moderacaoPending =
    (pending?.pendingMessageReports ?? 0) +
    (pending?.pendingServiceReports ?? 0) +
    (pending?.flaggedReviews ?? 0)

  // Sincroniza tab activa <-> ?tab=. Permite deep-linking e back/forward.
  // Ignora valores invalidos do URL (mantem 'resumo').
  useEffect(() => {
    if (
      tabParam &&
      (VALID_TAB_IDS as readonly string[]).includes(tabParam) &&
      tabParam !== activeTab
    ) {
      setActiveTab(tabParam)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam])

  function changeTab(id: string) {
    setActiveTab(id)
    const next = new URLSearchParams(searchParams)
    if (id === 'resumo') next.delete('tab')
    else next.set('tab', id)
    // ?sub= so faz sentido na tab Moderacao. Limpar ao mudar de tab
    // top-level evita querystrings stale como ?tab=servicos&sub=servicos.
    if (id !== 'moderacao') next.delete('sub')
    setSearchParams(next, { replace: true })
  }

  const tabs: TabDef[] = [
    {
      id: 'resumo',
      label: 'Resumo',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5"
          />
        </svg>
      ),
      content: <ResumoTab />,
    },
    {
      id: 'verificacoes',
      label: 'Verificações',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z"
          />
        </svg>
      ),
      content: <VerificacoesTab />,
      badge: verificacoesPending,
    },
    {
      id: 'utilizadores',
      label: 'Utilizadores',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
          />
        </svg>
      ),
      content: <UtilizadoresTab />,
    },
    {
      id: 'criadores',
      label: 'Criadores',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M2.25 21h19.5m-18-18v18m10.5-18v18m6-13.5V21M6.75 6.75h.75m-.75 3h.75m-.75 3h.75m3-6h.75m-.75 3h.75m-.75 3h.75M6.75 21v-3.375c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21M3 3h12m-.75 4.5H21m-3.75 7.5h.008v.008h-.008v-.008zm0 3h.008v.008h-.008v-.008z"
          />
        </svg>
      ),
      content: <CriadoresTab />,
    },
    {
      id: 'servicos',
      label: 'Serviços',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z"
          />
        </svg>
      ),
      content: <ServicosTab />,
    },
    {
      id: 'moderacao',
      label: 'Moderação',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
          />
        </svg>
      ),
      content: <ModeracaoTab />,
      badge: moderacaoPending,
    },
    {
      id: 'patrocinados',
      label: 'Patrocinados',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15.59 14.37a6 6 0 01-5.84 7.38v-4.8m5.84-2.58a14.98 14.98 0 006.16-12.12A14.98 14.98 0 009.631 8.41m5.96 5.96a14.926 14.926 0 01-5.841 2.58m-.119-8.54a6 6 0 00-7.381 5.84h4.8m2.581-5.84a14.927 14.927 0 00-2.58 5.84m2.699 2.7c-.103.021-.207.041-.311.06a15.09 15.09 0 01-2.448-2.448 14.9 14.9 0 01.06-.312m-2.24 2.39a4.493 4.493 0 00-1.757 4.306 4.493 4.493 0 004.306-1.758M16.5 9a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z"
          />
        </svg>
      ),
      content: <PatrocinadosTab />,
    },
    {
      id: 'auditoria',
      label: 'Auditoria',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
          />
        </svg>
      ),
      content: <AuditoriaTab />,
    },
    {
      id: 'feedback',
      label: 'Feedback',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 01.865-.501 48.172 48.172 0 003.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z"
          />
        </svg>
      ),
      content: <FeedbackTab />,
    },
    {
      id: 'pedidos',
      label: 'Pedidos',
      icon: (
        <svg
          className="h-4 w-4"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth="2"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
          />
        </svg>
      ),
      content: <PedidosTab />,
    },
  ]

  const activeContent = tabs.find((t) => t.id === activeTab)?.content ?? tabs[0].content

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">Painel de administração</h1>
        <p className="page-subtitle">
          Acompanhe utilizadores, criadores, verificações e conteúdo da plataforma.
        </p>
      </div>

      {/* Mobile / tablet: select dropdown */}
      <div className="mb-6 lg:hidden">
        <Select
          value={activeTab}
          onChange={(e) => changeTab(e.target.value)}
          aria-label="Secção do painel"
          options={tabs.map((tab) => ({
            value: tab.id,
            label: tab.badge && tab.badge > 0 ? `${tab.label} (${tab.badge})` : tab.label,
          }))}
        />
      </div>

      {/* Desktop: vertical sidebar + content.
       *
       * Largura da sidebar e' uma CSS var --sidebar-w controlada pelo estado
       * sidebarCollapsed (220px expandida, 64px collapsed). Usar var em vez
       * de duplicar grid-cols-[...] permite transicoes CSS suaves e mantem
       * o grid-template estavel para o React (sem reflow do main content).
       */}
      <div
        className="lg:grid lg:gap-8"
        style={{ gridTemplateColumns: sidebarCollapsed ? '64px 1fr' : '220px 1fr' }}
      >
        <nav
          className="hidden lg:block"
          aria-label="Secções do painel de administração"
          role="tablist"
          aria-orientation="vertical"
        >
          {/* Botao toggle no topo. Quando collapsed, aponta para a direita
           * (expandir); quando expandida, aponta para a esquerda (collapsar).
           * Acessibilidade: aria-expanded reflecte o estado actual da sidebar,
           * aria-label muda para descrever a accao que o click vai fazer.
           */}
          <div className="mb-2 flex justify-end">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              title={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-surface-alt hover:text-ink transition-colors"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d={sidebarCollapsed ? 'M8.25 4.5l7.5 7.5-7.5 7.5' : 'M15.75 19.5L8.25 12l7.5-7.5'}
                />
              </svg>
            </button>
          </div>
          <ul className="flex flex-col gap-1 border-l border-gray-200">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab
              return (
                <li key={tab.id}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => changeTab(tab.id)}
                    // Quando collapsed: usar `title` nativo como tooltip
                    // (suficiente — sem dependencia de Tippy/Radix). Em
                    // collapsed centramos o icone com justify-center, e
                    // escondemos a label via classe condicional.
                    title={sidebarCollapsed ? tab.label : undefined}
                    className={`-ml-px relative flex w-full items-center gap-3 border-l-2 py-2 text-left text-sm font-medium transition-colors ${
                      sidebarCollapsed ? 'justify-center px-2' : 'px-4'
                    } ${
                      isActive
                        ? 'border-caramel-600 bg-caramel-50/40 text-caramel-700'
                        : 'border-transparent text-gray-600 hover:border-gray-300 hover:text-gray-900'
                    }`}
                  >
                    <span className="shrink-0">{tab.icon}</span>
                    {!sidebarCollapsed && <span className="truncate">{tab.label}</span>}
                    {tab.badge && tab.badge > 0 ? (
                      <span
                        className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-caramel-500 px-1.5 text-[10px] font-semibold leading-none text-white ${
                          sidebarCollapsed ? 'absolute -mt-4 ml-4' : 'ml-auto'
                        }`}
                        aria-label={`${tab.badge} ${tab.badge === 1 ? 'pendente' : 'pendentes'}`}
                        title={`${tab.badge} ${tab.badge === 1 ? 'pendente' : 'pendentes'}`}
                      >
                        {tab.badge > 99 ? '99+' : tab.badge}
                      </span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div role="tabpanel" className="min-w-0">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-12">
                <Spinner />
              </div>
            }
          >
            {activeContent}
          </Suspense>
        </div>
      </div>
    </div>
  )
}
