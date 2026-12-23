import { useEffect, useRef } from 'react'
import { SITE_NAME, DEFAULT_OG_IMAGE, absoluteUrl, canonicalUrlFromPath } from '../lib/seo'
import { localizePath, OG_LOCALE, type Locale } from '../i18n/routes'
import { useLocale } from '../i18n/LocaleContext'

/**
 * Hook completo de SEO/Open Graph/Twitter/canonical/hreflang/JSON-LD que gere
 * `document.head` de forma segura com React. Cada página pública deve
 * chamá-lo **uma vez** com os dados reais.
 *
 * Estratégia: elementos são criados uma única vez (lazy init) e nunca
 * removidos do DOM — apenas os seus atributos são actualizados. Nos
 * cleanups, restauram-se os valores anteriores. Isto elimina o bug de
 * "Failed to execute removeChild on Node" que ocorria quando o React
 * desmontava/remontava componentes e o cleanup tentava remover elementos
 * que já não estavam no DOM ou que o React já tinha removido.
 *
 * i18n: `canonicalPath` é um path canónico independente do idioma (ex.:
 * `/pesquisar`); o canonical/og:url saem no locale actual e os `<link
 * rel="alternate" hreflang>` cobrem pt-PT, en e x-default (→ PT).
 */
export interface PageMetaOptions {
  title: string
  description?: string
  canonicalPath?: string
  imageUrl?: string
  type?: string
  noIndex?: boolean
  jsonLd?: object | object[]
}

function ensureMetaByName(name: string): HTMLMetaElement {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute('name', name)
    el.setAttribute('data-managed', 'patacerta')
    document.head.appendChild(el)
  }
  return el
}

function ensureMetaByProperty(property: string): HTMLMetaElement {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[property="${property}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute('property', property)
    el.setAttribute('data-managed', 'patacerta')
    document.head.appendChild(el)
  }
  return el
}

function ensureCanonical(): HTMLLinkElement {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'canonical')
    el.setAttribute('data-managed', 'patacerta')
    document.head.appendChild(el)
  }
  return el
}

function ensureAlternate(hreflang: string): HTMLLinkElement {
  let el = document.head.querySelector<HTMLLinkElement>(
    `link[rel="alternate"][hreflang="${hreflang}"]`,
  )
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', 'alternate')
    el.setAttribute('hreflang', hreflang)
    el.setAttribute('data-managed', 'patacerta')
    document.head.appendChild(el)
  }
  return el
}

function ensureJsonLdScript(): HTMLScriptElement {
  let el = document.head.querySelector<HTMLScriptElement>(
    'script[type="application/ld+json"][data-managed="patacerta-page"]',
  )
  if (!el) {
    el = document.createElement('script')
    el.type = 'application/ld+json'
    el.setAttribute('data-managed', 'patacerta-page')
    document.head.appendChild(el)
  }
  return el
}

function withSiteSuffix(title: string): string {
  if (title.includes(SITE_NAME)) return title
  return `${title} — ${SITE_NAME}`
}

