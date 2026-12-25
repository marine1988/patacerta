import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { HTML_LANG } from '../../i18n/routes'
import { api } from '../../lib/api'
import { queryKeys } from '../../lib/queryKeys'
import { usePageMeta } from '../../hooks/usePageMeta'
import { blogPostingJsonLd, breadcrumbListJsonLd } from '../../lib/jsonld'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'
import { ImageFallback } from '../../components/ui/ImageFallback'
import { Spinner } from '../../components/ui/Spinner'
import { renderMarkdown } from '../../lib/markdown'
import {
  blogNotFoundTranslation,
  blogPostAlternatePaths,
  blogSwitchTargets,
  blogTranslationPath,
  formatBlogDate,
  type BlogListResponse,
  type BlogPost,
} from '../../lib/blog'

function isNotFoundError(error: unknown): boolean {
  return (error as { response?: { status?: number } } | null)?.response?.status === 404
}

export function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>()
  const { locale, t, localizePath, normalizedPathname, setLocaleSwitchOverride } = useLocale()
  const navigate = useNavigate()

  const postQuery = useQuery<BlogPost>({
    queryKey: queryKeys.blog.post(slug, locale),
    queryFn: async () => {
      const res = await api.get<BlogPost>(`/blog/${encodeURIComponent(slug ?? '')}`, {
        params: { lang: locale },
      })
      return res.data
    },
    enabled: Boolean(slug),
    retry: (failureCount, error) => !isNotFoundError(error) && failureCount < 2,
  })

  const listQuery = useQuery<BlogListResponse>({
    queryKey: queryKeys.blog.list(locale),
    queryFn: async () => {
      const res = await api.get<BlogListResponse>('/blog', { params: { lang: locale } })
      return res.data
    },
  })

  const post = postQuery.data
  const notFound = !slug || isNotFoundError(postQuery.error)
  const isLoading = !notFound && postQuery.isLoading
  const isError = !notFound && postQuery.isError

  // 404 com `translation` (slug de um artigo do outro idioma): o par existe
  // neste idioma com outro slug — redirecciona em vez de mostrar 404.
  const notFoundTranslation = notFound ? blogNotFoundTranslation(postQuery.error) : null
  const redirectPath = notFoundTranslation ? blogTranslationPath(notFoundTranslation) : null

  useEffect(() => {
    if (redirectPath) navigate(redirectPath, { replace: true })
  }, [redirectPath, navigate])

  // Language switcher: num artigo vai para o slug do par; sem tradução (ou
  // slug inexistente) cai no índice do outro idioma em vez de um 404. O
  // override é limpo no unmount para não contaminar as rotas seguintes.
  useEffect(() => {
    setLocaleSwitchOverride({
      path: normalizedPathname,
      targets: blogSwitchTargets(post ?? null, locale),
    })
    return () => setLocaleSwitchOverride(null)
  }, [post, locale, normalizedPathname, setLocaleSwitchOverride])

  const breadcrumbs: BreadcrumbItem[] = notFound
    ? [
        { name: t('blog.breadcrumbHome'), path: '/' },
        { name: t('blog.breadcrumbBlog'), path: '/blog' },
        { name: t('blog.notFoundBreadcrumb'), path: `/blog/${slug ?? ''}` },
      ]
    : post
      ? [
          { name: t('blog.breadcrumbHome'), path: '/' },
          { name: t('blog.breadcrumbBlog'), path: '/blog' },
          { name: post.title, path: `/blog/${post.slug}` },
        ]
      : [
          { name: t('blog.breadcrumbHome'), path: '/' },
          { name: t('blog.breadcrumbBlog'), path: '/blog' },
        ]

  // Alternates a partir do par real (`translations`): slugs PT/EN podem
  // diferir (traduções com `translationOf`); sem par → só self.
  const postAlternates = post ? blogPostAlternatePaths(post) : 'self'

  usePageMeta(
    notFound
      ? {
          title: t('blog.notFoundMetaTitle'),
          canonicalPath: `/blog/${slug ?? ''}`,
          noIndex: true,
          alternatePaths: 'self',
          jsonLd: breadcrumbListJsonLd(breadcrumbs),
        }
      : post
        ? {
            title: post.title,
            description: post.excerpt,
            canonicalPath: `/blog/${post.slug}`,
            alternatePaths: postAlternates,
            type: 'article',
            imageUrl: post.coverImage ?? undefined,
            imageAlt: post.title,
            jsonLd: [
              blogPostingJsonLd({
                path: localizePath(`/blog/${post.slug}`),
                headline: post.title,
                description: post.excerpt,
                datePublished: post.date,
                author: post.author,
                image: post.coverImage,
                tags: post.tags,
                inLanguage: HTML_LANG[locale],
              }),
              breadcrumbListJsonLd(breadcrumbs),
            ],
          }
        : {
            title: t('blog.metaTitle'),
            description: t('blog.fallbackDescription'),
            canonicalPath: `/blog/${slug ?? ''}`,
            alternatePaths: 'self',
          },
  )

  if (isLoading || redirectPath) {
    return (
      <div className="page-container">
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="page-container">
        <div className="mx-auto max-w-2xl">
          <Breadcrumbs items={breadcrumbs} className="mb-6" />
          <div className="card p-8 text-center sm:p-12">
            <span className="eyebrow">◆ {t('blog.breadcrumbBlog')}</span>
            <h1 className="mt-3 font-serif text-3xl leading-tight text-ink">
              {t('blog.notFoundTitle')}
            </h1>
            <p className="mt-3 text-muted">{t('blog.notFoundBody')}</p>
            <Link to="/blog" className="btn-primary mt-6">
              {t('blog.backToBlog')}
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (isError || !post) {
    return (
      <div className="page-container">
        <div className="mx-auto max-w-2xl">
          <Breadcrumbs items={breadcrumbs} className="mb-6" />
          <div className="card p-8 text-center sm:p-12">
            <h1 className="font-serif text-2xl text-ink">{t('blog.loadPostErrorTitle')}</h1>
            <p className="mt-2 text-sm text-muted">{t('blog.loadPostErrorBody')}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => postQuery.refetch()} className="btn-primary">
                {t('blog.retry')}
              </button>
              <Link to="/blog" className="btn-secondary">
                {t('blog.backToBlog')}
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const related = (listQuery.data?.data ?? [])
    .filter(
      (candidate) =>
        candidate.slug !== post.slug &&
        post.tags.length > 0 &&
        candidate.tags.some((tag) => post.tags.includes(tag)),
    )
    .slice(0, 3)

  return (
    <div className="page-container">
      <div className="mx-auto max-w-3xl">
        <Breadcrumbs items={breadcrumbs} className="mb-4" />

        <Link
          to="/blog"
          className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-caps text-caramel-500 hover:underline"
        >
          <span aria-hidden="true">←</span> {t('blog.breadcrumbBlog')}
        </Link>

        <article className="mt-6">
          <header className="border-b border-line pb-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] uppercase tracking-caps text-subtle">
              <time dateTime={post.date}>{formatBlogDate(post.date, locale)}</time>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span>{t('blog.readingTime', { minutes: post.readingMinutes })}</span>
            </div>
            <h1 className="mt-4 font-serif text-3xl leading-tight text-ink sm:text-4xl">
              {post.title}
            </h1>
            <p className="mt-3 text-xs uppercase tracking-caps text-subtle">
              {t('blog.byAuthor', { author: post.author })}
            </p>
            {/* GEO §6.6 — "Resposta rápida": excerto citável de 40–60 palavras,
                logo após o título e antes do primeiro H2. Só aparece quando o
                frontmatter traz `quickAnswer` (artigos antigos ficam iguais). */}
            {post.quickAnswer && (
              <aside
                data-testid="quick-answer"
                aria-label={t('blog.quickAnswerLabel')}
                className="mt-6 border-l-2 border-caramel-500 bg-caramel-50/60 px-5 py-4 dark:bg-caramel-900/20"
              >
                <p className="eyebrow">{t('blog.quickAnswerLabel')}</p>
                <p className="mt-1 font-serif text-lg leading-relaxed text-ink">
                  {post.quickAnswer}
                </p>
              </aside>
            )}
            {post.excerpt && (
              <p className="mt-5 text-lg leading-relaxed text-muted">{post.excerpt}</p>
            )}
          </header>

          {post.coverImage && (
            <div className="mt-8 aspect-[16/9] overflow-hidden border border-line bg-surface-alt">
              <ImageFallback
                src={post.coverImage}
                alt={post.title}
                variant="generic"
                loading="eager"
                imgClassName="object-top"
              />
            </div>
          )}

          <div data-testid="blog-post-content" className="mt-8">
            {renderMarkdown(post.contentMd)}
          </div>
        </article>

        <aside className="mt-12 border border-line bg-surface p-6 sm:p-8">
          <span className="eyebrow">{t('blog.nextStepEyebrow')}</span>
          <h2 className="mt-3 font-serif text-2xl leading-snug text-ink">
            {t('blog.nextStepTitleLead')}{' '}
            <em className="italic text-caramel-500">{t('blog.nextStepTitleAccent')}</em>
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            {t('blog.nextStepBody')}
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/pesquisar" className="btn-primary">
              {t('blog.ctaSearch')}
            </Link>
            <Link to="/simulador-raca" className="btn-secondary">
              {t('blog.ctaSimulator')}
            </Link>
          </div>
        </aside>

        {related.length > 0 && (
          <section aria-labelledby="related-title" className="mt-12">
            <h2 id="related-title" className="eyebrow mb-4">
              {t('blog.relatedTitle')}
            </h2>
            <ul className="grid gap-4 sm:grid-cols-3">
              {related.map((item) => (
                <li key={item.slug}>
                  <Link
                    to={`/blog/${item.slug}`}
                    className="card card-hover block h-full p-4 no-underline"
                  >
                    <span className="text-[11px] uppercase tracking-caps text-subtle">
                      {formatBlogDate(item.date, locale)}
                    </span>
                    <span className="mt-2 block font-serif text-lg leading-snug text-ink">
                      {item.title}
                    </span>
                    <span className="mt-2 block text-xs text-muted">
                      {t('blog.readingTime', { minutes: item.readingMinutes })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
