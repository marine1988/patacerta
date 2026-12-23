import { Router, type Request, type Response } from 'express'
import { asyncHandler } from '../../lib/helpers.js'
import { AppError } from '../../middleware/error-handler.js'
import {
  BLOG_LANGS,
  BLOG_SLUG_RE,
  getPublishedPostBySlug,
  getPublishedPosts,
  toBlogPostMeta,
  type BlogLang,
} from './blog.content.js'

export const blogRouter = Router()

const BLOG_NOT_FOUND_MESSAGE = 'Artigo não encontrado'

/**
 * `?lang=pt|en` (default `pt`). Qualquer outro valor → 400 `INVALID_LANG`
 * (nunca cair silenciosamente noutro idioma). Query strings iguais em PT/EN.
 */
function parseLangQuery(req: Request): BlogLang {
  const raw = req.query.lang
  if (raw === undefined) return 'pt'
  if (typeof raw === 'string' && (BLOG_LANGS as readonly string[]).includes(raw)) {
    return raw as BlogLang
  }
  throw new AppError(400, 'Idioma inválido (use pt ou en)', 'INVALID_LANG')
}

function setCacheHeaders(res: Response, lang: BlogLang): void {
  res.setHeader('Cache-Control', 'public, max-age=60')
  res.setHeader('Content-Language', lang === 'en' ? 'en' : 'pt-PT')
}

/**
 * GET /api/blog?lang=pt|en — listagem pública (só publicados do idioma pedido,
 * `date` desc). Devolve metadados; o corpo Markdown só vem no detalhe.
 * Sem `lang` → `pt` (o contrato PT-only original fica preservado).
 */
blogRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const lang = parseLangQuery(req)
    const posts = await getPublishedPosts(lang)
    const data = posts.map(toBlogPostMeta)
    setCacheHeaders(res, lang)
    res.json({ data, total: data.length, lang })
  }),
)

/**
 * GET /api/blog/:slug?lang=pt|en — artigo completo com `contentMd`.
 * Só serve posts do idioma pedido: um slug que só existe em PT devolve 404
 * em `?lang=en` (e vice-versa). `translations` lista as versões no outro
 * idioma com o mesmo slug (hreflang só tem alternates quando existe par
 * same-slug; caso contrário só self).
 * Slugs fora de `[a-z0-9-]+` (incluindo `..`, `/`, `%`) são 404 sem tocar no
 * filesystem — o slug nunca chega a ser usado como caminho.
 */
blogRouter.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const lang = parseLangQuery(req)
    const slug = req.params.slug ?? ''
    if (!BLOG_SLUG_RE.test(slug)) {
      throw new AppError(404, BLOG_NOT_FOUND_MESSAGE, 'BLOG_POST_NOT_FOUND')
    }
    const post = await getPublishedPostBySlug(slug, lang)
    if (!post) {
      throw new AppError(404, BLOG_NOT_FOUND_MESSAGE, 'BLOG_POST_NOT_FOUND')
    }
    const otherLang: BlogLang = lang === 'pt' ? 'en' : 'pt'
    const twin = await getPublishedPostBySlug(slug, otherLang)
    setCacheHeaders(res, lang)
    res.json({
      ...post,
      translations: twin ? [{ lang: otherLang, slug: twin.slug }] : [],
    })
  }),
)