export function usePageMeta(options: PageMetaOptions): void {
  const { title, description, canonicalPath, imageUrl, type = 'website', noIndex, jsonLd } = options
  const { locale } = useLocale()

  // Guardar referências estáveis para os elementos geridos
  const elementsRef = useRef<{
    description?: HTMLMetaElement
    robots?: HTMLMetaElement
    ogTitle?: HTMLMetaElement
    ogDescription?: HTMLMetaElement
    ogImage?: HTMLMetaElement
    ogUrl?: HTMLMetaElement
    ogType?: HTMLMetaElement
    ogLocale?: HTMLMetaElement
    ogLocaleAlternate?: HTMLMetaElement
    twitterTitle?: HTMLMetaElement
    twitterDescription?: HTMLMetaElement
    twitterImage?: HTMLMetaElement
    canonical?: HTMLLinkElement
    alternatePt?: HTMLLinkElement
    alternateEn?: HTMLLinkElement
    alternateDefault?: HTMLLinkElement
    jsonLd?: HTMLScriptElement
  } | null>(null)

  useEffect(() => {
    const finalTitle = withSiteSuffix(title)
    const finalImage = imageUrl ? absoluteUrl(imageUrl) : DEFAULT_OG_IMAGE
    const currentPathname = typeof window !== 'undefined' ? window.location.pathname : '/'
    const basePath = (canonicalPath ?? currentPathname).split('?')[0]?.split('#')[0] ?? '/'
    const alternateFor = (target: Locale) => absoluteUrl(localizePath(basePath, target))
    const ptUrl = alternateFor('pt')
    const enUrl = alternateFor('en')
    const finalCanonical =
      locale === 'en' ? enUrl : canonicalUrlFromPath(localizePath(basePath, locale))

    const previousTitle = document.title

    // Lazy init: criar elementos uma única vez
    if (!elementsRef.current) {
      elementsRef.current = {
        description: ensureMetaByName('description'),
        robots: ensureMetaByName('robots'),
        ogTitle: ensureMetaByProperty('og:title'),
        ogDescription: ensureMetaByProperty('og:description'),
        ogImage: ensureMetaByProperty('og:image'),
        ogUrl: ensureMetaByProperty('og:url'),
        ogType: ensureMetaByProperty('og:type'),
        ogLocale: ensureMetaByProperty('og:locale'),
        ogLocaleAlternate: ensureMetaByProperty('og:locale:alternate'),
        twitterTitle: ensureMetaByName('twitter:title'),
        twitterDescription: ensureMetaByName('twitter:description'),
        twitterImage: ensureMetaByName('twitter:image'),
        canonical: ensureCanonical(),
        alternatePt: ensureAlternate('pt-PT'),
        alternateEn: ensureAlternate('en'),
        alternateDefault: ensureAlternate('x-default'),
        jsonLd: ensureJsonLdScript(),
      }
    }

    const el = elementsRef.current

    // Guardar valores anteriores para restaurar no cleanup
    const prev = {
      title: previousTitle,
      description: el.description!.getAttribute('content'),
      robots: el.robots!.getAttribute('content'),
      ogTitle: el.ogTitle!.getAttribute('content'),
      ogDescription: el.ogDescription!.getAttribute('content'),
      ogImage: el.ogImage!.getAttribute('content'),
      ogUrl: el.ogUrl!.getAttribute('content'),
      ogType: el.ogType!.getAttribute('content'),
      ogLocale: el.ogLocale!.getAttribute('content'),
      ogLocaleAlternate: el.ogLocaleAlternate!.getAttribute('content'),
      twitterTitle: el.twitterTitle!.getAttribute('content'),
      twitterDescription: el.twitterDescription!.getAttribute('content'),
      twitterImage: el.twitterImage!.getAttribute('content'),
      canonical: el.canonical!.getAttribute('href'),
      alternatePt: el.alternatePt!.getAttribute('href'),
      alternateEn: el.alternateEn!.getAttribute('href'),
      alternateDefault: el.alternateDefault!.getAttribute('href'),
      jsonLd: el.jsonLd!.textContent,
    }

    // Actualizar valores
    document.title = finalTitle

    if (description !== undefined) {
      el.description!.setAttribute('content', description)
    }
    if (noIndex) {
      el.robots!.setAttribute('content', 'noindex,nofollow')
    }

    // Open Graph
    el.ogTitle!.setAttribute('content', finalTitle)
    if (description !== undefined) {
      el.ogDescription!.setAttribute('content', description)
    }
    el.ogImage!.setAttribute('content', finalImage)
    el.ogUrl!.setAttribute('content', finalCanonical)
    el.ogType!.setAttribute('content', type)
    el.ogLocale!.setAttribute('content', OG_LOCALE[locale])
    el.ogLocaleAlternate!.setAttribute('content', OG_LOCALE[locale === 'pt' ? 'en' : 'pt'])

    // Twitter
    el.twitterTitle!.setAttribute('content', finalTitle)
    if (description !== undefined) {
      el.twitterDescription!.setAttribute('content', description)
    }
    el.twitterImage!.setAttribute('content', finalImage)

    // Canonical + alternates de idioma (x-default → PT)
    el.canonical!.setAttribute('href', finalCanonical)
    el.alternatePt!.setAttribute('href', ptUrl)
    el.alternateEn!.setAttribute('href', enUrl)
    el.alternateDefault!.setAttribute('href', ptUrl)

    // JSON-LD
    // O `textContent` é escrito mesmo quando `jsonLd` é undefined: um script
    // `ld+json` vazio rebenta `JSON.parse` com "Unexpected end of JSON input",
    // e o efeito pode re-correr com `jsonLd` a undefined depois de ter escrito
    // conteúdo (ex.: rota sem structured data após uma rota com).
    if (jsonLd) {
      const items = Array.isArray(jsonLd) ? jsonLd : [jsonLd]
      el.jsonLd!.textContent = JSON.stringify(items.length === 1 ? items[0] : items)
    } else {
      el.jsonLd!.textContent = ''
    }

    // Cleanup: restaurar valores anteriores (sem remover elementos do DOM)
    const restoreAttr = (target: Element | undefined, attr: string, value: string | null) => {
      if (!target) return
      if (value === null) target.removeAttribute(attr)
      else target.setAttribute(attr, value)
    }
    return () => {
      document.title = prev.title
      restoreAttr(el.description, 'content', prev.description)
      restoreAttr(el.robots, 'content', prev.robots)
      el.ogTitle!.setAttribute('content', prev.ogTitle ?? '')
      restoreAttr(el.ogDescription, 'content', prev.ogDescription)
      el.ogImage!.setAttribute('content', prev.ogImage ?? '')
      el.ogUrl!.setAttribute('content', prev.ogUrl ?? '')
      el.ogType!.setAttribute('content', prev.ogType ?? '')
      restoreAttr(el.ogLocale, 'content', prev.ogLocale)
      restoreAttr(el.ogLocaleAlternate, 'content', prev.ogLocaleAlternate)
      el.twitterTitle!.setAttribute('content', prev.twitterTitle ?? '')
      restoreAttr(el.twitterDescription, 'content', prev.twitterDescription)
      el.twitterImage!.setAttribute('content', prev.twitterImage ?? '')
      restoreAttr(el.canonical, 'href', prev.canonical)
      restoreAttr(el.alternatePt, 'href', prev.alternatePt)
      restoreAttr(el.alternateEn, 'href', prev.alternateEn)
      restoreAttr(el.alternateDefault, 'href', prev.alternateDefault)
      el.jsonLd!.textContent = prev.jsonLd ?? ''
    }
  }, [title, description, canonicalPath, imageUrl, type, noIndex, jsonLd, locale])
}
