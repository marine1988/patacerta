/**
 * Helpers para construir blocos JSON-LD compatíveis com schema.org.
 * Cada função devolve um objecto literal pronto a passar ao `usePageMeta`
 * via `jsonLd`. Mantém-se em puro TS (sem dependências) para que possa
 * correr também em scripts de build (sitemap, prerender) no futuro.
 */
import { absoluteUrl, SITE_NAME, SITE_URL } from './seo'
import { SOCIAL_LINKS } from './social'

interface BreadcrumbItem {
  name: string
  /** Path absoluto (ex: `/criador/42`) ou URL completa. */
  path: string
}

export function breadcrumbListJsonLd(items: BreadcrumbItem[], inLanguage?: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    ...(inLanguage ? { inLanguage } : {}),
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  }
}

export interface LocalBusinessJsonLdInput {
  /** Path canónico do criador (ex: `/criador/42`). */
  path: string
  name: string
  description?: string | null
  image?: string | null
  /** Telefone E.164 ou nacional. */
  telephone?: string | null
  /** Município (locality). */
  addressLocality?: string | null
  /** Distrito (region administrativa). */
  addressRegion?: string | null
  latitude?: number | null
  longitude?: number | null
  avgRating?: number | null
  reviewCount?: number | null
  /** URL externo do criador (website próprio). */
  sameAs?: string[] | null
  /** Idioma da página (ex.: 'pt-PT' ou 'en'). */
  inLanguage?: string
}

/**
 * `LocalBusiness` é o tipo mais consumido por Google AI Overviews para
 * negócios físicos com morada. Usamos o subtipo `PetStore` quando faz
 * sentido (criadores físicos), mas o subtipo é quase intermutável; o
 * tipo base `LocalBusiness` é amplamente compreendido.
 */
export function localBusinessJsonLd(input: LocalBusinessJsonLdInput) {
  const url = absoluteUrl(input.path)
  const node: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'PetStore'],
    '@id': url,
    name: input.name,
    url,
  }
  if (input.inLanguage) node.inLanguage = input.inLanguage
  if (input.description) node.description = input.description
  if (input.image) node.image = absoluteUrl(input.image)
  if (input.telephone) node.telephone = input.telephone
  if (input.addressLocality || input.addressRegion) {
    node.address = {
      '@type': 'PostalAddress',
      addressCountry: 'PT',
      ...(input.addressLocality ? { addressLocality: input.addressLocality } : {}),
      ...(input.addressRegion ? { addressRegion: input.addressRegion } : {}),
    }
  }
  if (input.latitude != null && input.longitude != null) {
    node.geo = {
      '@type': 'GeoCoordinates',
      latitude: input.latitude,
      longitude: input.longitude,
    }
  }
  if (input.avgRating != null && input.reviewCount && input.reviewCount > 0) {
    node.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(input.avgRating).toFixed(1),
      reviewCount: input.reviewCount,
      bestRating: 5,
      worstRating: 1,
    }
  }
  if (input.sameAs && input.sameAs.length > 0) {
    node.sameAs = input.sameAs
  }
  return node
}

export interface ServiceJsonLdInput {
  /** Path canónico (ex: `/servicos/27`). */
  path: string
  name: string
  description: string
  image?: string | null
  /** Em cêntimos. */
  priceCents?: number | null
  currency?: string
  /** Texto livre — ex: 'PT' ou 'Distrito do Porto'. */
  areaServed?: string | null
  providerName?: string | null
  providerPath?: string | null
  avgRating?: number | null
  reviewCount?: number | null
  /** Idioma da página (ex.: 'pt-PT' ou 'en'). */
  inLanguage?: string
}

export function serviceJsonLd(input: ServiceJsonLdInput) {
  const url = absoluteUrl(input.path)
  const node: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': url,
    name: input.name,
    description: input.description,
    url,
  }
  if (input.inLanguage) node.inLanguage = input.inLanguage
  if (input.image) node.image = absoluteUrl(input.image)
  if (input.areaServed) node.areaServed = input.areaServed
  if (input.providerName) {
    node.provider = {
      '@type': 'Organization',
      name: input.providerName,
      ...(input.providerPath ? { url: absoluteUrl(input.providerPath) } : {}),
    }
  }
  if (input.priceCents != null && input.priceCents >= 0) {
    node.offers = {
      '@type': 'Offer',
      price: (input.priceCents / 100).toFixed(2),
      priceCurrency: input.currency ?? 'EUR',
      availability: 'https://schema.org/InStock',
      url,
    }
  }
  if (input.avgRating != null && input.reviewCount && input.reviewCount > 0) {
    node.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(input.avgRating).toFixed(1),
      reviewCount: input.reviewCount,
      bestRating: 5,
      worstRating: 1,
    }
  }
  return node
}

