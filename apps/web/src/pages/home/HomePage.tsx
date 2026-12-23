import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { SearchBar } from '../../components/shared/SearchBar'
import { FeaturedCarousel, FeaturedBadge } from '../../components/home/FeaturedCarousel'
import { BreedSlider } from '../../components/home/BreedSlider'
import { Badge } from '../../components/ui/Badge'
import { ImageFallback } from '../../components/ui/ImageFallback'
import { StarRating } from '../../components/shared/StarRating'
import { formatPrice, type ServicePriceUnit } from '../../lib/format'
import { usePageMeta } from '../../hooks/usePageMeta'

interface FeaturedService {
  id: number
  slug: string | null
  title: string
  priceCents: number
  priceUnit: ServicePriceUnit
  currency: string
  /** Decimal serializado pelo Prisma vem como string. */
  avgRating: number | string | null
  reviewCount: number
  featuredUntil: string | null
  photos: { id: number; url: string; sortOrder: number }[]
  category: { id: number; nameSlug: string; namePt: string }
  district: { id: number; namePt: string }
  municipality: { id: number; namePt: string }
}

interface FeaturedBreeder {
  id: number
  slug: string | null
  businessName: string
  description: string | null
  avgRating: number | string | null
  reviewCount: number
  featuredUntil: string | null
  district: { id: number; namePt: string }
  municipality: { id: number; namePt: string }
  photos: { id: number; url: string; sortOrder: number }[]
}

interface FeaturedResponse {
  services: FeaturedService[]
  breeders: FeaturedBreeder[]
}

interface HomeReviewItem {
  id: number
  rating: number
  text: string
  authorFirstName: string
  targetType: 'breeder' | 'service'
  targetName: string
  targetSlug: string
  createdAt: string
}

interface HomeReviewsResponse {
  summary: { avgRating: number | null; count: number }
  items: HomeReviewItem[]
}

