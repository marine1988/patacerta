import { Router } from 'express'
import { asyncHandler } from '../../lib/helpers.js'
import { AppError } from '../../middleware/error-handler.js'
import {
  BLOG_SLUG_RE,
  getPublishedPostBySlug,
  getPublishedPosts,
  toBlogPostMeta,
} from './blog.content.js'

export const blogRouter = Router()

const BLOG_NOT_FOUND_MESSAGE = 'Artigo não encontrado'

/**
 * GET /api/blog — listagem pública (só publicados, `date` desc).
 * Devolve metadados; o corpo Markdown só vem no detalhe.
 */
blogRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const posts = await getPublishedPosts()
    const data = posts.map(toBlogPostMeta)
    res.setHeader('Cache-Control', 'public, max-age=60')
    res.json({ data, total: data.length })
  }),
)

/**
 * GET /api/blog/:slug — artigo completo com `contentMd`.
 * Slugs fora de `[a-z0-9-]+` (incluindo `..`, `/`, `%`) são 404 sem tocar no
 * filesystem — o slug nunca chega a ser usado como caminho.
 */
blogRouter.get(
  '/:slug',
  asyncHandler(async (req, res) => {
    const slug = req.params.slug ?? ''
    if (!BLOG_SLUG_RE.test(slug)) {
      throw new AppError(404, BLOG_NOT_FOUND_MESSAGE, 'BLOG_POST_NOT_FOUND')
    }
    const post = await getPublishedPostBySlug(slug)
    if (!post) {
      throw new AppError(404, BLOG_NOT_FOUND_MESSAGE, 'BLOG_POST_NOT_FOUND')
    }
    res.setHeader('Cache-Control', 'public, max-age=60')
    res.json(post)
  }),
)