export interface FaqItem {
  question: string
  answer: string
}

export function faqPageJsonLd(items: FaqItem[], inLanguage: string = 'pt-PT') {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage,
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}

/**
 * `WebSite` com `SearchAction` para a Home — habilita "sitelinks search box"
 * em Google. Já está estático no `index.html`, mas re-emitimos na Home com
 * URL canónico para reforço.
 */
/**
 * `WebSite` global — injectado em todas as páginas pelo `<SiteJsonLd />`.
 *
 * SEO-18c: o site é bilingue (PT em `/`, EN em `/en`). Declaramos
 * `inLanguage: ['pt-PT', 'en']` e UM `SearchAction` por idioma (array),
 * cada um a apontar para a pesquisa do respectivo locale — um único
 * `target` PT fazia o Google (e os LLMs) tratar `/en` como PT.
 */
export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    name: SITE_NAME,
    url: SITE_URL,
    inLanguage: ['pt-PT', 'en'],
    potentialAction: [
      {
        '@type': 'SearchAction',
        target: `${SITE_URL}/pesquisar?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
        inLanguage: 'pt-PT',
      },
      {
        '@type': 'SearchAction',
        target: `${SITE_URL}/en/search?q={search_term_string}`,
        'query-input': 'required name=search_term_string',
        inLanguage: 'en',
      },
    ],
  }
}

/**
 * `Organization` global — injectado em todas as páginas pelo `<SiteJsonLd />`
 * (`components/shared/SiteJsonLd.tsx`), que também emite o `WebSite`.
 *
 * `sameAs` vem de `lib/social.ts` (FONTE ÚNICA dos perfis oficiais) — é a
 * mesma lista que o footer renderiza. Não duplicar URLs aqui: uma rede nova
 * acrescenta-se a `SOCIAL_LINKS` e propaga-se ao footer e ao structured data.
 * Para o Google (e para os LLMs), `sameAs` é o que liga o domínio aos perfis
 * oficiais — um URL errado aqui desassocia-os sem falhar nenhum teste visual.
 */
export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    // GEO fase 1: `@id` estável para que outros nós (AboutPage.mainEntity,
    // BlogPosting.publisher) possam referenciar a MESMA entidade em vez de
    // criarem duplicados com o mesmo nome.
    '@id': `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    // SEO-18d: logo em PNG raster ≥112px (o crawler do Google pede formato
    // suportado; SVG não é aceite em todos os consumidores). 512×512.
    logo: {
      '@type': 'ImageObject',
      url: `${SITE_URL}/icon-512.png`,
      width: 512,
      height: 512,
    },
    description: 'Directório de criadores verificados e serviços para cães em Portugal.',
    areaServed: { '@type': 'Country', name: 'Portugal' },
    knowsLanguage: ['pt-PT', 'en'],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      email: 'info@patacerta.pt',
      availableLanguage: ['pt-PT', 'en'],
    },
    // Fonte: `SOCIAL_LINKS` (`lib/social.ts`) — ordem preservada. A página
    // `/sobre` (e o par EN `/en/about`) entra como `sameAs` por ser a
    // superfície onde a entidade se descreve (metodologia, quem escreve,
    // financiamento) — é o sítio que o Google/LLMs usam para E-E-A-T.
    sameAs: [...SOCIAL_LINKS.map((link) => link.url), `${SITE_URL}/sobre`, `${SITE_URL}/en/about`],
  }
}

/**
 * `AboutPage` para `/sobre` (PT) e `/en/about` (EN) — GEO fase 1.
 *
 * `mainEntity` aponta para o `Organization` global via `@id` (`#organization`)
 * para os consumidores ligarem a página à entidade; `inLanguage` segue o
 * locale da página (ao contrário do nó global, que é bilingue).
 */
export interface AboutPageJsonLdInput {
  /** Path canónico PT/EN (`/sobre` ou `/en/about`). */
  path: string
  name: string
  description: string
  inLanguage: string
}

export function aboutPageJsonLd(input: AboutPageJsonLdInput) {
  const url = absoluteUrl(input.path)
  return {
    '@context': 'https://schema.org',
    '@type': 'AboutPage',
    '@id': `${url}#about`,
    url,
    name: input.name,
    description: input.description,
    inLanguage: input.inLanguage,
    mainEntity: { '@id': `${SITE_URL}/#organization` },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  }
}

