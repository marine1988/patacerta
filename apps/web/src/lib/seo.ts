/**
 * SEO config — URLs canónicas, defaults para meta tags e helpers
 * para construir URLs absolutas.
 *
 * `VITE_PUBLIC_URL` é a fonte de verdade para o domínio canónico.
 * Em SSR/build não temos `window.location`, por isso este valor é
 * obrigatório para gerar `og:url`/`canonical` consistentes em todas
 * as páginas. Em dev local é `http://localhost:5173`.
 *
 * Decisões de canónicos (ver `docs/SEO.md`):
 *  - por omissão o canónico é o path sem query string (filtros não geram
 *    URLs indexáveis: `/pesquisar?raca=labrador` → `/pesquisar`);
 *  - **excepção única**: a vista de serviços `/pesquisar?tipo=servicos`
 *    (e `/en/search?tipo=servicos`) tem canónico próprio, porque é uma
 *    superfície de produto distinta (metade do catálogo) e está na sitemap;
 *  - `splitCanonicalPath` é o único sítio que aplica essa regra — qualquer
 *    query fora de `tipo=servicos` é descartada.
 */
import { formatPrice, type ServicePriceUnit } from './format'
export const SITE_URL = (import.meta.env.VITE_PUBLIC_URL || 'https://patacerta.pt').replace(
  /\/$/,
  '',
)

export const SITE_NAME = 'PataCerta'

