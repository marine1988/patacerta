import { lazy } from 'react'
import { Routes, Route, Navigate, useSearchParams } from 'react-router-dom'
import { ErrorBoundary } from 'react-error-boundary'
import { MainLayout } from './components/layout/MainLayout'
import { ProtectedRoute } from './components/shared/ProtectedRoute'
import { SiteJsonLd } from './components/shared/SiteJsonLd'
import { useLocale } from './i18n/LocaleContext'

// Lazy-loaded pages — code-split at route level
const HomePage = lazy(() => import('./pages/home/HomePage').then((m) => ({ default: m.HomePage })))
const LoginPage = lazy(() =>
  import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const RegisterPage = lazy(() =>
  import('./pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })),
)
const ResetPasswordPage = lazy(() =>
  import('./pages/auth/ResetPasswordPage').then((m) => ({
    default: m.ResetPasswordPage,
  })),
)
const VerifyEmailPage = lazy(() =>
  import('./pages/auth/VerifyEmailPage').then((m) => ({
    default: m.VerifyEmailPage,
  })),
)
const PesquisarPage = lazy(() =>
  import('./pages/pesquisar/PesquisarPage').then((m) => ({
    default: m.PesquisarPage,
  })),
)
const BreederProfilePage = lazy(() =>
  import('./pages/breeder/BreederProfilePage').then((m) => ({
    default: m.BreederProfilePage,
  })),
)
const ServiceDetailPage = lazy(() =>
  import('./pages/service/ServiceDetailPage').then((m) => ({
    default: m.ServiceDetailPage,
  })),
)
const ServiceLandingPage = lazy(() =>
  import('./pages/service/ServiceLandingPage').then((m) => ({
    default: m.ServiceLandingPage,
  })),
)
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage'))
const PublicarPage = lazy(() =>
  import('./pages/publicar/PublicarPage').then((m) => ({ default: m.PublicarPage })),
)
const AdminPage = lazy(() =>
  import('./pages/admin/AdminPage').then((m) => ({ default: m.AdminPage })),
)
const AdminBreederDetailPage = lazy(() =>
  import('./pages/admin/AdminBreederDetailPage').then((m) => ({
    default: m.AdminBreederDetailPage,
  })),
)
const AdminUserDetailPage = lazy(() =>
  import('./pages/admin/AdminUserDetailPage').then((m) => ({
    default: m.AdminUserDetailPage,
  })),
)
const PrivacyPolicyPage = lazy(() =>
  import('./pages/legal/PrivacyPolicyPage').then((m) => ({
    default: m.PrivacyPolicyPage,
  })),
)
const TermsPage = lazy(() =>
  import('./pages/legal/TermsPage').then((m) => ({ default: m.TermsPage })),
)
const PaymentTermsPage = lazy(() =>
  import('./pages/legal/PaymentTermsPage').then((m) => ({ default: m.PaymentTermsPage })),
)
const FaqPage = lazy(() => import('./pages/legal/FaqPage').then((m) => ({ default: m.FaqPage })))
const NotFoundPage = lazy(() =>
  import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })),
)
const SimuladorRacaPage = lazy(() =>
  import('./pages/simulador/SimuladorRacaPage').then((m) => ({
    default: m.SimuladorRacaPage,
  })),
)
const FeedbackPage = lazy(() =>
  import('./pages/feedback/FeedbackPage').then((m) => ({ default: m.FeedbackPage })),
)
const BlogIndexPage = lazy(() =>
  import('./pages/blog/BlogIndexPage').then((m) => ({ default: m.BlogIndexPage })),
)
const BlogPostPage = lazy(() =>
  import('./pages/blog/BlogPostPage').then((m) => ({ default: m.BlogPostPage })),
)
const PedirServicoPage = lazy(() =>
  import('./pages/pedir-servico/PedirServicoPage').then((m) => ({
    default: m.PedirServicoPage,
  })),
)
const AboutPage = lazy(() =>
  import('./pages/about/AboutPage').then((m) => ({ default: m.AboutPage })),
)

