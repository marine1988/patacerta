import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import type { ReactNode } from 'react'
import { Card } from '../../components/ui/Card'
import { usePageMeta } from '../../hooks/usePageMeta'

/**
 * Publicar — landing onde o utilizador escolhe o tipo de anuncio.
 *
 * Todos começam como OWNER no registo. Aqui ramifica-se em duas
 * vias:
 *  - "Criador": cria perfil de criador (auto-promove para BREEDER no
 *    servidor).
 *  - "Servico": cria um anuncio de servico via painel (auto-promove para
 *    SERVICE_PROVIDER).
 *
 * Um mesmo utilizador pode ter as duas coisas em simultaneo. As
 * permissoes derivam do que ele tem (perfil/servicos), nao do role.
 */
export function PublicarPage() {
  const { t } = useLocale()

  // Pagina de fluxo autenticado (gated por <ProtectedRoute> em App.tsx) —
  // bloqueada em robots.txt; noIndex no HTML como defesa em profundidade.
  usePageMeta({
    title: t('publish.metaTitle'),
    canonicalPath: '/publicar',
    noIndex: true,
  })

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900">{t('publish.title')}</h1>
        <p className="mt-2 text-sm text-gray-600">{t('publish.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <PublishOptionCard
          to="/publicar/criador"
          ariaLabel={t('publish.breederAria')}
          iconBgClass="bg-caramel-100 text-caramel-700"
          icon={
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
              focusable="false"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
              />
            </svg>
          }
          title={t('publish.breederTitle')}
          description={t('publish.breederDesc')}
          cta={t('publish.breederCta')}
          ctaClass="text-caramel-700"
        />

        <PublishOptionCard
          to="/publicar/servico"
          ariaLabel={t('publish.serviceAria')}
          iconBgClass="bg-blue-100 text-blue-700"
          icon={
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
              focusable="false"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z"
              />
            </svg>
          }
          title={t('publish.serviceTitle')}
          description={t('publish.serviceDesc')}
          cta={t('publish.serviceCta')}
          ctaClass="text-blue-700"
        />
      </div>
    </div>
  )
}

function PublishOptionCard({
  to,
  ariaLabel,
  icon,
  iconBgClass,
  title,
  description,
  cta,
  ctaClass,
}: {
  to: string
  ariaLabel: string
  icon: ReactNode
  iconBgClass: string
  title: string
  description: string
  cta: string
  ctaClass: string
}) {
  return (
    <Link
      to={to}
      aria-label={ariaLabel}
      className="block rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-caramel-500 focus-visible:ring-offset-2"
    >
      <Card className="h-full transition hover:border-caramel-500 hover:shadow-md">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${iconBgClass}`}
          >
            {icon}
          </div>
          <div className="flex-1">
            <h2 className="text-base font-semibold text-gray-900">{title}</h2>
            <p className="mt-1 text-sm text-gray-600">{description}</p>
            <p className={`mt-3 text-xs font-medium ${ctaClass}`}>
              {cta} <span aria-hidden="true">→</span>
            </p>
          </div>
        </div>
      </Card>
    </Link>
  )
}
