import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useLocation, useNavigate, type NavigateOptions, type To } from 'react-router-dom'
import { HTML_LANG, localeFromPath, localizePath, type Locale } from './routes'
import { translate } from './dictionary'

/**
 * Destinos explícitos do language switcher para a rota actual. Usado por
 * páginas cujo equivalente noutro idioma não é o mesmo path (ex.: artigo do
 * blog com slug traduzido diferente). `path` é o pathname normalizado (forma
 * PT) a que se aplica; fora dessa rota o override é ignorado.
 */
export interface LocaleSwitchOverride {
  path: string
  targets: Partial<Record<Locale, string>>
}

export interface LocaleContextValue {
  /** Locale actual, derivado do URL (fonte de verdade). */
  locale: Locale
  /** Valor para `html[lang]` (`pt-PT` / `en`). */
  htmlLang: string
  /** Traduz uma chave do dicionário do locale actual. */
  t: (key: string, vars?: Record<string, string | number>) => string
  /** Localiza um path (canónico em qualquer locale) para o locale actual. */
  localizePath: (path: string) => string
  /** Path equivalente no locale pedido (usado pelo switcher/SEO). */
  pathForLocale: (locale: Locale, path?: string) => string
  /** Path do switcher para o locale pedido, preservando query/hash actuais. */
  switchLocalePath: (target: Locale) => string
  /** Pathname normalizado para a forma PT (comparações de rota activa). */
  normalizedPathname: string
  /** Regista destinos explícitos do switcher para a rota actual (`null` limpa). */
  setLocaleSwitchOverride: (override: LocaleSwitchOverride | null) => void
}

const LocaleContext = createContext<LocaleContextValue | null>(null)

function buildValue(
  locale: Locale,
  pathname: string,
  search: string,
  hash: string,
  switchOverride: LocaleSwitchOverride | null,
  setLocaleSwitchOverride: (override: LocaleSwitchOverride | null) => void,
): LocaleContextValue {
  const t = (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars)
  const normalizedPathname = localizePath(pathname, 'pt')
  const overrideTargets =
    switchOverride && switchOverride.path === normalizedPathname ? switchOverride.targets : null
  return {
    locale,
    htmlLang: HTML_LANG[locale],
    t,
    localizePath: (path: string) => localizePath(path, locale),
    pathForLocale: (target: Locale, path?: string) => localizePath(path ?? pathname, target),
    switchLocalePath: (target: Locale) =>
      overrideTargets?.[target] ?? localizePath(`${pathname}${search}${hash}`, target),
    normalizedPathname,
    setLocaleSwitchOverride,
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const location = useLocation()
  const locale = localeFromPath(location.pathname)
  const [switchOverride, setSwitchOverride] = useState<LocaleSwitchOverride | null>(null)
  const setLocaleSwitchOverride = useCallback(
    (override: LocaleSwitchOverride | null) => setSwitchOverride(override),
    [],
  )

  // `<html lang>` acompanha o locale do URL (leitores de ecrã, tradução, SEO).
  useEffect(() => {
    document.documentElement.setAttribute('lang', HTML_LANG[locale])
  }, [locale])

  const value = useMemo(
    () =>
      buildValue(
        locale,
        location.pathname,
        location.search,
        location.hash,
        switchOverride,
        setLocaleSwitchOverride,
      ),
    [
      locale,
      location.pathname,
      location.search,
      location.hash,
      switchOverride,
      setLocaleSwitchOverride,
    ],
  )

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
}

const noopSetLocaleSwitchOverride = () => undefined

/**
 * Valor de fallback quando não há `LocaleProvider` (ex.: testes isolados de
 * componentes que não montam um Router). Deriva o locale de `window.location`
 * sem chamar `useLocation()` — esse hook rebentaria fora de um `<Router>`.
 */
function fallbackLocaleValue(): LocaleContextValue {
  if (typeof window === 'undefined') {
    return buildValue('pt', '/', '', '', null, noopSetLocaleSwitchOverride)
  }
  const { pathname, search, hash } = window.location
  return buildValue(
    localeFromPath(pathname),
    pathname,
    search,
    hash,
    null,
    noopSetLocaleSwitchOverride,
  )
}

/**
 * Hook de locale. Se não houver `LocaleProvider` (ex.: testes isolados),
 * deriva o locale do URL actual — nunca rebenta.
 */
export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext)
  return ctx ?? fallbackLocaleValue()
}

/** `useNavigate` que localiza automaticamente paths internos. */
export function useLocalizedNavigate() {
  const navigate = useNavigate()
  const { localizePath: localize } = useLocale()
  return useCallback(
    (to: To, options?: NavigateOptions) => {
      if (typeof to === 'string') {
        navigate(localize(to), options)
      } else {
        navigate(
          {
            ...to,
            pathname: to.pathname ? localize(to.pathname) : to.pathname,
          },
          options,
        )
      }
    },
    [navigate, localize],
  )
}