/**
 * Redirige rotas legadas (/diretorio, /servicos, /mapa, /explorar) para
 * /pesquisar preservando a query string e injectando tipo/vista quando
 * aplicavel. O destino mantém o locale do URL actual (PT ou `/en/search`).
 */
function RedirectToPesquisar({
  tipo,
  vista,
}: {
  tipo?: 'criadores' | 'servicos'
  vista?: 'lista' | 'mapa'
}) {
  const [searchParams] = useSearchParams()
  const { localizePath } = useLocale()
  const next = new URLSearchParams(searchParams)
  if (tipo === 'servicos' && !next.get('tipo')) next.set('tipo', 'servicos')
  if (vista === 'mapa' && !next.get('vista')) next.set('vista', 'mapa')
  const qs = next.toString()
  const target = localizePath('/pesquisar')
  return <Navigate to={qs ? `${target}?${qs}` : target} replace />
}

/**
 * Redirect /painel → /area-pessoal preservando query string (?tab=...).
 */
function RedirectPainelToAreaPessoal() {
  const [searchParams] = useSearchParams()
  const { localizePath } = useLocale()
  const qs = searchParams.toString()
  const target = localizePath('/area-pessoal')
  return <Navigate to={qs ? `${target}?${qs}` : target} replace />
}

function ErrorFallback({
  error,
  resetErrorBoundary,
}: {
  error: unknown
  resetErrorBoundary: () => void
}) {
  const { t } = useLocale()
  const message = error instanceof Error ? error.message : t('error.fallback')

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <h2 className="text-xl font-semibold text-red-700">{t('error.title')}</h2>
      <p className="max-w-md text-muted">{message}</p>
      <button onClick={resetErrorBoundary} className="btn-primary btn-sm">
        {t('error.retry')}
      </button>
    </div>
  )
}

