import type { ReactNode } from 'react'
import { Link } from '../../i18n/LocalizedLink'
import type { BreadcrumbItem } from '../../components/shared/Breadcrumbs'

/**
 * Versões inglesas das páginas legais (PATA-I18N-3).
 *
 * Decisão: o texto legal PT vive inalterado no JSX de cada página (é a
 * versão que prevalece); o texto EN — que é prosa jurídica extensa, não
 * "copy de UI" — vive aqui, estruturado por secções, para não duplicar o
 * PT no dicionário e não misturar documentos com strings de interface.
 * Todas as páginas EN mostram no topo o aviso de cortesia + link para a
 * versão portuguesa (obrigatório — ver docs/I18N.md).
 */

export function LegalTranslationNotice({ ptHref }: { ptHref: string }) {
  return (
    <div
      role="note"
      data-testid="legal-translation-notice"
      className="mb-6 rounded-lg border border-caramel-500/40 bg-caramel-500/10 p-4 text-sm text-ink"
    >
      <p>
        This is a courtesy translation. In case of any discrepancy, the Portuguese version prevails.{' '}
        <a href={ptHref} className="link-inline font-medium" hrefLang="pt-PT" lang="pt-PT">
          Ver a versão portuguesa
        </a>
        .
      </p>
    </div>
  )
}

function EnSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-lg font-semibold text-ink">{title}</h2>
      {children}
    </section>
  )
}

export function TermsEnContent() {
  return (
    <>
      <LegalTranslationNotice ptHref="/termos" />
      <h1 className="mb-6 font-serif text-2xl font-bold text-ink">Terms and Conditions</h1>
      <p className="mb-8 text-sm text-subtle">Last updated: January 2025</p>

      <EnSection title="1. Purpose">
        <p className="leading-relaxed text-muted">
          PataCerta is an online platform that connects pet owners with verified breeders and dog
          service providers in Portugal. These terms govern access to and use of the platform by
          breeders, service providers and owners.
        </p>
      </EnSection>

      <EnSection title="2. Registration and account">
        <ul className="list-disc space-y-1 pl-6 text-muted">
          <li>Registration is free and requires accurate, up-to-date information</li>
          <li>Each user may hold only one account</li>
          <li>Users are responsible for keeping their credentials secure</li>
          <li>
            Breeders must provide a valid Portuguese tax number (NIF) and DGAV documentation where
            applicable
          </li>
        </ul>
      </EnSection>

      <EnSection title="3. Breeder verification">
        <p className="leading-relaxed text-muted">
          PataCerta checks the documentation submitted by breeders but does not guarantee the
          quality of the services provided. Verification confirms only that the breeder submitted
          valid documentation at the time of submission.
        </p>
      </EnSection>

      <EnSection title="4. Reviews and content">
        <ul className="list-disc space-y-1 pl-6 text-muted">
          <li>Reviews must be honest and based on real experience</li>
          <li>Offensive, defamatory or third-party-infringing content is prohibited</li>
          <li>
            PataCerta reserves the right to moderate or remove content that breaches these rules
          </li>
          <li>Breeders and service providers may reply to reviews</li>
        </ul>
      </EnSection>

      <EnSection title="5. Liability">
        <p className="leading-relaxed text-muted">
          PataCerta provides the platform and is not a party to any transaction between owners,
          breeders and service providers. We are not responsible for disputes, damages or losses
          arising from interactions between users.
        </p>
      </EnSection>

      <EnSection title="6. Suspension and deletion">
        <p className="leading-relaxed text-muted">
          We reserve the right to suspend or delete accounts that breach these terms. You may
          request deletion of your account at any time from your dashboard.
        </p>
      </EnSection>

      <EnSection title="7. Governing law">
        <p className="leading-relaxed text-muted">
          These terms are governed by Portuguese law. Any dispute shall be submitted to the
          competent courts of Portugal.
        </p>
      </EnSection>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-ink">8. Contact</h2>
        <p className="leading-relaxed text-muted">
          For questions about these terms, contact us at{' '}
          <a href="mailto:suporte@patacerta.pt" className="link-inline">
            suporte@patacerta.pt
          </a>
          .
        </p>
      </section>
    </>
  )
}