export function HomePage() {
  const [showStickySearch, setShowStickySearch] = useState(false)
  const [stickySearchTop, setStickySearchTop] = useState<number | null>(null)
  const searchSectionRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const section = searchSectionRef.current
    const header = document.querySelector('header')
    if (!section || !header) return
    const measuredHeader: HTMLElement = header

    function updateStickySearch() {
      const headerRect = measuredHeader.getBoundingClientRect()
      // O header é sticky e muda de altura com o breakpoint. Medir a
      // geometria real evita a faixa entre a barra fixa e o header.
      setStickySearchTop(headerRect.bottom)
      const currentSection = searchSectionRef.current
      if (currentSection) {
        setShowStickySearch(currentSection.getBoundingClientRect().bottom <= headerRect.bottom)
      }
    }

    updateStickySearch()
    const resizeObserver = new ResizeObserver(updateStickySearch)
    resizeObserver.observe(measuredHeader)
    window.addEventListener('scroll', updateStickySearch, { passive: true })
    window.addEventListener('resize', updateStickySearch)
    return () => {
      resizeObserver.disconnect()
      window.removeEventListener('scroll', updateStickySearch)
      window.removeEventListener('resize', updateStickySearch)
    }
  }, [])

  usePageMeta({
    title: 'Criadores Verificados e Serviços para Cães em Portugal',
    description:
      'Directório de criadores de cães verificados (DGAV/LOP) e serviços para cães em Portugal. Simulador de raça, perfis transparentes e avaliações reais de tutores.',
    canonicalPath: '/',
    // Organization + WebSite JSON-LD são injectados globalmente em <SiteJsonLd />
    // (App.tsx). Não duplicar aqui.
  })

  const {
    data: featured,
    isLoading: featuredLoading,
    isError: featuredError,
    refetch: refetchFeatured,
  } = useQuery<FeaturedResponse>({
    queryKey: ['home-featured'],
    queryFn: () => api.get('/home/featured').then((r) => r.data),
    // Cache curto para nao reembaralhar a cada navegacao mas variar entre sessoes.
    staleTime: 30_000,
  })

  // Prova social (avaliacoes reais). Falha de rede/API e' silenciosa: a
  // seccao simplesmente nao aparece, o resto da homepage fica intacto.
  const { data: reviews } = useQuery<HomeReviewsResponse>({
    queryKey: ['home-reviews'],
    queryFn: () => api.get('/home/reviews').then((r) => r.data),
    staleTime: 60_000,
    retry: false,
  })

  return (
    <div>
      {/* ============================================================
       * HERO EDITORIAL — primeiro elemento do site.
       * ============================================================ */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="mx-auto max-w-[72rem] px-4 pb-6 pt-7 sm:px-6 lg:px-8 lg:pb-8 lg:pt-8">
          <p className="eyebrow mb-3 sm:mb-4">◆ Criadores e Serviços · Portugal</p>

          <div className="grid gap-7 lg:grid-cols-[1.3fr_1fr] lg:items-end lg:gap-10">
            <div>
              <h1 className="font-serif text-[2.15rem] leading-[1.06] sm:text-[4.25rem] lg:text-[3.75rem]">
                O portal dos
                <br />
                <em className="text-caramel-500">patudos</em> em Portugal.
              </h1>
              <p className="mt-3 max-w-lg text-base leading-relaxed text-muted sm:mt-4 lg:mt-5 lg:text-lg">
                Encontre criadores verificados ou serviços de confiança para o seu cão — passeios,
                pet-sitting, treino e muito mais. Curadoria rigorosa, contacto directo e informação
                clara para decidir bem.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3 lg:mt-6 lg:gap-4">
                <Link to="/pesquisar" className="btn-primary">
                  Pesquisar criadores
                </Link>
                <Link to="/pesquisar?tipo=servicos" className="btn-secondary">
                  Ver serviços
                </Link>
                <Link to="/pedir-servico" className="btn-secondary">
                  Pedir um serviço
                </Link>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-muted sm:mt-5">
                Criadores verificados DGAV/LOP · Avaliações reais · Contacto directo
              </p>
            </div>

            <aside className="hidden border-l border-line pl-8 lg:block">
              <img src="/malinois-hero.png" alt="Pastor Belga Malinois" className="mb-4 w-full" />
              <p className="eyebrow-muted mb-4">— Manifesto</p>
              <p className="font-serif text-xl italic leading-snug text-ink">
                «Acreditamos que cuidar bem de um patudo começa em escolher bem — quem o cria, quem
                o passeia, quem o acompanha. Rigor, transparência e cuidado em cada passo.»
              </p>
            </aside>
          </div>
        </div>
      </section>

      {/* ============================================================
       * SEARCH — segundo elemento.
       * ============================================================ */}
      <section
        ref={searchSectionRef}
        aria-label="Pesquisar criadores e serviços"
        data-testid="home-search"
        className="border-b border-line"
      >
        <div className="mx-auto max-w-[72rem] px-4 pb-4 sm:px-6 sm:pb-5 lg:px-8 lg:pb-4">
          <SearchBar showSearchType idPrefix="home-search" />
        </div>
      </section>

      {/* ============================================================
       * SERVIÇOS EM FOCO — carousel de serviços
       * ============================================================ */}
      <section data-testid="home-featured-services" className="border-t border-line">
        <div className="mx-auto max-w-[72rem] px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-8">
          <FeaturedCarousel
            eyebrow="◆ Destaques · Serviços"
            title="Serviços em foco"
            isLoading={featuredLoading}
            errorMessage={
              featuredError ? 'Não foi possível carregar os serviços em destaque.' : null
            }
            onRetry={() => refetchFeatured()}
            emptyMessage="Sem serviços em destaque de momento."
            skeleton={<FeaturedServiceSkeleton />}
          >
            {featured?.services.map((s) => (
              <FeaturedServiceItem key={s.id} service={s} />
            ))}
          </FeaturedCarousel>
          <div className="mt-6 text-center sm:mt-8">
            <Link to="/pesquisar?tipo=servicos" className="btn-secondary">
              Ver todos os serviços
            </Link>
          </div>
        </div>
      </section>

      {/* ============================================================
       * CRIADORES EM FOCO — quarto elemento.
       * ============================================================ */}
      <section
        aria-label="Criadores em foco"
        data-testid="home-featured-breeders"
        className="border-b border-line"
      >
        <div className="mx-auto max-w-[72rem] px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
          <FeaturedCarousel
            eyebrow="◆ Destaques · Criadores"
            title="Criadores em foco"
            isLoading={featuredLoading}
            errorMessage={
              featuredError ? 'Não foi possível carregar os criadores em destaque.' : null
            }
            onRetry={() => refetchFeatured()}
            emptyMessage="Sem criadores em destaque de momento."
            skeleton={<FeaturedBreederSkeleton />}
          >
            {featured?.breeders.map((b) => (
              <FeaturedBreederItem key={b.id} breeder={b} />
            ))}
          </FeaturedCarousel>
          <div className="mt-6 text-center sm:mt-8">
            <Link to="/pesquisar" className="btn-secondary">
              Ver todos os criadores
            </Link>
          </div>
        </div>
      </section>

      {/* ============================================================
       * SIMULADOR — quinto elemento, abaixo dos criadores em foco.
       * Layout 2 colunas (desktop): texto à esquerda, slider à direita.
       * No mobile: stack (texto em cima, slider abaixo).
       * ============================================================ */}
      <section
        aria-labelledby="home-simulator-title"
        data-testid="home-simulator-cta"
        className="border-b border-line bg-surface-alt"
      >
        <div className="mx-auto max-w-[72rem] px-4 py-10 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
          <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_1fr] lg:gap-12">
            <div>
              <p className="eyebrow mb-3 sm:mb-4">◆ Simulador de raça</p>
              <h2
                id="home-simulator-title"
                className="font-serif text-2xl leading-tight text-ink sm:text-3xl lg:text-4xl"
              >
                Quer saber qual a raça{' '}
                <em className="italic text-caramel-500">mais compatível consigo</em>?
              </h2>
              <p className="mt-3 max-w-lg text-base leading-relaxed text-muted sm:mt-4">
                Responda a 5 perguntas rápidas e descubra as raças que melhor encaixam no seu estilo
                de vida, espaço e rotina.
              </p>
              <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted sm:mt-6">
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-caramel-500" />5 perguntas simples
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-caramel-500" />2 minutos
                </li>
                <li className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-caramel-500" />
                  Gratuito, sem registo
                </li>
              </ul>
              <div className="mt-6 sm:mt-8">
                <Link to="/simulador-raca" className="btn-primary">
                  Começar simulador →
                </Link>
              </div>
            </div>
            <BreedSlider />
          </div>
        </div>
      </section>

      <p
        id="home-simulator-note"
        data-testid="home-simulator-note"
        className="mx-auto max-w-[72rem] px-4 py-3 text-xs leading-relaxed text-muted sm:px-6 sm:py-4 lg:px-8"
      >
        <em className="not-italic font-medium">Nota:</em> o simulador é apenas uma ferramenta de
        orientação. Cada cão é único e a escolha final deve ser feita em conjunto com criadores,
        veterinários ou associações de adopção.
      </p>

      {/* ============================================================
       * PROVA SOCIAL — só renderiza quando existem avaliações reais
       * (prod com 0 avaliações não mostra a secção).
       * ============================================================ */}
      {reviews && reviews.items.length > 0 && (
        <HomeReviewsSection summary={reviews.summary} items={reviews.items} />
      )}

      {showStickySearch && stickySearchTop !== null && (
        <div
          data-testid="sticky-search"
          className="fixed inset-x-0 z-30 border-b border-line bg-bg/95 backdrop-blur-md"
          style={{ top: stickySearchTop }}
        >
          <div className="mx-auto max-w-[72rem] px-6 py-2 lg:px-8">
            <SearchBar compact showSearchType idPrefix="sticky-search" />
          </div>
        </div>
      )}

      {/* ============================================================
       * PILLARS — 3 features em grelha editorial
       * ============================================================ */}
      <section className="border-t border-line bg-surface-alt">
        <div className="mx-auto max-w-[72rem] px-4 py-10 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
          <div className="mb-6 max-w-2xl sm:mb-8">
            <p className="eyebrow mb-4 sm:mb-6">— O que nos distingue</p>
            <h2 className="font-serif text-2xl leading-tight text-ink sm:text-3xl lg:text-4xl">
              Três princípios que nos guiam em{' '}
              <em className="italic text-caramel-500">cada verificação</em>.
            </h2>
          </div>

          <div className="grid gap-6 md:grid-cols-3 lg:gap-8">
            <Pillar
              number="01"
              title="Verificação documental"
              description="Confirmamos registo DGAV, NIF e documentação de cada criador antes de aprovar o perfil. Sem exceções."
            />
            <Pillar
              number="02"
              title="Transparência de linhagem"
              description="Progenitores identificados, histórico de ninhadas e testes de saúde visíveis para quem está interessado."
            />
            <Pillar
              number="03"
              title="Comunicação directa"
              description="Mensagens privadas entre famílias e criadores, com moderação e respeito pelo bem-estar animal."
            />
          </div>
        </div>
      </section>

      {/* ============================================================
       * SERVIÇOS — nova vertical em destaque
       * ============================================================ */}
      <section className="border-t border-line">
        <div className="mx-auto max-w-[72rem] px-6 py-10 sm:py-14 lg:px-8 lg:py-14">
          <div className="mb-8 max-w-2xl sm:mb-8">
            <p className="eyebrow mb-4 sm:mb-6">◆ Serviços para patudos</p>
            <h2 className="font-serif text-2xl leading-tight text-ink sm:text-3xl lg:text-4xl">
              Profissionais de confiança, <em className="italic text-caramel-500">perto de si</em>.
            </h2>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted sm:mt-6">
              Anúncios de prestadores verificados em Portugal. Pesquise por categoria, distrito ou
              proximidade — e fale directamente com quem vai cuidar do seu animal.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3 lg:gap-6">
            <ServiceCategoryCard
              eyebrow="01"
              title="Passeios"
              description="Passeadores experientes para o dia-a-dia ou ocasiões pontuais. Horários flexíveis, encontros presenciais antes de começar."
              href="/pesquisar?tipo=servicos&categoria=passeio"
            />
            <ServiceCategoryCard
              eyebrow="02"
              title="Pet-sitting"
              description="Acompanhamento ao domicílio enquanto está fora. Alimentação, medicação, companhia — sem o stress de um canil."
              href="/pesquisar?tipo=servicos&categoria=pet-sitting"
            />
            <ServiceCategoryCard
              eyebrow="03"
              title="Treino"
              description="Treinadores que trabalham obediência, comportamento e socialização — métodos de reforço positivo, sessões individuais ou em grupo."
              href="/pesquisar?tipo=servicos&categoria=treino"
            />
            <ServiceCategoryCard
              eyebrow="04"
              title="Tosquia"
              description="Banhos, tosquias e cuidados de pelagem em salão ou ao domicílio. Profissionais que respeitam o ritmo do cão e explicam cada passo."
              href="/pesquisar?tipo=servicos&categoria=tosquia"
            />
            <ServiceCategoryCard
              eyebrow="05"
              title="Pet hotel"
              description="Alojamento com supervisão enquanto está de viagem. Espaço próprio, rotina próxima da de casa e actualizações durante a estadia."
              href="/pesquisar?tipo=servicos&categoria=pet-hotel"
            />
            <ServiceCategoryCard
              eyebrow="06"
              title="Visitas diárias"
              description="Visitas ao seu domicílio para alimentar, passear e fazer companhia — ideal para dias longos ou viagens curtas."
              href="/pesquisar?tipo=servicos&categoria=visitas-diarias"
            />
          </div>

          <div className="mt-8 flex flex-col items-start gap-5 border-t border-line pt-6 sm:mt-10 sm:flex-row sm:items-center sm:justify-between sm:pt-8">
            <p className="font-serif text-lg italic text-muted">
              Em breve: veterinária, transporte e fotografia.
            </p>
            <Link to="/pesquisar?tipo=servicos" className="btn-primary">
              Ver todos os serviços
            </Link>
          </div>
        </div>
      </section>

      {/* ============================================================
       * CTA — registar criador
       * ============================================================ */}
      <section className="border-t border-line bg-surface-alt">
        <div className="mx-auto max-w-[72rem] px-6 py-10 text-center sm:py-14 lg:px-8 lg:py-14">
          <p className="eyebrow mb-4 sm:mb-6">◆ Criadores e prestadores de serviços</p>
          <h2 className="font-serif mx-auto max-w-2xl text-2xl leading-tight text-ink sm:text-3xl lg:text-4xl">
            Faça parte de uma rede <em className="italic text-caramel-500">criteriosa</em> de
            profissionais portugueses.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted sm:mt-6">
            Visibilidade junto de famílias que procuram rigor, perfil curado e adesão gratuita.
          </p>
          <div className="mt-7 flex flex-col items-center justify-center gap-5 sm:mt-10 sm:flex-row sm:gap-6">
            <Link to="/registar" className="btn-primary btn-lg">
              Juntar-me à PataCerta
            </Link>
            <Link to="/area-pessoal?tab=servicos" className="link-editorial">
              Oferecer serviços →
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}

