import { useQuery } from '@tanstack/react-query'
import { Link } from '../../i18n/LocalizedLink'
import { useLocale } from '../../i18n/LocaleContext'
import { HTML_LANG } from '../../i18n/routes'
import { api } from '../../lib/api'
import { queryKeys } from '../../lib/queryKeys'
import { usePageMeta } from '../../hooks/usePageMeta'
import { blogJsonLd, breadcrumbListJsonLd } from '../../lib/jsonld'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'
import { ImageFallback } from '../../components/ui/ImageFallback'
import { Spinner } from '../../components/ui/Spinner'
import { extractApiError } from '../../lib/errors'
import { formatBlogDate, type BlogListResponse, type BlogPostMeta } from '../../lib/blog'

export function BlogIndexPage() {
  const { locale, t, localizePath } = useLocale()

  const { data, isLoading, isError, error, refetch } = useQuery<BlogListResponse>({
    queryKey: queryKeys.blog.list(locale),
    queryFn: async () => {
      const res = await api.get<BlogListResponse>('/blog', { params: { lang: locale } })
      return res.data
    },
  })

  const posts = data?.data ?? []

  const breadcrumbs: BreadcrumbItem[] = [
    { name: t('blog.breadcrumbHome'), path: '/' },
    { name: t('blog.breadcrumbBlog'), path: '/blog' },
  ]

  const description = t('blog.metaDescription')

  usePageMeta({
    title: t('blog.metaTitle'),
    description,
    canonicalPath: '/blog',
    jsonLd: [
      breadcrumbListJsonLd(breadcrumbs),
      blogJsonLd({
        path: localizePath('/blog'),
        name: t('blog.jsonLdName'),
        description,
        inLanguage: HTML_LANG[locale],
        posts: posts.map((post) => ({
          path: localizePath(`/blog/${post.slug}`),
          name: post.title,
          datePublished: post.date,
          author: post.author,
        })),
      }),
    ],
  })

  return (
    <div className="page-container">
      <div className="mx-auto max-w-[72rem]">
        <Breadcrumbs items={breadcrumbs} className="mb-6" />

        <header className="mb-10 border-b border-line pb-8 sm:mb-12">
          <span className="eyebrow">{t('blog.eyebrow')}</span>
          <h1 className="mt-3 font-serif text-3xl leading-tight text-ink sm:text-4xl">
            {t('blog.headingLead')}{' '}
            <em className="italic text-caramel-500">{t('blog.headingAccent')}</em>
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            {t('blog.indexDescription')}
          </p>
        </header>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : isError ? (
          <div className="card mx-auto max-w-xl p-8 text-center">
            <h2 className="font-serif text-xl text-ink">{t('blog.loadErrorTitle')}</h2>
            <p className="mt-2 text-sm text-muted">
              {extractApiError(error, t('blog.loadErrorFallback'))}
            </p>
            <button type="button" onClick={() => refetch()} className="btn-primary mt-5">
              {t('blog.retry')}
            </button>
          </div>
        ) : posts.length === 0 ? (
          <div className="card mx-auto max-w-xl p-8 text-center">
            <h2 className="font-serif text-xl text-ink">{t('blog.emptyTitle')}</h2>
            <p className="mt-2 text-sm text-muted">{t('blog.emptyBody')}</p>
            <Link to="/pesquisar" className="btn-primary mt-5">
              {t('blog.emptyCta')}
            </Link>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <BlogCard key={`${post.lang}:${post.slug}`} post={post} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function BlogCard({ post }: { post: BlogPostMeta }) {
  const { locale, t } = useLocale()
  return (
    <article
      data-testid="blog-card"
      className="card card-hover flex h-full flex-col overflow-hidden"
    >
      <Link
        to={`/blog/${post.slug}`}
        data-testid="blog-card-cover"
        className="group block aspect-[16/10] overflow-hidden bg-surface-alt"
        tabIndex={-1}
        aria-hidden="true"
      >
        <ImageFallback
          src={post.coverImage}
          alt=""
          variant="generic"
          decorative
          imgClassName="object-top transition-transform duration-500 group-hover:scale-[1.02]"
        />
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] uppercase tracking-caps text-subtle">
          <time dateTime={post.date}>{formatBlogDate(post.date, locale)}</time>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span>{t('blog.readingTime', { minutes: post.readingMinutes })}</span>
        </div>
        <h2 className="font-serif text-xl leading-snug text-ink">
          <Link
            to={`/blog/${post.slug}`}
            data-testid="blog-card-link"
            className="transition-colors hover:text-caramel-500"
          >
            {post.title}
          </Link>
        </h2>
        <p className="line-clamp-3 text-sm leading-relaxed text-muted">{post.excerpt}</p>
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4 text-xs text-subtle">
          <span>{post.author}</span>
          <Link
            to={`/blog/${post.slug}`}
            tabIndex={-1}
            aria-hidden="true"
            className="inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-caps text-caramel-500 hover:underline"
          >
            {t('blog.readArticle')} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </article>
  )
}
