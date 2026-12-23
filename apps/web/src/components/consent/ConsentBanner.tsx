// ============================================
// PataCerta — Consent Banner (CMP)
// ============================================
//
// Banner fixed-bottom que aparece quando o utilizador ainda nao
// decidiu cookies para a versao actual. Tres botoes:
//  - "Aceitar todos"     -> analytics + marketing on
//  - "Rejeitar opcionais" -> so necessarios
//  - "Personalizar"      -> abre ConsentSettingsModal
//
// Persistencia e audit trail tratados em lib/consent.ts.

import { useEffect, useState } from 'react'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { acceptAll, needsDecision, rejectOptional, subscribe } from '../../lib/consent'
import { ConsentSettingsModal } from './ConsentSettingsModal'

export function ConsentBanner() {
  const { t } = useLocale()
  const [visible, setVisible] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    setVisible(needsDecision())
    const unsub = subscribe((state) => {
      setVisible(state.decision === null)
    })
    // Permite a outros componentes (ex.: Footer) abrirem o modal
    // de definicoes via custom event, sem precisar de context provider.
    const onOpen = () => setSettingsOpen(true)
    window.addEventListener('patacerta:open-consent-settings', onOpen)
    return () => {
      unsub()
      window.removeEventListener('patacerta:open-consent-settings', onOpen)
    }
  }, [])

  // Adiciona padding-bottom ao body quando o banner está visível para
  // evitar que se sobreponha ao conteúdo (ex.: hero no topo da página).
  // Mede a altura real do banner para cobrir todos os viewports.
  //
  // A medição TEM de reagir a alterações de tamanho, não ficar presa ao
  // primeiro commit em que o banner aparece: no mobile o texto quebra em
  // mais linhas (botões de 10px + wrap) e, sobretudo, as webfonts só chegam
  // depois do primeiro paint — o banner cresce de ~183px para ~212px e o
  // padding ficava 13px curto, com o rodapé parcialmente tapado. Sem
  // ResizeObserver o efeito só voltava a correr se `visible` mudasse, o que
  // nunca acontece enquanto o banner está aberto.
  useEffect(() => {
    if (!visible) {
      document.body.style.paddingBottom = ''
      return
    }

    const banner = document.querySelector<HTMLElement>(
      '[role="dialog"][aria-labelledby="consent-banner-title"]',
    )
    if (!banner) return

    const apply = () => {
      const height = banner.getBoundingClientRect().height
      // getBoundingClientRect devolve 0 enquanto o elemento ainda não foi
      // pintado; aplicar 0 removeria o padding e o rodapé ficaria tapado.
      if (height > 0) {
        document.body.style.paddingBottom = `${height + 16}px`
      }
    }

    apply()

    // Reage a: fontes que chegam tarde, texto que reflowa com outro idioma,
    // e resize/rotação do viewport.
    const ro = new ResizeObserver(apply)
    ro.observe(banner)
    if (document.fonts?.ready) {
      // `ready` resolve uma vez; descarta o retorno para o effect nao ficar
      // pendurado no cleanup (o padding e limpo no fim, nao por aqui).
      void document.fonts.ready.then(apply).catch(() => {})
    }
    window.addEventListener('resize', apply)

    return () => {
      ro.disconnect()
      window.removeEventListener('resize', apply)
      document.body.style.paddingBottom = ''
    }
  }, [visible])

  if (!visible) {
    return <ConsentSettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
  }

  async function handleAcceptAll() {
    setSubmitting(true)
    try {
      await acceptAll()
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRejectOptional() {
    setSubmitting(true)
    try {
      await rejectOptional()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby="consent-banner-title"
        aria-describedby="consent-banner-desc"
        className="fixed inset-x-0 bottom-0 z-[1000] max-h-[min(34rem,calc(100dvh-1rem))] overflow-y-auto border-t border-line bg-surface shadow-lift"
      >
        <div className="mx-auto max-w-5xl px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
          <div className="flex flex-col gap-2.5">
            <div className="min-w-0 max-w-full flex-1 break-words">
              <p
                id="consent-banner-title"
                className="text-[11px] uppercase tracking-caps text-subtle"
              >
                {t('consent.eyebrow')}
              </p>
              <h2 className="mt-1 font-serif text-lg text-ink">{t('consent.title')}</h2>
              <p id="consent-banner-desc" className="mt-1 text-sm leading-relaxed text-muted">
                {t('consent.desc')}{' '}
                <Link
                  to="/politica-privacidade"
                  className="underline underline-offset-2 hover:text-ink"
                >
                  {t('consent.learnMore')}
                </Link>
                .
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                disabled={submitting}
                className="btn-secondary min-w-0 flex-1 whitespace-nowrap px-2.5 py-2 text-[10px] sm:flex-none sm:px-4 sm:py-2.5 sm:text-sm"
              >
                {t('consent.customize')}
              </button>
              <button
                type="button"
                onClick={handleRejectOptional}
                disabled={submitting}
                className="btn-secondary min-w-0 flex-1 whitespace-nowrap px-2.5 py-2 text-[10px] sm:flex-none sm:px-4 sm:py-2.5 sm:text-sm"
              >
                {t('consent.rejectOptional')}
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                disabled={submitting}
                className="btn-primary min-w-0 flex-1 whitespace-nowrap px-2.5 py-2 text-[10px] sm:flex-none sm:px-4 sm:py-2.5 sm:text-sm"
              >
                {t('consent.acceptAll')}
              </button>
            </div>
          </div>
        </div>
      </div>
      <ConsentSettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  )
}