export function PrivacyEnContent() {
  return (
    <>
      <LegalTranslationNotice ptHref="/politica-privacidade" />
      <h1 className="mb-6 font-serif text-2xl font-bold text-ink">Privacy Policy</h1>
      <p className="mb-8 text-sm text-subtle">Last updated: 30 April 2026</p>

      <EnSection title="1. Data controller">
        <p className="leading-relaxed text-muted">
          PataCerta is the controller of the personal data collected through this platform, in
          accordance with the General Data Protection Regulation (GDPR) — Regulation (EU) 2016/679 —
          and Portuguese Law no. 58/2019.
        </p>
      </EnSection>

      <EnSection title="2. Data collected">
        <p className="mb-2 leading-relaxed text-muted">We collect the following personal data:</p>
        <ul className="list-disc space-y-1 pl-6 text-muted">
          <li>Name, email and phone number (at registration)</li>
          <li>Tax number (NIF) and DGAV number (for breeders)</li>
          <li>Verification documents (licences, certificates)</li>
          <li>Reviews and messages sent on the platform</li>
          <li>Usage data and IP address (for security)</li>
        </ul>
      </EnSection>

      <EnSection title="3. Purposes of processing">
        <p className="leading-relaxed text-muted">
          Data is processed for: user account management, breeder verification, communication
          between users, content moderation, compliance with legal obligations and service
          improvement.
        </p>
      </EnSection>

      <EnSection title="4. Data subject rights">
        <p className="mb-2 leading-relaxed text-muted">Under the GDPR, you have the right to:</p>
        <ul className="list-disc space-y-1 pl-6 text-muted">
          <li>Access your personal data</li>
          <li>Request rectification of inaccurate data</li>
          <li>Request erasure of your data</li>
          <li>Request data portability</li>
          <li>Withdraw consent at any time</li>
          <li>Lodge a complaint with the CNPD (Portuguese data protection authority)</li>
        </ul>
        <p className="mt-2 leading-relaxed text-muted">
          You can exercise these rights from your dashboard or by contacting us directly.
        </p>
      </EnSection>

      <EnSection title="5. Cookies and similar technologies">
        <p className="mb-2 leading-relaxed text-muted">
          We use cookies and equivalent technologies (localStorage) for the operation of the site
          and, with your express consent, for analytics and advertising. Before any non-essential
          cookie is enabled, we ask for your consent through the notice shown on your first visit.
        </p>
        <p className="mb-2 leading-relaxed text-muted">We divide cookies into three categories:</p>
        <ul className="list-disc space-y-1 pl-6 text-muted">
          <li>
            <strong className="text-ink">Strictly necessary</strong> — session, security and minimum
            preferences. These cannot be disabled.
          </li>
          <li>
            <strong className="text-ink">Analytics</strong> — help us understand how the site is
            used, in an aggregated and anonymous way.
          </li>
          <li>
            <strong className="text-ink">Marketing and advertising</strong> — allow relevant ads to
            be shown through Google AdSense, based on your activity. Without this consent, we show
            only generic (non-personalised) ads.
          </li>
        </ul>
        <p className="mt-2 leading-relaxed text-muted">
          You can change your decision at any time by clicking{' '}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('patacerta:open-consent-settings'))}
            className="link-inline"
          >
            Cookie settings
          </button>{' '}
          (also available in the footer). For GDPR audit purposes, we keep an anonymised record of
          consent decisions (date, policy version, accepted categories) linked to a random local
          identifier — never to direct personal data.
        </p>
      </EnSection>

      <EnSection title="6. Data retention">
        <p className="leading-relaxed text-muted">
          Personal data is kept for as long as the account is active. After account deletion, data
          is pseudonymised as required by law, and audit records are kept for a maximum period of 5
          years. Cookie consent records are kept for the same period as evidence of compliance to
          the CNPD.
        </p>
      </EnSection>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-ink">7. Contact</h2>
        <p className="leading-relaxed text-muted">
          For privacy questions, contact us at{' '}
          <a href="mailto:privacidade@patacerta.pt" className="link-inline">
            privacidade@patacerta.pt
          </a>
          .
        </p>
      </section>
    </>
  )
}

