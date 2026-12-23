import { slugify as sharedSlugify } from '@patacerta/shared'

/**
 * Slugify pt-PT — a implementação vive em `@patacerta/shared` (`slug.ts`)
 * para que API e Web produzam exactamente o mesmo slug. Mantém-se este
 * reexport para os helpers internos (`breeder-slug`, `service-slug`, jobs).
 */
export function slugify(input: string, maxLength = 100): string {
  // Implementação única em `@patacerta/shared` (partilhada com a Web para
  // que os slugs das landings SEO sejam idênticos dos dois lados).
  return sharedSlugify(input, maxLength)
}

/**
 * Resolve colisões pedindo ao caller uma função `exists(slug)` que
 * indica se já existe na BD. Tenta `base`, depois `base-2`, `base-3`, ...
 * até encontrar um livre. `maxAttempts` evita loop infinito (não é
 * suposto acontecer, mas defensivo).
 *
 * Em condições normais (criadores/serviços) `exists` é uma query
 * `prisma.breeder.findUnique({ where: { slug } })`. Em casos
 * concorrentes pode haver race condition (dois requests a tentar o
 * mesmo slug ao mesmo tempo); a constraint UNIQUE da BD é a defesa
 * final — se falhar, o caller apanha a P2002 do Prisma e re-tenta.
 */
export async function ensureUniqueSlug(
  base: string,
  exists: (candidate: string) => Promise<boolean>,
  maxAttempts = 50,
): Promise<string> {
  if (!base) throw new Error('ensureUniqueSlug: base vazio')
  let candidate = base
  let attempt = 1
  while (await exists(candidate)) {
    attempt += 1
    candidate = `${base}-${attempt}`
    if (attempt > maxAttempts) {
      throw new Error(
        `ensureUniqueSlug: nao foi possivel gerar slug unico apos ${maxAttempts} tentativas (base="${base}")`,
      )
    }
  }
  return candidate
}

/**
 * Determina se um param de URL é numérico (ID) ou textual (slug).
 * Usado em rotas tipo `/breeders/:idOrSlug` para fazer dispatch.
 */
export function isNumericId(param: string): boolean {
  return /^\d+$/.test(param)
}
