import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { Link } from '../../i18n/LocalizedLink'
import { api } from '../../lib/api'
import { queryKeys } from '../../lib/queryKeys'
import { usePageMeta } from '../../hooks/usePageMeta'
import { blogPostingJsonLd, breadcrumbListJsonLd } from '../../lib/jsonld'
import { Breadcrumbs, type BreadcrumbItem } from '../../components/shared/Breadcrumbs'
import { ImageFallback } from '../../components/ui/ImageFallback'
import { Spinner } from '../../components/ui/Spinner'
import { renderMarkdown } from '../../lib/markdown'
import { formatBlogDate, type BlogListResponse, type BlogPost } from '../../lib/blog'

function isNotFoundError(error: unknown): boolean {
  return (error as { response?: { status?: number } } | null)?.response?.status === 404
}

const FALLBACK_DESCRIPTION =
  'Artigos e guias editoriais da PataCerta sobre cães, criadores verificados e serviços em Portugal.'

export function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>()

  const postQuery = useQuery<BlogPost>({
    queryKey: queryKeys.blog.post(slug),
    queryFn: async () => {
      const res = await api.get<BlogPost>(`/blog/${encodeURIComponent(slug ?? '')}`)
      return res.data
    },
    enabled: Boolean(slug),
    retry: (failureCount, error) => !isNotFoundError(error) && failureCount < 2,
  })

  const listQuery = useQuery<BlogListResponse>({
    queryKey: queryKeys.blog.list(),
    queryFn: async () => {
      const res = await api.get<BlogListResponse>('/blog')
      return res.data
    },
  })

  const post = postQuery.data
  const notFound = !slug || isNotFoundError(postQuery.error)
  const isLoading = !notFound && postQuery.isLoading
  const isError = !notFound && postQuery.isError

  const breadcrumbs: BreadcrumbItem[] = notFound
    ? [
        { name: 'Início', path: '/' },
        { name: 'Blog', path: '/blog' },
        { name: 'Artigo não encontrado', path: `/blog/${slug ?? ''}` },
      ]
    : post
      ? [
          { name: 'Início', path: '/' },
          { name: 'Blog', path: '/blog' },
          { name: post.title, path: `/blog/${post.slug}` },
        ]
      : [
          { name: 'Início', path: '/' },
          { name: 'Blog', path: '/blog' },
        ]

  usePageMeta(
    notFound
      ? {
          title: 'Artigo não encontrado — PataCerta',
          canonicalPath: `/blog/${slug ?? ''}`,
          noIndex: true,
          jsonLd: breadcrumbListJsonLd(breadcrumbs),
        }
      : post
        ? {
            title: post.title,
            description: post.excerpt,
            canonicalPath: `/blog/${post.slug}`,
            type: 'article',
            imageUrl: post.coverImage ?? undefined,
            jsonLd: [
              blogPostingJsonLd({
                path: `/blog/${post.slug}`,
                headline: post.title,
                description: post.excerpt,
                datePublished: post.date,
                author: post.author,
                image: post.coverImage,
                tags: post.tags,
              }),
              breadcrumbListJsonLd(breadcrumbs),
            ],
          }
        : {
            title: 'Blog — PataCerta',
            description: FALLBACK_DESCRIPTION,
            canonicalPath: `/blog/${slug ?? ''}`,
          },
  )

  if (isLoading) {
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
            <span className="eyebrow">◆ Blog</span>
            <h1 className="mt-3 font-serif text-3xl leading-tight text-ink">
              Artigo não encontrado
            </h1>
            <p className="mt-3 text-muted">
              O artigo que procura não existe ou foi removido. Pode voltar ao blog para ler os guias
              disponíveis.
            </p>
            <Link to="/blog" className="btn-primary mt-6">
              ← Voltar ao blog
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
            <h1 className="font-serif text-2xl text-ink">Não foi possível carregar o artigo</h1>
            <p className="mt-2 text-sm text-muted">
              Ocorreu um erro ao obter o artigo. Tente novamente dentro de momentos.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => postQuery.refetch()} className="btn-primary">
                Tentar novamente
              </button>
              <Link to="/blog" className="btn-secondary">
                ← Voltar ao blog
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
          <span aria-hidden="true">←</span> Blog
        </Link>

        <article className="mt-6">
          <header className="border-b border-line pb-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] uppercase tracking-caps text-subtle">
              <time dateTime={post.date}>{formatBlogDate(post.date)}</time>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <span>{post.readingMinutes} min de leitura</span>
            </div>
            <h1 className="mt-4 font-serif text-3xl leading-tight text-ink sm:text-4xl">
              {post.title}
            </h1>
            <p className="mt-3 text-xs uppercase tracking-caps text-subtle">Por {post.author}</p>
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
          <span className="eyebrow">◆ Próximo passo</span>
          <h2 className="mt-3 font-serif text-2xl leading-snug text-ink">
            Encontrar o <em className="italic text-caramel-500">criador certo</em>
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            Pesquise criadores verificados em Portugal ou descubra que raça encaixa melhor no seu
            dia-a-dia com o simulador.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/pesquisar" className="btn-primary">
              Pesquisar criadores verificados
            </Link>
            <Link to="/simulador-raca" className="btn-secondary">
              Simulador de raça
            </Link>
          </div>
        </aside>

        {related.length > 0 && (
          <section aria-labelledby="related-title" className="mt-12">
            <h2 id="related-title" className="eyebrow mb-4">
              ◆ Artigos relacionados
            </h2>
            <ul className="grid gap-4 sm:grid-cols-3">
              {related.map((item) => (
                <li key={item.slug}>
                  <Link
                    to={`/blog/${item.slug}`}
                    className="card card-hover block h-full p-4 no-underline"
                  >
                    <span className="text-[11px] uppercase tracking-caps text-subtle">
                      {formatBlogDate(item.date)}
                    </span>
                    <span className="mt-2 block font-serif text-lg leading-snug text-ink">
                      {item.title}
                    </span>
                    <span className="mt-2 block text-xs text-muted">
                      {item.readingMinutes} min de leitura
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