export function PaymentTermsEnContent() {
  return (
    <>
      <LegalTranslationNotice ptHref="/termos-pagamento" />
      <h1 className="mb-6 font-serif text-2xl font-bold text-ink">
        Payment Terms — Featured Slots in the Simulator
      </h1>
      <p className="mb-8 text-sm text-subtle">Last updated: May 2026</p>

      <EnSection title="1. What a featured slot is">
        <p className="leading-relaxed text-muted">
          A <strong>featured slot</strong> is a paid placement in the PataCerta breed simulator.
          When a user visits a breed page, they first see breeders of that breed with an active
          featured slot, followed by the remaining results ranked organically (verification,
          distance, reviews).
        </p>
        <p className="mt-3 leading-relaxed text-muted">
          Featured slots are <strong>optional</strong>. Presence on PataCerta, the verification
          badge and appearance in organic results are entirely free.
        </p>
      </EnSection>

      <EnSection title="2. Price and duration">
        <ul className="list-disc space-y-1 pl-6 text-muted">
          <li>
            <strong>Price:</strong> €10.00 per slot, per breed, per period (VAT included at the rate
            in force in Portugal).
          </li>
          <li>
            <strong>Duration:</strong> 30 consecutive days from payment confirmation.
          </li>
          <li>
            <strong>Limit per breed:</strong> at most 3 active featured slots at the same time per
            breed. When all 3 places are taken, new requests for that breed are temporarily
            unavailable until one of them expires.
          </li>
          <li>
            <strong>No automatic renewal:</strong> the slot ends automatically after 30 days. To
            remain featured, you need to buy a new period.
          </li>
        </ul>
      </EnSection>

      <EnSection title="3. Payment methods">
        <p className="leading-relaxed text-muted">
          Payment is processed by <strong>Stripe Payments Europe, Ltd.</strong>, a payment service
          provider authorised by the Irish regulator. PataCerta <strong>does not store</strong> card
          data or banking credentials.
        </p>
        <p className="mt-3 leading-relaxed text-muted">Available methods:</p>
        <ul className="mt-2 list-disc space-y-1 pl-6 text-muted">
          <li>Credit or debit card (Visa, Mastercard, American Express)</li>
          <li>Multibanco (reference valid for the period set by Stripe)</li>
          <li>MB WAY</li>
          <li>Google Pay (where supported by the device)</li>
        </ul>
        <p className="mt-3 leading-relaxed text-muted">
          Multibanco and MB WAY payments may take from a few minutes to a few hours to be confirmed.
          The slot is only activated <strong>after the payment is confirmed</strong> by Stripe — not
          at the moment the reference is generated.
        </p>
      </EnSection>

      <EnSection title="4. Activation of the slot">
        <ul className="list-disc space-y-1 pl-6 text-muted">
          <li>
            When you start a payment, we create a slot in the <em>pending</em> state, which holds
            one of the 3 places for the breed for up to 24 hours.
          </li>
          <li>
            As soon as Stripe confirms the payment, the slot becomes <em>active</em> and the 30-day
            period starts.
          </li>
          <li>
            If the payment fails or expires (reference not paid in time, card declined), the slot is
            released and you can buy again.
          </li>
          <li>
            You will receive a confirmation email with the Stripe receipt as soon as the payment is
            processed.
          </li>
        </ul>
      </EnSection>

      <EnSection title="5. Refund policy">
        <p className="leading-relaxed text-muted">
          Featured slots are a digital service performed immediately. Under{' '}
          <strong>Article 17(1)(m)</strong> of Portuguese Decree-Law no. 24/2014 (consumer rights in
          distance contracts), the right of withdrawal <strong>does not apply</strong> to digital
          services whose performance has begun with the consumer's prior express consent.
        </p>
        <p className="mt-3 leading-relaxed text-muted">
          Without prejudice to the above, PataCerta will issue full refunds in the following cases:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-6 text-muted">
          <li>Technical error preventing the activation or correct display of the paid slot</li>
          <li>Duplicate charge due to a system failure</li>
          <li>Suspension of the breeder account for reasons not attributable to the breeder</li>
        </ul>
        <p className="mt-3 leading-relaxed text-muted">
          Refund requests must be made in writing to{' '}
          <a href="mailto:suporte@patacerta.pt" className="link-inline">
            suporte@patacerta.pt
          </a>{' '}
          within 14 days of the event. Refunds are credited to the original payment method within 5
          to 10 business days (depending on Stripe and the issuing bank).
        </p>
      </EnSection>

      <EnSection title="6. Invoicing and VAT">
        <ul className="list-disc space-y-1 pl-6 text-muted">
          <li>
            The €10.00 price includes VAT at the rate in force in Portugal (currently 23%), where
            applicable.
          </li>
          <li>The receipt issued by Stripe (sent by email) serves as proof of payment.</li>
          <li>
            To receive an invoice with your NIF, enter it in your breeder profile before completing
            the purchase. The invoice is issued by PataCerta and sent by email within 5 business
            days of payment confirmation.
          </li>
        </ul>
      </EnSection>

      <EnSection title="7. Slot content">
        <p className="leading-relaxed text-muted">
          The content shown in the slot is that of the public breeder profile (name, badge, address,
          phone, breeds). PataCerta reserves the right to remove or suspend slots whose profile
          breaches the general{' '}
          <Link to="/termos" className="link-inline">
            Terms and Conditions
          </Link>{' '}
          (false information, animal welfare violations, offensive content). In such cases there is
          no refund for the remaining time.
        </p>
      </EnSection>

      <EnSection title="8. Metrics and performance">
        <p className="leading-relaxed text-muted">
          PataCerta records impressions and clicks on active slots for aggregated statistical
          purposes. These metrics are available to the breeder in their dashboard. PataCerta{' '}
          <strong>does not guarantee</strong> a minimum number of impressions, clicks or contacts
          resulting from the slot — the outcome depends on the organic traffic for the breed and the
          quality of the profile.
        </p>
      </EnSection>

      <EnSection title="9. Changes to these terms">
        <p className="leading-relaxed text-muted">
          PataCerta may update these terms to reflect changes in price, functionality or legal
          compliance. Slots already purchased are governed by the terms in force at the time of
          purchase. Future changes apply only to new slots.
        </p>
      </EnSection>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-ink">10. Contact</h2>
        <p className="leading-relaxed text-muted">
          For questions about payments, invoicing or refunds, contact us at{' '}
          <a href="mailto:suporte@patacerta.pt" className="link-inline">
            suporte@patacerta.pt
          </a>
          . For questions about the payment processing itself, you can also contact Stripe at{' '}
          <a
            href="https://support.stripe.com"
            target="_blank"
            rel="noopener noreferrer"
            className="link-inline"
          >
            support.stripe.com
          </a>
          .
        </p>
      </section>
    </>
  )
}

