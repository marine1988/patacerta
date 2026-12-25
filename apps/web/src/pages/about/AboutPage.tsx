import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { HTML_LANG } from '../../i18n/routes'
import { usePageMeta } from '../../hooks/usePageMeta'
import { aboutPageJsonLd, breadcrumbListJsonLd } from '../../lib/jsonld'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'

/**
 * `/sobre` (PT) e `/en/about` (EN) — página de entidade / E-E-A-T (GEO fase 1).
 *
 * Explica quem somos, o que fazemos, como verificamos os criadores
 * (NIF, DGAV, documentos do canil), quem escreve e revê o conteúdo, como
 * nos financiamos e como contactar. É o destino de `Organization.sameAs`
 * (a par dos perfis sociais) e o `mainEntity` do `AboutPage` JSON-LD aponta
 * para o `Organization` global via `@id` (`#organization`).
 *
 * Copy 100% via `t()` — pt e en têm de ter o mesmo conjunto de chaves
 * (`i18n.test.ts` garante a paridade).
 */
export function AboutPage() {
  const { locale, t } = useLocale()
  const aboutPath = locale === 'en' ? '/en/about' : '/sobre'
  const homePath = locale === 'en' ? '/en' : '/'

  const breadcrumbs: BreadcrumbItem[] = [
    { name: t('blog.breadcrumbHome'), path: homePath },
    { name: t('about.breadcrumb'), path: aboutPath },
  ]

  usePageMeta({
    title: t('about.metaTitle'),
    description: t('about.metaDescription'),
    canonicalPath: '/sobre',
    jsonLd: [
      aboutPageJsonLd({
        path: aboutPath,
        name: t('about.metaTitle'),
        description: t('about.metaDescription'),
        inLanguage: HTML_LANG[locale],
      }),
      breadcrumbListJsonLd(breadcrumbs, HTML_LANG[locale]),
    ],
  })

  return (
    <div className="page-container">
      <div className="mx-auto max-w-3xl">
        <Breadcrumbs items={breadcrumbs} className="mb-6" />

        <header className="border-b border-line pb-8">
          <span className="eyebrow">{t('about.eyebrow')}</span>
          <h1 className="mt-3 font-serif text-3xl leading-tight text-ink sm:text-4xl">
            {t('about.title')} <em className="italic text-caramel-500">{t('about.titleEm')}</em>
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-muted">{t('about.lede')}</p>
        </header>

        <article className="mt-10 space-y-10">
          <section aria-labelledby="about-who" data-testid="about-who">
            <h2 id="about-who" className="font-serif text-2xl leading-snug text-ink">
              {t('about.whoTitle')}
            </h2>
            <p className="mt-3 leading-[1.75] text-ink">{t('about.whoBody1')}</p>
            <p className="mt-3 leading-[1.75] text-muted">{t('about.whoBody2')}</p>
          </section>

          <section aria-labelledby="about-do" data-testid="about-do">
            <h2 id="about-do" className="font-serif text-2xl leading-snug text-ink">
              {t('about.doTitle')}
            </h2>
            <p className="mt-3 leading-[1.75] text-ink">{t('about.doBody')}</p>
          </section>

          <section
            aria-labelledby="about-verify"
            data-testid="about-verification"
            className="border border-line bg-surface p-6 sm:p-8"
          >
            <h2 id="about-verify" className="font-serif text-2xl leading-snug text-ink">
              {t('about.verifyTitle')}
            </h2>
            <p className="mt-3 leading-relaxed text-ink">{t('about.verifyIntro')}</p>
            <ul className="mt-4 list-disc space-y-2 pl-6 text-ink marker:text-caramel-500">
              <li>{t('about.verifyItem1')}</li>
              <li>{t('about.verifyItem2')}</li>
              <li>{t('about.verifyItem3')}</li>
              <li>{t('about.verifyItem4')}</li>
            </ul>
            <p className="mt-4 text-sm leading-relaxed text-muted">{t('about.verifyNote')}</p>
          </section>

          <section aria-labelledby="about-editorial" data-testid="about-editorial">
            <h2 id="about-editorial" className="font-serif text-2xl leading-snug text-ink">
              {t('about.editorialTitle')}
            </h2>
            <p className="mt-3 leading-[1.75] text-ink">{t('about.editorialBody')}</p>
            <p className="mt-4 text-sm">
              <Link
                to="/blog"
                className="text-caramel-700 underline decoration-caramel-500/40 underline-offset-4 hover:no-underline"
              >
                {t('about.blogLink')}
              </Link>
            </p>
          </section>

          <section aria-labelledby="about-funding" data-testid="about-funding">
            <h2 id="about-funding" className="font-serif text-2xl leading-snug text-ink">
              {t('about.fundingTitle')}
            </h2>
            <p className="mt-3 leading-[1.75] text-ink">{t('about.fundingBody')}</p>
          </section>

          <section
            aria-labelledby="about-contact"
            data-testid="about-contact"
            className="border-t border-line pt-8"
          >
            <h2 id="about-contact" className="font-serif text-2xl leading-snug text-ink">
              {t('about.contactTitle')}
            </h2>
            <p className="mt-3 leading-[1.75] text-ink">{t('about.contactBody')}</p>
            <p className="mt-4 text-sm">
              <a
                href="mailto:info@patacerta.pt"
                className="text-caramel-700 underline decoration-caramel-500/40 underline-offset-4 hover:no-underline"
              >
                info@patacerta.pt
              </a>
            </p>
            <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <li>
                <Link
                  to="/termos"
                  className="text-caramel-700 underline decoration-caramel-500/40 underline-offset-4 hover:no-underline"
                >
                  {t('about.termsLink')}
                </Link>
              </li>
              <li>
                <Link
                  to="/politica-privacidade"
                  className="text-caramel-700 underline decoration-caramel-500/40 underline-offset-4 hover:no-underline"
                >
                  {t('about.privacyLink')}
                </Link>
              </li>
              <li>
                <Link
                  to="/perguntas-frequentes"
                  className="text-caramel-700 underline decoration-caramel-500/40 underline-offset-4 hover:no-underline"
                >
                  {t('about.faqLink')}
                </Link>
              </li>
            </ul>
          </section>
        </article>
      </div>
    </div>
  )
}
