import { useEffect, useRef } from 'react'
import {
  SITE_NAME,
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_ALT,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_WIDTH,
  absoluteUrl,
  ogImageType,
  splitCanonicalPath,
} from '../lib/seo'
import { HTML_LANG, localizePath, OG_LOCALE, type Locale } from '../i18n/routes'
import { useLocale } from '../i18n/LocaleContext'

/**
 * Hook completo de SEO/Open Graph/Twitter/canonical/hreflang/JSON-LD que gere
 * `document.head` de forma segura com React. Cada página pública deve
 * chamá-lo **uma vez** com os dados reais.
 *
 * Estratégia: a maioria dos elementos de meta é criada uma única vez (lazy
 * init) e nunca removida do DOM — apenas os seus atributos são actualizados.
 * Nos cleanups, restauram-se os valores anteriores. Isto elimina o bug de
 * "Failed to execute removeChild on Node" que ocorria quando o React
 * desmontava/remontava componentes e o cleanup tentava remover elementos
 * que já não estavam no DOM ou que o React já tinha removido.
 *
 * Excepções geridas por remoção/recriação (de propósito):
 *  - `<script type="application/ld+json" data-managed="patacerta-page">`:
 *    SEO-13 — quando a página não passa `jsonLd`, o script é REMOVIDO (um
 *    script vazio faz `JSON.parse` lançar `Unexpected end of JSON input`);
 *  - `<link rel="canonical">` quando `noCanonical: true` (página 404):
 *    um canonical a apontar para um URL inexistente é um sinal errado;
 *  - `og:image:width`/`height` quando a página passa `imageUrl` própria
 *    (dimensões desconhecidas — não herdamos 1200×630 do default).
 *
 * i18n: `canonicalPath` é um path canónico independente do idioma (ex.:
 * `/pesquisar`); o canonical/og:url saem no locale actual e os `<link
 * rel="alternate" hreflang>` cobrem pt-PT, en e x-default (→ PT).
 * `alternatePaths` permite controlar os alternates: `'self'` emite apenas o
 * hreflang do próprio idioma (artigos de blog sem par traduzido) e um objecto
 * `{ pt, en, xDefault }` declara explicitamente os pares existentes.
 *
 * Query string: só a query canónica de `splitCanonicalPath` sobrevive
 * (`/pesquisar?tipo=servicos`); todos os outros filtros são descartados.
 */
export interface PageMetaAlternates {
  pt?: string
  en?: string
  xDefault?: string
}

export interface PageMetaOptions {
  title: string
  description?: string
  canonicalPath?: string
  imageUrl?: string
  /** Texto alternativo da imagem OG/Twitter (default: `DEFAULT_OG_IMAGE_ALT`). */
  imageAlt?: string
  type?: string
  noIndex?: boolean
  /** Página 404: remove o `<link rel="canonical">` em vez de o emitir. */
  noCanonical?: boolean
  jsonLd?: object | object[]
  /** Alternates hreflang: default = par PT/EN derivado do canonicalPath. */
  alternatePaths?: PageMetaAlternates | 'self'
}

/**
 * Serializa `jsonLd` para o conteúdo do `<script>`. Devolve `null` quando
 * não há nada para emitir (undefined, `null` ou array vazio) — nesse caso o
 * hook NÃO cria script (SEO-13: nunca um `ld+json` vazio).
 */
export function serializeJsonLd(jsonLd: object | object[] | undefined | null): string | null {
  if (!jsonLd) return null
  const items = Array.isArray(jsonLd) ? jsonLd : [jsonLd]
  if (items.length === 0) return null
  return JSON.stringify(items.length === 1 ? items[0] : items)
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

function canonicalLinks(): HTMLLinkElement[] {
  return Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]'))
}

const PAGE_JSONLD_SELECTOR = 'script[type="application/ld+json"][data-managed="patacerta-page"]'

function removePageJsonLdScripts(): void {
  for (const script of Array.from(document.head.querySelectorAll(PAGE_JSONLD_SELECTOR))) {
    script.remove()
  }
}

interface ManagedAlternate {
  hreflang: string
  href: string
}

const MANAGED_ALTERNATES_SELECTOR = 'link[rel="alternate"][data-managed="patacerta"]'