/** OG image raster 1200×630 (Facebook/LinkedIn/WhatsApp/X não renderizam SVG). */
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`
export const DEFAULT_OG_IMAGE_ALT = 'PataCerta — Criadores verificados de cães em Portugal'
export const DEFAULT_OG_IMAGE_WIDTH = 1200
export const DEFAULT_OG_IMAGE_HEIGHT = 630

/** `og:type` por tipo de página (ver docs/SEO.md). */
export const OG_TYPES = {
  website: 'website',
  article: 'article',
  profile: 'profile',
} as const

/**
 * `Content-Type` da imagem OG a partir da extensão (útil quando a página
 * passa `imageUrl` própria — capa de artigo, foto de criador/serviço).
 */
export function ogImageType(url: string): string {
  const clean = url.split(/[?#]/)[0]?.toLowerCase() ?? ''
  if (clean.endsWith('.png')) return 'image/png'
  if (clean.endsWith('.webp')) return 'image/webp'
  if (clean.endsWith('.gif')) return 'image/gif'
  if (clean.endsWith('.svg')) return 'image/svg+xml'
  return 'image/jpeg'
}

/**
 * Separa um `canonicalPath` em pathname + query canónica. Só
 * `tipo=servicos` sobrevive; todos os restantes parâmetros (`raca`,
 * `distrito`, `preco`, `page`, `vista`, …) são descartados. A query é
 * preservada independentemente do idioma (a chave `tipo` não se traduz).
 */
export function splitCanonicalPath(canonicalPath: string): { pathname: string; query: string } {
  const withoutHash = canonicalPath.split('#')[0] ?? ''
  const [rawPath = '', rawQuery = ''] = withoutHash.split('?')
  const source = new URLSearchParams(rawQuery)
  const kept = new URLSearchParams()
  if (source.get('tipo') === 'servicos') kept.set('tipo', 'servicos')
  const query = kept.toString()
  return { pathname: rawPath || '/', query: query ? `?${query}` : '' }
}

/** `canonicalPath` da pesquisa: a vista de serviços é uma URL indexável própria. */
export function searchCanonicalPath(tipo: 'criadores' | 'servicos'): string {
  return tipo === 'servicos' ? '/pesquisar?tipo=servicos' : '/pesquisar'
}

/**
 * Constrói uma URL absoluta a partir de um path. Se receber uma URL
 * absoluta, devolve-a inalterada (útil quando os dados da API já
 * trazem URLs completas, ex: imagens em MinIO).
 */
export function absoluteUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return SITE_URL
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  return `${SITE_URL}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`
}

/**
 * Constrói a URL canónica a partir do path actual da SPA. Remove
 * sempre query strings e fragmentos: a versão canónica de
 * `/pesquisar?q=labrador` é `/pesquisar` (caso contrário cada combinação
 * de filtros fica indexada como página distinta).
 *
 * Excepções (queries que MUDAM conteúdo significativo) devem usar
 * `searchCanonicalPath('servicos')` / `splitCanonicalPath` — a única
 * excepção actual é `/pesquisar?tipo=servicos`. Ver `docs/SEO.md`.
 */
export function canonicalUrlFromPath(path: string): string {
  const cleanPath = path.split('?')[0]?.split('#')[0] ?? '/'
  return absoluteUrl(cleanPath)
}

/**
 * Compõe meta description curta para perfil de criador. Mantém-se abaixo
 * dos 200 caracteres (limite recomendado para SERPs e prévias sociais).
 *
 * Estrutura: "{nome} — criador {verificado} em {município}, {distrito}.
 * {avaliação opcional}. {primeira frase da descrição opcional}"
 */
export interface BreederMetaInput {
  businessName: string
  description?: string | null
  verifiedAt?: string | null
  municipality: { namePt: string }
  district: { namePt: string }
  avgRating?: number | null
  reviewCount?: number | null
}

export function buildBreederMetaDescription(
  breeder: BreederMetaInput,
  locale: 'pt' | 'en' = 'pt',
): string {
  const location = `${breeder.municipality.namePt}, ${breeder.district.namePt}`
  const hasRating =
    breeder.avgRating != null && breeder.reviewCount != null && breeder.reviewCount > 0

  let head: string
  let ratingPart: string
  if (locale === 'en') {
    const verified = breeder.verifiedAt ? 'verified ' : ''
    head = `${breeder.businessName} — ${verified}breeder in ${location}.`
    ratingPart = hasRating
      ? ` ${Number(breeder.avgRating).toFixed(1)}/5 from ${breeder.reviewCount} ${
          breeder.reviewCount === 1 ? 'review' : 'reviews'
        }.`
      : ''
  } else {
    const verified = breeder.verifiedAt ? 'verificado ' : ''
    head = `${breeder.businessName} — criador ${verified}em ${location}.`
    ratingPart = hasRating
      ? ` ${Number(breeder.avgRating).toFixed(1)}/5 com base em ${breeder.reviewCount} avaliações.`
      : ''
  }

  const descPart = breeder.description
    ? ` ${breeder.description.replace(/\s+/g, ' ').trim().slice(0, 120)}`
    : ''

  return `${head}${ratingPart}${descPart}`.slice(0, 200)
}

/**
 * Compõe meta description curta para anúncio de serviço. Mantém-se
 * abaixo dos 200 caracteres. Estrutura:
 *   "{categoria} em {municipio}, {distrito} — {preco}. {descricao curta}"
 *
 * Vive em `seo.ts` (e não na página) para que possa ser reutilizado em
 * futuros sítios — ex.: cards de partilha, e-mails, prerender.
 */
export interface ServiceMetaInput {
  category: { namePt: string }
  description: string
  priceCents: number
  priceUnit: ServicePriceUnit
  municipality: { namePt: string }
  district: { namePt: string }
}

export function buildServiceMetaDescription(
  service: ServiceMetaInput,
  locale: 'pt' | 'en' = 'pt',
): string {
  const price = formatPrice(service.priceCents, service.priceUnit, locale)
  const location = `${service.municipality.namePt}, ${service.district.namePt}`
  const summary = service.description.replace(/\s+/g, ' ').trim().slice(0, 140)
  if (locale === 'en') {
    return `${service.category.namePt} in ${location} — ${price}. ${summary}`.slice(0, 200)
  }
  return `${service.category.namePt} em ${location} — ${price}. ${summary}`.slice(0, 200)
}
