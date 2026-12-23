import { Link as RouterLink } from 'react-router-dom'
import { useLocale } from './LocaleContext'
import { rememberLocale, type Locale } from './routes'
import { useAuth } from '../hooks/useAuth'
import { api } from '../lib/api'

interface LanguageSwitcherProps {
  className?: string
}

/**
 * Switcher "PT | EN". Navega para a rota equivalente no outro idioma
 * preservando query string e hash; persiste a preferência em localStorage
 * (não força redirect automático no `/`).
 *
 * Com sessão iniciada, sincroniza também `User.locale` na API
 * (`PATCH /api/users/me`) para que os emails transaccionais saiam no idioma
 * escolhido (best-effort: uma falha de rede não bloqueia a navegação).
 */
export function LanguageSwitcher({ className = '' }: LanguageSwitcherProps) {
  const { locale, t, switchLocalePath } = useLocale()
  const { user, updateUser } = useAuth()

  const itemClass = (target: Locale) =>
    `px-1 transition-colors ${locale === target ? 'text-caramel-500' : 'text-muted hover:text-ink'}`

  function handleClick(target: Locale) {
    rememberLocale(target)
    if (user && target !== locale) {
      updateUser({ ...user, locale: target })
      void api.patch('/users/me', { locale: target }).catch(() => undefined)
    }
    // Se já estamos no locale pedido, apenas voltar ao topo.
    if (target === locale) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
    }
  }

  const renderItem = (target: Locale, hreflang: string, label: string, ariaKey: string) => {
    const content = <span lang={hreflang}>{label}</span>
    // O idioma activo é um botão (não um link para o mesmo URL): evita
    // duplicar `a[href="/rota"]` no header/footer (specs de blog/feedback
    // usam esse locator) e não é uma navegação.
    if (locale === target) {
      return (
        <button
          type="button"
          onClick={() => handleClick(target)}
          aria-label={t(ariaKey)}
          aria-pressed="true"
          data-testid={`lang-switcher-${target}`}
          className={itemClass(target)}
        >
          {content}
        </button>
      )
    }
    return (
      <RouterLink
        to={switchLocalePath(target)}
        hrefLang={hreflang}
        lang={hreflang}
        aria-label={t(ariaKey)}
        onClick={() => handleClick(target)}
        className={itemClass(target)}
        data-testid={`lang-switcher-${target}`}
      >
        {content}
      </RouterLink>
    )
  }

  return (
    <nav
      aria-label={t('lang.switcherLabel')}
      className={`flex items-center gap-1 text-[11px] font-medium uppercase tracking-caps ${className}`}
    >
      {renderItem('pt', 'pt-PT', 'PT', 'lang.ptAria')}
      <span aria-hidden="true" className="text-line">
        |
      </span>
      {renderItem('en', 'en', 'EN', 'lang.enAria')}
    </nav>
  )
}
