import { Link as RouterLink } from 'react-router-dom'
import { useLocale } from './LocaleContext'
import { rememberLocale, type Locale } from './routes'

interface LanguageSwitcherProps {
  className?: string
}

/**
 * Switcher "PT | EN". Navega para a rota equivalente no outro idioma
 * preservando query string e hash; persiste a preferência em localStorage
 * (não força redirect automático no `/`).
 */
export function LanguageSwitcher({ className = '' }: LanguageSwitcherProps) {
  const { locale, t, switchLocalePath } = useLocale()

  const itemClass = (target: Locale) =>
    `px-1 transition-colors ${locale === target ? 'text-caramel-500' : 'text-muted hover:text-ink'}`

  function handleClick(target: Locale) {
    rememberLocale(target)
    // Se já estamos no locale pedido, apenas voltar ao topo.
    if (target === locale) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
    }
  }

  return (
    <nav
      aria-label={t('lang.switcherLabel')}
      className={`flex items-center gap-1 text-[11px] font-medium uppercase tracking-caps ${className}`}
    >
      <RouterLink
        to={switchLocalePath('pt')}
        hrefLang="pt-PT"
        lang="pt-PT"
        aria-label={t('lang.ptAria')}
        aria-current={locale === 'pt' ? 'true' : undefined}
        onClick={() => handleClick('pt')}
        className={itemClass('pt')}
        data-testid="lang-switcher-pt"
      >
        PT
      </RouterLink>
      <span aria-hidden="true" className="text-line">
        |
      </span>
      <RouterLink
        to={switchLocalePath('en')}
        hrefLang="en"
        lang="en"
        aria-label={t('lang.enAria')}
        aria-current={locale === 'en' ? 'true' : undefined}
        onClick={() => handleClick('en')}
        className={itemClass('en')}
        data-testid="lang-switcher-en"
      >
        EN
      </RouterLink>
    </nav>
  )
}