/* ============================================================
 * Secção de prova social — avaliações reais de criadores/serviços
 * ============================================================ */
function HomeReviewsSection({
  summary,
  items,
}: {
  summary: HomeReviewsResponse['summary']
  items: HomeReviewItem[]
}) {
  const avgValue = summary.avgRating
  const avgLabel =
    avgValue == null || !Number.isFinite(avgValue) || avgValue <= 0
      ? null
      : avgValue.toFixed(1).replace('.', ',')

  return (
    <section
      aria-labelledby="home-reviews-title"
      data-testid="home-reviews"
      className="border-t border-line"
    >
      <div className="mx-auto max-w-[72rem] px-4 py-10 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
        <div className="mb-8 max-w-2xl sm:mb-10">
          <p className="eyebrow mb-4 sm:mb-6">◆ Prova social · Avaliações reais</p>
          <h2
            id="home-reviews-title"
            className="font-serif text-2xl leading-tight text-ink sm:text-3xl lg:text-4xl"
          >
            Avaliações de quem já usou o <em className="italic text-caramel-500">PataCerta</em>
          </h2>
          {avgLabel && summary.count > 0 && (
            <p
              data-testid="home-reviews-summary"
              className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted sm:mt-5"
            >
              <StarRating
                rating={Math.round(summary.avgRating ?? 0)}
                size="sm"
                label={`Média de ${avgLabel} de 5 estrelas`}
              />
              <span className="font-semibold text-ink">{avgLabel} de 5</span>
              <span aria-hidden="true">·</span>
              <span>
                {summary.count} {summary.count === 1 ? 'avaliação' : 'avaliações'} de criadores e
                serviços
              </span>
            </p>
          )}
        </div>

        <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map((review) => (
            <li key={`${review.targetType}-${review.id}`} className="h-full">
              <article className="flex h-full flex-col border border-line bg-surface p-6">
                <StarRating
                  rating={review.rating}
                  size="sm"
                  label={`Avaliação ${review.rating} de 5 estrelas`}
                />
                <blockquote className="mt-4 flex-1 break-words text-sm leading-relaxed text-ink">
                  «{review.text}»
                </blockquote>
                <footer className="mt-5 border-t border-line pt-4">
                  <p className="text-sm font-medium text-ink">{review.authorFirstName}</p>
                  <Link
                    to={
                      review.targetType === 'breeder'
                        ? `/criador/${review.targetSlug}`
                        : `/servicos/${review.targetSlug}`
                    }
                    className="mt-1 inline-block break-words text-xs font-medium text-caramel-700 underline-offset-2 hover:underline dark:text-caramel-300"
                  >
                    {review.targetType === 'breeder' ? 'Criador' : 'Serviço'}: {review.targetName}
                  </Link>
                </footer>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Pillar({
  number,
  title,
  description,
}: {
  number: string
  title: string
  description: string
}) {
  return (
    <article className="group">
      <p className="font-serif text-5xl font-normal italic text-caramel-500">{number}</p>
      <h3 className="mt-4 font-serif text-2xl text-ink sm:mt-6">{title}</h3>
      <p className="mt-3 text-sm leading-relaxed text-muted sm:mt-4">{description}</p>
      <div className="mt-4 h-px w-12 bg-caramel-500 transition-all duration-300 group-hover:w-24 sm:mt-6" />
    </article>
  )
}

function ServiceCategoryCard({
  eyebrow,
  title,
  description,
  href,
}: {
  eyebrow: string
  title: string
  description: string
  href: string
}) {
  return (
    <Link
      to={href}
      className="group block border border-line bg-surface p-6 transition-colors duration-200 hover:border-caramel-500 sm:p-8 lg:p-10"
    >
      <p className="font-serif text-4xl font-normal italic text-caramel-500">{eyebrow}</p>
      <h3 className="mt-4 font-serif text-2xl text-ink sm:mt-6">{title}</h3>
      <p className="mt-3 text-sm leading-relaxed text-muted sm:mt-4">{description}</p>
      <div className="mt-6 flex items-center gap-3 sm:mt-8">
        <span className="text-[11px] font-medium uppercase tracking-caps text-caramel-500 transition-colors group-hover:text-caramel-700">
          Pesquisar
        </span>
        <span className="h-px w-12 bg-caramel-500 transition-all duration-300 group-hover:w-24" />
      </div>
    </Link>
  )
}

/* ============================================================
 * Cards horizontais para os carrosseis de destaques
 * ============================================================ */
const ITEM_CLASSES = 'relative w-72 flex-shrink-0 snap-start sm:w-80'

/** Coage avgRating (Decimal Prisma vem como string) e arredonda a 1 casa. */
function formatRating(value: number | string | null | undefined): string | null {
  if (value == null) return null
  const n = typeof value === 'string' ? parseFloat(value) : value
  if (!Number.isFinite(n) || n <= 0) return null
  return n.toFixed(1)
}

function FeaturedServiceItem({ service: s }: { service: FeaturedService }) {
  const cover = s.photos[0]?.url ?? null
  const isPromoted = s.featuredUntil != null && new Date(s.featuredUntil) > new Date()
  const rating = formatRating(s.avgRating)

  return (
    <Link
      to={`/servicos/${s.slug ?? s.id}`}
      className={`${ITEM_CLASSES} group block border border-line bg-surface transition-colors hover:border-caramel-500`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-alt">
        <ImageFallback
          src={cover}
          alt={s.title}
          variant="service"
          label="Sem fotografia"
          className="h-full w-full"
        />
        {isPromoted && <FeaturedBadge />}
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <Badge variant="blue">{s.category.namePt}</Badge>
          <span className="whitespace-nowrap text-sm font-semibold text-ink">
            {formatPrice(s.priceCents, s.priceUnit)}
          </span>
        </div>
        <h3 className="mt-3 line-clamp-2 font-serif text-base text-ink">{s.title}</h3>
        <p className="mt-2 text-xs text-muted">
          {s.municipality.namePt}, {s.district.namePt}
        </p>
        {rating && s.reviewCount > 0 && (
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            <span className="sr-only">
              Avaliação {rating} de 5, {s.reviewCount}{' '}
              {s.reviewCount === 1 ? 'avaliação' : 'avaliações'}
            </span>
            <span aria-hidden="true" className="font-semibold text-yellow-600">
              {rating}
            </span>
            <svg
              aria-hidden="true"
              focusable="false"
              className="h-3.5 w-3.5 text-yellow-400"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
            </svg>
            <span aria-hidden="true" className="text-muted">
              ({s.reviewCount})
            </span>
          </div>
        )}
      </div>
    </Link>
  )
}

function FeaturedBreederItem({ breeder: b }: { breeder: FeaturedBreeder }) {
  const cover = b.photos[0]?.url ?? null
  const isPromoted = b.featuredUntil != null && new Date(b.featuredUntil) > new Date()
  const rating = formatRating(b.avgRating)

  return (
    <Link
      to={`/criador/${b.slug ?? b.id}`}
      className={`${ITEM_CLASSES} group block border border-line bg-surface transition-colors hover:border-caramel-500`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-alt">
        <ImageFallback
          src={cover}
          alt={b.businessName}
          variant="breeder"
          label="Sem fotografia"
          className="h-full w-full"
        />
        {isPromoted && <FeaturedBadge />}
      </div>
      <div className="p-4">
        <h3 className="line-clamp-2 font-serif text-base text-ink">{b.businessName}</h3>
        <p className="mt-2 text-xs text-muted">
          {b.municipality.namePt}, {b.district.namePt}
        </p>
        {rating && b.reviewCount > 0 && (
          <div className="mt-2 flex items-center gap-1.5 text-xs">
            <span className="sr-only">
              Avaliação {rating} de 5, {b.reviewCount}{' '}
              {b.reviewCount === 1 ? 'avaliação' : 'avaliações'}
            </span>
            <span aria-hidden="true" className="font-semibold text-yellow-600">
              {rating}
            </span>
            <svg
              aria-hidden="true"
              focusable="false"
              className="h-3.5 w-3.5 text-yellow-400"
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
            </svg>
            <span aria-hidden="true" className="text-muted">
              ({b.reviewCount})
            </span>
          </div>
        )}
        {b.description && (
          <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-muted">{b.description}</p>
        )}
      </div>
    </Link>
  )
}

function FeaturedServiceSkeleton() {
  return (
    <div className="border border-line bg-surface">
      <div className="aspect-[4/3] w-full animate-pulse bg-surface-alt" />
      <div className="space-y-2 p-4">
        <div className="h-4 w-1/3 animate-pulse bg-surface-alt" />
        <div className="h-5 w-3/4 animate-pulse bg-surface-alt" />
        <div className="h-3 w-1/2 animate-pulse bg-surface-alt" />
      </div>
    </div>
  )
}

function FeaturedBreederSkeleton() {
  return (
    <div className="border border-line bg-surface">
      <div className="aspect-[4/3] w-full animate-pulse bg-surface-alt" />
      <div className="space-y-2 p-4">
        <div className="h-5 w-3/4 animate-pulse bg-surface-alt" />
        <div className="h-3 w-1/2 animate-pulse bg-surface-alt" />
        <div className="h-3 w-1/3 animate-pulse bg-surface-alt" />
      </div>
    </div>
  )
}
