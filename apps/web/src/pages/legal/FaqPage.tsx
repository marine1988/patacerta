import { Card } from '../../components/ui'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { HTML_LANG } from '../../i18n/routes'
import { usePageMeta } from '../../hooks/usePageMeta'
import { faqPageJsonLd, breadcrumbListJsonLd } from '../../lib/jsonld'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'
import { FaqEnContent, LegalBreadcrumbsEn } from './legalEn'

/**
 * Página de Perguntas Frequentes — pensada para SEO/GEO. Cada pergunta
 * é também emitida em JSON-LD (FAQPage), o que permite que apareça em
 * "rich results" do Google e seja directamente citada por motores
 * generativos (ChatGPT Search, Perplexity, Google AI Overviews).
 *
 * As perguntas vivem em `lib/faq.ts` (fonte única): o `llms-full.txt` gerado
 * no build lê a mesma lista, por isso o texto citado por LLMs e o da página
 * nunca divergem. Ver docs/SEO.md §13.
 */
import { FAQS, FAQS_EN } from '../../lib/faq'

export function FaqPage() {
  const { locale } = useLocale()
  const breadcrumbs: BreadcrumbItem[] =
    locale === 'en'
      ? LegalBreadcrumbsEn({ label: 'Frequently Asked Questions', path: '/perguntas-frequentes' })
      : [
          { name: 'Início', path: '/' },
          { name: 'Perguntas Frequentes', path: '/perguntas-frequentes' },
        ]
  usePageMeta({
    title: locale === 'en' ? 'Frequently Asked Questions' : 'Perguntas Frequentes',
    description:
      locale === 'en'
        ? 'Answers to the most common questions about verified breeders, dog services, responsible adoption, pedigree registration and how PataCerta works.'
        : 'Respostas às perguntas mais frequentes sobre criadores verificados, serviços para cães, adopção responsável, registo de pedigrees e o funcionamento da PataCerta.',
    canonicalPath: '/perguntas-frequentes',
    jsonLd: [
      faqPageJsonLd(locale === 'en' ? FAQS_EN : FAQS, HTML_LANG[locale]),
      breadcrumbListJsonLd(breadcrumbs),
    ],
  })

  if (locale === 'en') {
    return (
      <div className="page-container">
        <Breadcrumbs items={breadcrumbs} className="mx-auto mb-6 max-w-3xl" />
        <Card className="mx-auto max-w-3xl p-8">
          <FaqEnContent />
        </Card>
      </div>
    )
  }

  return (
    <div className="page-container">
      <Breadcrumbs items={breadcrumbs} className="mx-auto mb-6 max-w-3xl" />
      <Card className="mx-auto max-w-3xl p-8">
        <h1 className="mb-3 font-serif text-2xl font-bold text-ink">Perguntas Frequentes</h1>
        <p className="mb-8 text-muted">
          Tudo o que precisa de saber sobre criadores verificados, serviços para cães e como
          funciona a PataCerta em Portugal.
        </p>

        <div className="space-y-6">
          {FAQS.map((faq) => (
            <section key={faq.question}>
              <h2 className="mb-2 text-lg font-semibold text-ink">{faq.question}</h2>
              <p className="leading-relaxed text-muted">{faq.answer}</p>
            </section>
          ))}
        </div>

        <div className="mt-10 border-t border-line pt-6 text-sm text-subtle">
          <p>
            Não encontrou a resposta? Consulte os nossos{' '}
            <Link to="/termos" className="text-caramel-700 underline hover:no-underline">
              Termos e Condições
            </Link>{' '}
            ou a{' '}
            <Link
              to="/politica-privacidade"
              className="text-caramel-700 underline hover:no-underline"
            >
              Política de Privacidade
            </Link>
            .
          </p>
        </div>
      </Card>
    </div>
  )
}
