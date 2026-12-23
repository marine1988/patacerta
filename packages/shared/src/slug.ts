/**
 * Slugify pt-PT determinístico, partilhado entre API e Web.
 *
 * Regra única para os slugs de URL das landings SEO
 * (`/servicos/<categoria>/<distrito>[/<municipio>]`): se a API gerar um slug
 * e a Web construir outro, os links internos apontam para 404. Por isso a
 * implementação vive em `@patacerta/shared` e é reexportada por
 * `apps/api/src/lib/slugify.ts`.
 *
 * Estratégia:
 * 1. Unicode NFD para separar acentos dos caracteres base.
 * 2. Remover marcas de combinação (acentos) — ASCII fold (ã→a, ç→c, é→e).
 * 3. Lowercase e substituir tudo o que não seja [a-z0-9] por hífen.
 * 4. Colapsar hífens consecutivos e remover dos extremos.
 * 5. Truncar a `maxLength` (default 100) cortando num hífen quando possível.
 */
export function slugify(input: string, maxLength = 100): string {
  if (!input) return ''
  const normalized = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remover acentos
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  if (normalized.length <= maxLength) return normalized
  const truncated = normalized.slice(0, maxLength)
  const lastDash = truncated.lastIndexOf('-')
  if (lastDash > maxLength * 0.8) return truncated.slice(0, lastDash)
  return truncated.replace(/-$/, '')
}

/**
 * Path canónico de uma landing SEO serviço × localização.
 *
 * `municipalitySlug` vazio/ausente → landing de distrito
 * (`/servicos/<categoria>/<distrito>`).
 */
export function serviceLandingPath(
  categorySlug: string,
  districtSlug: string,
  municipalitySlug?: string | null,
): string {
  const base = `/servicos/${encodeURIComponent(categorySlug)}/${encodeURIComponent(districtSlug)}`
  if (!municipalitySlug) return base
  return `${base}/${encodeURIComponent(municipalitySlug)}`
}
