import { Router, type Request, type Response } from 'express'
import { asyncHandler } from '../../lib/helpers.js'
import { AppError } from '../../middleware/error-handler.js'
import {
  BLOG_LANGS,
  BLOG_SLUG_RE,
  findBlogTranslation,
  getPublishedPosts,
  toBlogPostMeta,
  type BlogLang,
  type BlogTranslation,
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
 * 404 `BLOG_POST_NOT_FOUND`. Quando o slug pedido existe no OUTRO idioma e
 * esse artigo tem par traduzido no idioma pedido, inclui
 * `translation: { lang, slug }` com o slug real a visitar (para o cliente
 * redireccionar em vez de mostrar "não encontrado").
 */
function sendNotFound(res: Response, translation?: BlogTranslation): void {
  res.status(404).json({
    error: BLOG_NOT_FOUND_MESSAGE,
    code: 'BLOG_POST_NOT_FOUND',
    ...(translation ? { translation } : {}),
  })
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
 * em `?lang=en` (e vice-versa), com `translation: { lang, slug }` quando há
 * par traduzido no idioma pedido (slug real pode diferir via `translationOf`).
 * `translations` lista as versões no outro idioma com o slug REAL do par
 * (`[{ lang, slug }]`); sem par → `[]`.
 * Slugs fora de `[a-z0-9-]+` (incluindo `..`, `/`, `%`) são 404 sem tocar no
 * filesystem — o slug nunca chega a ser usado como caminho.
 */
blogRouter.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const lang = parseLangQuery(req)
    const slug = req.params.slug ?? ''
    if (!BLOG_SLUG_RE.test(slug)) {
      sendNotFound(res)
      return
    }

    const posts = await getPublishedPosts()
    const post = posts.find((candidate) => candidate.lang === lang && candidate.slug === slug)
    if (!post) {
      // O slug pode ser de um artigo do outro idioma: se esse artigo tiver
      // par no idioma pedido, indicamos o slug real do par.
      const otherLang: BlogLang = lang === 'en' ? 'pt' : 'en'
      const twin = posts.find(
        (candidate) => candidate.lang === otherLang && candidate.slug === slug,
      )
      const twinTranslation = twin ? findBlogTranslation(posts, twin) : null
      const translation =
        twinTranslation && twinTranslation.lang === lang ? twinTranslation : undefined
      sendNotFound(res, translation)
      return
    }

    const translation = findBlogTranslation(posts, post)
    const { translationOf: _translationOf, ...publicPost } = post
    setCacheHeaders(res, lang)
    res.json({
      ...publicPost,
      translations: translation ? [translation] : [],
    })
  }),
)
