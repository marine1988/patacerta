import { Link } from '../i18n/LocalizedLink'
import { useLocale } from '../i18n/LocaleContext'
import { usePageMeta } from '../hooks/usePageMeta'

export function NotFoundPage() {
  const { t } = useLocale()
  usePageMeta({
    title: t('notFound.title'),
    description: t('notFound.desc'),
    noIndex: true,
    // SEO-18h: um canonical para um URL que não existe é um sinal errado.
    noCanonical: true,
  })

  return (
    <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-4">
      <div className="text-center">
        <p className="text-6xl font-bold text-caramel-600">404</p>
        <h1 className="mt-4 text-2xl font-bold text-ink">{t('notFound.title')}</h1>
        <p className="mt-2 text-muted">{t('notFound.desc')}</p>
        <Link to="/" className="btn-primary mt-6 inline-block">
          {t('notFound.cta')}
        </Link>
      </div>
    </div>
  )
}