export interface FaqEnEntry {
  question: string
  answer: string
}

export const FAQS_EN: FaqEnEntry[] = [
  {
    question: 'What is PataCerta?',
    answer:
      'PataCerta is an online directory that connects owners with verified dog breeders and dog service providers — training, grooming, boarding and transport — in Portugal. Every professional submits documentation that is checked.',
  },
  {
    question: 'What does "verified breeder" mean on PataCerta?',
    answer:
      'A verified breeder has submitted valid documentation (tax number NIF, DGAV — the Portuguese food and veterinary authority — number where applicable, and kennel details) which has been reviewed by the PataCerta team. Verification confirms the documentation at the time of submission; it is not a quality certification.',
  },
  {
    question: 'How do I check whether a breeder is legal in Portugal?',
    answer:
      'In Portugal, breeders selling litters must be registered with DGAV and hold a valid tax number. You can ask the breeder for their DGAV number and confirm it on the official portal. On PataCerta, the "verified" badge means that this information was submitted.',
  },
  {
    question: 'Does PataCerta charge any commission on buying a dog?',
    answer:
      'No. PataCerta is only a directory connecting owners with breeders and service providers. The entire transaction takes place directly between the parties, with no financial intermediation by the platform.',
  },
  {
    question: 'Can I list on PataCerta for free?',
    answer:
      'Yes. Creating an account, publishing a breeder profile and listing services are free. Paid featured slots in the breed simulator are optional and only give the profile more visibility.',
  },
  {
    question: 'How do I review a breeder or a service?',
    answer:
      'After contacting a breeder or provider through PataCerta and exchanging a few messages, you can leave a public 1 to 5-star review with a comment. You can only review someone you have contacted, so that reviews reflect real experiences.',
  },
  {
    question: 'What are the CPC and the FCI?',
    answer:
      'The CPC (Portuguese Kennel Club) is the national body recognised by the FCI (Fédération Cynologique Internationale) for pedigree registration in Portugal. Membership of these bodies is an indicator of seriousness in selective breeding, but it is not mandatory.',
  },
  {
    question: 'Does PataCerta support adoption?',
    answer:
      'PataCerta focuses on responsible breeders and dog services. We support responsible adoption and always recommend considering animal welfare charities before buying. We are studying ways to integrate adoption into the platform in a future phase.',
  },
  {
    question: 'How do I contact a breeder or advertiser?',
    answer:
      'Every breeder profile and service listing has a "Send message" button that opens an internal conversation on PataCerta. We do not share direct contact details without your consent.',
  },
  {
    question: 'Is my personal data safe?',
    answer:
      'Yes. PataCerta complies with the GDPR: see our Privacy Policy to learn what data we collect, who we share it with and how to exercise your rights (access, rectification, erasure).',
  },
]

export function FaqEnContent() {
  return (
    <>
      <LegalTranslationNotice ptHref="/perguntas-frequentes" />
      <h1 className="mb-3 font-serif text-2xl font-bold text-ink">Frequently Asked Questions</h1>
      <p className="mb-8 text-muted">
        Everything you need to know about verified breeders, dog services and how PataCerta works in
        Portugal.
      </p>

      <div className="space-y-6">
        {FAQS_EN.map((faq) => (
          <section key={faq.question}>
            <h2 className="mb-2 text-lg font-semibold text-ink">{faq.question}</h2>
            <p className="leading-relaxed text-muted">{faq.answer}</p>
          </section>
        ))}
      </div>

      <div className="mt-10 border-t border-line pt-6 text-sm text-subtle">
        <p>
          Didn't find the answer? Read our{' '}
          <Link to="/termos" className="text-caramel-700 underline hover:no-underline">
            Terms and Conditions
          </Link>{' '}
          or our{' '}
          <Link
            to="/politica-privacidade"
            className="text-caramel-700 underline hover:no-underline"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </>
  )
}

export function LegalBreadcrumbsEn({
  label,
  path,
}: {
  label: string
  path: string
}): BreadcrumbItem[] {
  return [
    { name: 'Home', path: '/' },
    { name: label, path },
  ]
}