export function App() {
  return (
    <ErrorBoundary FallbackComponent={ErrorFallback}>
      <SiteJsonLd />
      <Routes>
        <Route element={<MainLayout />}>
          {/* Public — PT */}
          <Route path="/" element={<HomePage />} />
          <Route path="/entrar" element={<LoginPage />} />
          <Route path="/registar" element={<RegisterPage />} />
          <Route path="/recuperar-palavra-passe" element={<ResetPasswordPage />} />
          <Route path="/verificar-email" element={<VerifyEmailPage />} />
          <Route path="/diretorio" element={<RedirectToPesquisar />} />
          <Route path="/servicos" element={<RedirectToPesquisar tipo="servicos" />} />
          <Route path="/mapa" element={<RedirectToPesquisar vista="mapa" />} />
          <Route path="/explorar" element={<RedirectToPesquisar />} />
          <Route path="/pesquisar" element={<PesquisarPage />} />
          <Route path="/simulador-raca" element={<SimuladorRacaPage />} />
          <Route path="/blog" element={<BlogIndexPage />} />
          <Route path="/blog/:slug" element={<BlogPostPage />} />
          <Route path="/criador/:id" element={<BreederProfilePage />} />
          <Route path="/servicos/:id" element={<ServiceDetailPage />} />
          {/* Landings SEO serviço × localização (2–3 segmentos, nunca colidem
              com o detalhe de 1 segmento `/servicos/:id`). */}
          <Route path="/servicos/:categoria/:distrito" element={<ServiceLandingPage />} />
          <Route
            path="/servicos/:categoria/:distrito/:municipio"
            element={<ServiceLandingPage />}
          />
          <Route path="/politica-privacidade" element={<PrivacyPolicyPage />} />
          <Route path="/termos" element={<TermsPage />} />
          <Route path="/termos-pagamento" element={<PaymentTermsPage />} />
          <Route path="/perguntas-frequentes" element={<FaqPage />} />
          <Route path="/sobre" element={<AboutPage />} />
          <Route path="/feedback" element={<FeedbackPage />} />
          <Route path="/pedir-servico" element={<PedirServicoPage />} />

          {/* Protected — any authenticated user */}
          <Route
            path="/area-pessoal"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          {/* Legacy: /painel → /area-pessoal (preserva query string) */}
          <Route path="/painel" element={<RedirectPainelToAreaPessoal />} />

          {/* Protected — publish flow (any authenticated user) */}
          <Route
            path="/publicar"
            element={
              <ProtectedRoute>
                <PublicarPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/publicar/criador"
            element={<Navigate to="/area-pessoal?tab=criador" replace />}
          />
          <Route
            path="/publicar/servico"
            element={<Navigate to="/area-pessoal?tab=servicos&new=1" replace />}
          />

          {/* Legacy: /onboarding/criador → /area-pessoal?tab=criador */}
          <Route
            path="/onboarding/criador"
            element={<Navigate to="/area-pessoal?tab=criador" replace />}
          />

          {/* Protected — admin only (PT-only) */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute roles={['ADMIN']}>
                <AdminPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/criadores/:id"
            element={
              <ProtectedRoute roles={['ADMIN']}>
                <AdminBreederDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/utilizadores/:id"
            element={
              <ProtectedRoute roles={['ADMIN']}>
                <AdminUserDetailPage />
              </ProtectedRoute>
            }
          />

          {/* ============================================================
              EN — versão inglesa (prefixo /en, caminhos ingleses)
              As páginas interiores traduzem-se nas fases I18N-2/3/4.
              ============================================================ */}
          <Route path="/en" element={<HomePage />} />
          <Route path="/en/login" element={<LoginPage />} />
          <Route path="/en/register" element={<RegisterPage />} />
          <Route path="/en/reset-password" element={<ResetPasswordPage />} />
          <Route path="/en/verify-email" element={<VerifyEmailPage />} />
          <Route path="/en/search" element={<PesquisarPage />} />
          <Route path="/en/breed-simulator" element={<SimuladorRacaPage />} />
          <Route path="/en/blog" element={<BlogIndexPage />} />
          <Route path="/en/blog/:slug" element={<BlogPostPage />} />
          <Route path="/en/breeder/:id" element={<BreederProfilePage />} />
          <Route path="/en/services/:id" element={<ServiceDetailPage />} />
          <Route path="/en/services/:categoria/:distrito" element={<ServiceLandingPage />} />
          <Route
            path="/en/services/:categoria/:distrito/:municipio"
            element={<ServiceLandingPage />}
          />
          <Route path="/en/terms" element={<TermsPage />} />
          <Route path="/en/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/en/payment-terms" element={<PaymentTermsPage />} />
          <Route path="/en/faq" element={<FaqPage />} />
          <Route path="/en/about" element={<AboutPage />} />
          <Route path="/en/feedback" element={<FeedbackPage />} />
          <Route path="/en/request-service" element={<PedirServicoPage />} />
          <Route
            path="/en/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/en/publish"
            element={
              <ProtectedRoute>
                <PublicarPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/en/publish/breeder"
            element={<Navigate to="/en/dashboard?tab=criador" replace />}
          />
          <Route
            path="/en/publish/service"
            element={<Navigate to="/en/dashboard?tab=servicos&new=1" replace />}
          />
          <Route
            path="/en/onboarding/breeder"
            element={<Navigate to="/en/dashboard?tab=criador" replace />}
          />

          {/* Legacy / courtesy redirects em EN */}
          <Route path="/en/services" element={<RedirectToPesquisar tipo="servicos" />} />
          <Route path="/en/map" element={<RedirectToPesquisar vista="mapa" />} />
          <Route path="/en/explore" element={<RedirectToPesquisar />} />
          <Route path="/en/pesquisar" element={<RedirectToPesquisar />} />
          <Route
            path="/en/simulador-raca"
            element={<Navigate to="/en/breed-simulator" replace />}
          />
          <Route path="/en/entrar" element={<Navigate to="/en/login" replace />} />
          <Route path="/en/registar" element={<Navigate to="/en/register" replace />} />
          <Route path="/en/area-pessoal" element={<Navigate to="/en/dashboard" replace />} />
          {/* Admin é só PT (interno): /en/admin → /admin */}
          <Route path="/en/admin" element={<Navigate to="/admin" replace />} />
          <Route path="/en/admin/*" element={<Navigate to="/admin" replace />} />

          {/* 404 */}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </ErrorBoundary>
  )
}