export interface ItemListEntry {
  /** Path absoluto (ex: `/criador/canil-do-norte`). */
  path: string
  /** Nome humano legivel. */
  name: string
}

/**
 * `ItemList` para paginas de listagem (pesquisa). Ajuda Google e LLMs a
 * compreender a estrutura de paginas tipo "directorio" e habilita rich
 * results em SERP. Listamos so' os primeiros N items para nao explodir
 * o tamanho do JSON-LD (recomendacao Google: <= 100).
 *
 * Tipo aplicavel: 'ItemList' generico — funciona para qualquer mistura de
 * Breeders + Services. Se houver necessidade de tipar items individuais
 * (ex: cada um como LocalBusiness), passar para itemListElement como
 * objectos ricos em vez de URL strings.
 */
export function itemListJsonLd(
  items: ItemListEntry[],
  options?: { name?: string; inLanguage?: string },
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    ...(options?.name ? { name: options.name } : {}),
    ...(options?.inLanguage ? { inLanguage: options.inLanguage } : {}),
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      url: absoluteUrl(item.path),
    })),
  }
}

/**
 * `Blog` para o índice do blog (`/blog`). Lista os artigos publicados como
 * `blogPost` (mínimo: headline, url, data, autor) para Google e LLMs
 * perceberem a estrutura editorial do site.
 */
export interface BlogCollectionJsonLdInput {
  /** Path canónico do índice (ex.: `/blog`). */
  path: string
  name: string
  description: string
  posts: Array<{ path: string; name: string; datePublished: string; author?: string }>
  /** Idioma da página (ex.: 'pt-PT' ou 'en'). */
  inLanguage?: string
}

export function blogJsonLd(input: BlogCollectionJsonLdInput) {
  const url = absoluteUrl(input.path)
  return {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    '@id': url,
    name: input.name,
    description: input.description,
    url,
    inLanguage: input.inLanguage ?? 'pt-PT',
    blogPost: input.posts.map((post) => ({
      '@type': 'BlogPosting',
      headline: post.name,
      url: absoluteUrl(post.path),
      datePublished: post.datePublished,
      dateModified: post.datePublished,
      ...(post.author ? { author: authorNode(post.author) } : {}),
    })),
  }
}

export interface BlogPostingJsonLdInput {
  /** Path canónico do artigo (ex.: `/blog/bem-vindo-ao-blog-patacerta`). */
  path: string
  headline: string
  description: string
  /** Data ISO `YYYY-MM-DD` (do frontmatter). */
  datePublished: string
  dateModified?: string
  author: string
  image?: string | null
  tags?: string[]
  /** Idioma da página (ex.: 'pt-PT' ou 'en'). */
  inLanguage?: string
}

/** "Equipa PataCerta" é a redacção (Organization); nomes próprios são Person. */
function authorNode(author: string) {
  const isTeam = /^equipa\b/i.test(author.trim())
  return {
    '@type': isTeam ? 'Organization' : 'Person',
    name: author,
  }
}

export function blogPostingJsonLd(input: BlogPostingJsonLdInput) {
  const url = absoluteUrl(input.path)
  const node: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${url}#article`,
    url,
    headline: input.headline,
    description: input.description,
    datePublished: input.datePublished,
    dateModified: input.dateModified ?? input.datePublished,
    inLanguage: input.inLanguage ?? 'pt-PT',
    author: authorNode(input.author),
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_URL,
      logo: { '@type': 'ImageObject', url: `${SITE_URL}/icon-512.png` },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
  }
  if (input.image) node.image = [absoluteUrl(input.image)]
  if (input.tags && input.tags.length > 0) node.keywords = input.tags.join(', ')
  return node
}

/**
 * `WebApplication` para tools tipo o simulador de raca. Ajuda LLMs a
 * descrever a ferramenta como aplicacao gratuita (em vez de pagina
 * estatica) e pode habilitar rich results.
 */
export function webApplicationJsonLd(input: {
  path: string
  name: string
  description: string
  applicationCategory?: string
  /** Idioma da página (ex.: 'pt-PT' ou 'en'). */
  inLanguage?: string
}) {
  const url = absoluteUrl(input.path)
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    '@id': url,
    name: input.name,
    description: input.description,
    url,
    applicationCategory: input.applicationCategory ?? 'LifestyleApplication',
    operatingSystem: 'Any',
    inLanguage: input.inLanguage ?? 'pt-PT',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'EUR',
    },
    isAccessibleForFree: true,
  }
}