function readManagedAlternates(): ManagedAlternate[] {
  return Array.from(
    document.head.querySelectorAll<HTMLLinkElement>(MANAGED_ALTERNATES_SELECTOR),
  ).map((el) => ({
    hreflang: el.getAttribute('hreflang') ?? '',
    href: el.getAttribute('href') ?? '',
  }))
}

/** Substitui os alternates geridos pelo hook por exactamente `desired`. */
function writeManagedAlternates(desired: ManagedAlternate[]): void {
  for (const el of Array.from(
    document.head.querySelectorAll<HTMLLinkElement>(MANAGED_ALTERNATES_SELECTOR),
  )) {
    el.remove()
  }
  for (const alt of desired) {
    const el = document.createElement('link')
    el.setAttribute('rel', 'alternate')
    el.setAttribute('hreflang', alt.hreflang)
    el.setAttribute('href', alt.href)
    el.setAttribute('data-managed', 'patacerta')
    document.head.appendChild(el)
  }
}

function withSiteSuffix(title: string): string {
  if (title.includes(SITE_NAME)) return title
  return `${title} — ${SITE_NAME}`
}

export function usePageMeta(options: PageMetaOptions): void {
  const {
    title,
    description,
    canonicalPath,
    imageUrl,
    imageAlt,
    type = 'website',
    noIndex,
    noCanonical,
    jsonLd,
    alternatePaths,
  } = options
  const { locale } = useLocale()

  // Guardar referências estáveis para os elementos geridos (metas que nunca
  // são removidas). Canonical, JSON-LD e dimensões da imagem são geridos à
  // parte porque podem ser removidos.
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
  } | null>(null)

  useEffect(() => {
    const finalTitle = withSiteSuffix(title)
    const hasCustomImage = !!imageUrl
    const finalImage = imageUrl ? absoluteUrl(imageUrl) : DEFAULT_OG_IMAGE
    const finalImageAlt = imageAlt || DEFAULT_OG_IMAGE_ALT
    const finalImageType = hasCustomImage ? ogImageType(finalImage) : 'image/png'
    const currentPathname = typeof window !== 'undefined' ? window.location.pathname : '/'
    const { pathname: basePath, query } = splitCanonicalPath(canonicalPath ?? currentPathname)
    const alternateFor = (target: Locale) =>
      absoluteUrl(`${localizePath(basePath, target)}${query}`)
    const ptUrl = alternateFor('pt')
    const enUrl = alternateFor('en')
    const finalCanonical =
      locale === 'en' ? enUrl : absoluteUrl(`${localizePath(basePath, locale)}${query}`)

    let desiredAlternates: ManagedAlternate[]
    if (noIndex || noCanonical) {
      // Páginas privadas (área pessoal, publicar): `noindex,nofollow` + canonical
      // próprio do idioma, sem `hreflang` alternates — não são páginas de
      // aterragem indexáveis nem fazem sentido como par PT⇄EN para crawlers.
      // Página 404 (`noCanonical`): também sem canonical nem alternates.
      desiredAlternates = []
    } else if (alternatePaths === 'self') {
      desiredAlternates = [{ hreflang: HTML_LANG[locale], href: finalCanonical }]
    } else if (alternatePaths) {
      desiredAlternates = []
      if (alternatePaths.pt) {
        desiredAlternates.push({ hreflang: 'pt-PT', href: absoluteUrl(alternatePaths.pt) })
      }
      if (alternatePaths.en) {
        desiredAlternates.push({ hreflang: 'en', href: absoluteUrl(alternatePaths.en) })
      }
      const xDefault = alternatePaths.xDefault ?? alternatePaths.pt ?? alternatePaths.en
      if (xDefault) {
        desiredAlternates.push({ hreflang: 'x-default', href: absoluteUrl(xDefault) })
      }
    } else {
      desiredAlternates = [
        { hreflang: 'pt-PT', href: ptUrl },
        { hreflang: 'en', href: enUrl },
        { hreflang: 'x-default', href: ptUrl },
      ]
    }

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
      }
    }

    const el = elementsRef.current

    // Elementos voláteis (podem ser removidos): guardar o estado anterior.
    const ogImageTypeEl = ensureMetaByProperty('og:image:type')
    const prevImageType = ogImageTypeEl.getAttribute('content')
    const ogImageAltEl = ensureMetaByProperty('og:image:alt')
    const prevImageAlt = ogImageAltEl.getAttribute('content')
    const twitterImageAltEl = ensureMetaByName('twitter:image:alt')
    const prevTwitterImageAlt = twitterImageAltEl.getAttribute('content')
    const widthEl = document.head.querySelector<HTMLMetaElement>('meta[property="og:image:width"]')
    const heightEl = document.head.querySelector<HTMLMetaElement>(
      'meta[property="og:image:height"]',
    )
    const prevWidth = widthEl?.getAttribute('content') ?? null
    const prevHeight = heightEl?.getAttribute('content') ?? null
    const prevCanonicalHrefs = canonicalLinks().map((link) => link.getAttribute('href'))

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
      alternates: readManagedAlternates(),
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
    ogImageTypeEl.setAttribute('content', finalImageType)
    ogImageAltEl.setAttribute('content', finalImageAlt)
    if (hasCustomImage) {
      // Dimensões desconhecidas: não herdar 1200×630 do default.
      widthEl?.remove()
      heightEl?.remove()
    } else {
      ensureMetaByProperty('og:image:width').setAttribute('content', String(DEFAULT_OG_IMAGE_WIDTH))
      ensureMetaByProperty('og:image:height').setAttribute(
        'content',
        String(DEFAULT_OG_IMAGE_HEIGHT),
      )
    }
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
    twitterImageAltEl.setAttribute('content', finalImageAlt)

    // Canonical + alternates de idioma (default: x-default → PT)
    if (noCanonical) {
      for (const link of canonicalLinks()) link.remove()
    } else {
      ensureCanonical().setAttribute('href', finalCanonical)
    }
    writeManagedAlternates(desiredAlternates)

    // JSON-LD (SEO-13): remover sempre os scripts da página anterior e só
    // criar um novo se esta página tiver JSON-LD próprio. Nunca um script
    // vazio — `JSON.parse('')` lança `Unexpected end of JSON input`.
    removePageJsonLdScripts()
    const jsonLdText = serializeJsonLd(jsonLd)
    let jsonLdScript: HTMLScriptElement | null = null
    if (jsonLdText !== null) {
      jsonLdScript = document.createElement('script')
      jsonLdScript.type = 'application/ld+json'
      jsonLdScript.setAttribute('data-managed', 'patacerta-page')
      jsonLdScript.textContent = jsonLdText
      document.head.appendChild(jsonLdScript)
    }

    // Cleanup: restaurar valores anteriores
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
      restoreAttr(ogImageTypeEl, 'content', prevImageType)
      restoreAttr(ogImageAltEl, 'content', prevImageAlt)
      restoreAttr(twitterImageAltEl, 'content', prevTwitterImageAlt)
      if (hasCustomImage) {
        if (prevWidth !== null) {
          ensureMetaByProperty('og:image:width').setAttribute('content', prevWidth)
        }
        if (prevHeight !== null) {
          ensureMetaByProperty('og:image:height').setAttribute('content', prevHeight)
        }
      } else {
        restoreAttr(
          document.head.querySelector<HTMLMetaElement>('meta[property="og:image:width"]') ??
            undefined,
          'content',
          prevWidth,
        )
        restoreAttr(
          document.head.querySelector<HTMLMetaElement>('meta[property="og:image:height"]') ??
            undefined,
          'content',
          prevHeight,
        )
      }
      el.ogUrl!.setAttribute('content', prev.ogUrl ?? '')
      el.ogType!.setAttribute('content', prev.ogType ?? '')
      restoreAttr(el.ogLocale, 'content', prev.ogLocale)
      restoreAttr(el.ogLocaleAlternate, 'content', prev.ogLocaleAlternate)
      el.twitterTitle!.setAttribute('content', prev.twitterTitle ?? '')
      restoreAttr(el.twitterDescription, 'content', prev.twitterDescription)
      el.twitterImage!.setAttribute('content', prev.twitterImage ?? '')
      if (prevCanonicalHrefs.length > 0) {
        // Recriar/restaurar canonical anterior.
        const link = ensureCanonical()
        link.setAttribute('href', prevCanonicalHrefs[0] ?? '')
      } else if (!noCanonical) {
        // Não existia canonical antes deste efeito: remover o que criámos.
        for (const link of canonicalLinks()) link.remove()
      }
      writeManagedAlternates(prev.alternates)
      jsonLdScript?.remove()
    }
  }, [
    title,
    description,
    canonicalPath,
    imageUrl,
    imageAlt,
    type,
    noIndex,
    noCanonical,
    jsonLd,
    locale,
    alternatePaths,
  ])
}
