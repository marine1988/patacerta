# SEO — decisões técnicas e onde vivem

> Auditoria de referência: `docs/audits/2026-12-25-seo-geo-audit.md`.
> Este documento registra as **decisões** para que uma mudança futura não as
> reverta por engano. Implementação e testes vivem no código citado.

## 1. Canonicals

- **Regra geral:** o canónico é o path sem query string. Filtros de pesquisa
  (`raca`, `distrito`, `preco`, `page`, `vista`, …) não criam URLs indexáveis —
  `/pesquisar?raca=labrador` canonicaliza para `/pesquisar`.
- **Exceção única — vista de serviços:** `/pesquisar?tipo=servicos` (PT) e
  `/en/search?tipo=servicos` (EN) têm **canónico próprio self**, porque são uma
  superfície de produto distinta (metade do catálogo) publicada na sitemap.
- Implementação: `splitCanonicalPath` / `searchCanonicalPath` em
  `apps/web/src/lib/seo.ts` (funções puras, testadas). `usePageMeta` é o único
  consumidor: aplica o locale ao path e acrescenta a query canónica (vazia ou
  `?tipo=servicos`).
- `canonicalUrlFromPath` continua a remover **toda** a query (não usar para
  casos novos sem passar por `splitCanonicalPath`).
- **404:** a página `NotFound` não emite `<link rel="canonical">`
  (`noCanonical: true`) — canonical para um URL inexistente é sinal errado.

## 2. hreflang / idiomas

- Pares PT⇄EN em `apps/web/src/i18n/routes.ts` (`ROUTE_PAIRS`); `HTML_LANG`
  (`pt-PT`/`en`), `OG_LOCALE`, `INTL_LOCALE`.
- Toda a página pública com par emite 3 alternates: `pt-PT`, `en`,
  `x-default` (→ PT). Artigos de blog sem tradução emitem só o hreflang do
  próprio idioma (`alternatePaths: 'self'`); pares traduzidos usam os slugs
  reais (`translationOf`).
- Páginas `noindex` (admin, área pessoal, publicar, 404) não emitem alternates.
- `WebSite` JSON-LD declara `inLanguage: ['pt-PT', 'en']` e um `SearchAction`
  por idioma (target `/pesquisar` e `/en/search`); `Organization.knowsLanguage`
  idem.

## 3. 404 real (`SEO-04`)

- Rotas desconhecidas devolvem **HTTP 404** com o shell da SPA (o utilizador vê
  o `NotFound`; bots vêem 404). Rotas válidas (allowlist em
  `apps/web/nginx.conf.template` → `location @spa`, espelho de `App.tsx`)
  devolvem 200.
- Implementação: `try_files $uri $uri/ @spa` em `location /`; `@spa` faz
  `rewrite ^ /index.html last` se o `$uri` casar a allowlist, senão
  `return 404` → `error_page 404 /index.html` (status 404 preservado, corpo
  HTML). Rotas com segmento dinâmico (`/blog/:slug`, `/criador/:id`, landings)
  dão 200 no servidor; o 404 de slug inexistente é client-side com `noindex`
  (documentado na card — o nginx não consulta a BD).
- **Ao acrescentar uma rota em `App.tsx`, acrescentar o padrão à allowlist do
  nginx** ou a rota passa a 404 para pedidos diretos/refresh.

## 4. Open Graph / Twitter

- Imagem default: **PNG raster 1200×630** (`apps/web/public/og-image.png`,
  gerado de `og-image.svg` com `rsvg-convert`). SVG não é renderizado por
  WhatsApp/Facebook/LinkedIn/X.
- `index.html` (estático) e `seo.ts` (`DEFAULT_OG_IMAGE`) apontam para o PNG;
  `og:image:type` = `image/png`; `og:image:width/height` = 1200/630.
- `og:image:alt` e `twitter:image:alt` acompanham sempre a imagem
  (`DEFAULT_OG_IMAGE_ALT` ou `imageAlt` por página). Não há perfil X oficial:
  `twitter:site` **não** é emitido (não inventar handle).
- `og:type` por tipo de página: `website` (home, pesquisa, landings, serviço,
  legal, etc.), `article` (só artigos de blog), `profile` (ficha de criador).
- Quando a página passa `imageUrl` própria (capa de blog, foto de criador ou
  serviço), `og:image:width/height` são removidos (dimensões desconhecidas) e
  `og:image:type` é derivado da extensão (`ogImageType`). `imageAlt` deve
  acompanhar (títulos/descrições quando aplicável).
- `Organization.logo` usa `icon-512.png` (raster ≥112px) como `ImageObject`
  512×512; `contactPoint` = `info@patacerta.pt` (PT/EN).

## 5. JSON-LD

- Global (`<SiteJsonLd />`): `Organization` + `WebSite`.
- Por página (`usePageMeta`): `BreadcrumbList`, `ItemList` (landings/pesquisa),
  `LocalBusiness` (criador), `Service` (serviço), `BlogPosting` (artigo),
  `FAQPage`.
- O script `data-managed="patacerta-page"` é **sempre removido e recriado** no
  efeito; se a página não passa `jsonLd` não existe script (nunca um
  `<script type="application/ld+json">` vazio — `JSON.parse('')` falha).
- `inLanguage` dos nós por página segue o locale; o global é deliberadamente
  bilingue (PT+EN).

## 6. Sitemap (`/sitemap.xml`)

- Fonte: `apps/api/src/modules/sitemap/sitemap.router.ts`. Cache Redis
  (`sitemap:xml:v2:<host>`), `Cache-Control: public, max-age=3600`.
- **Sem** `<changefreq>` nem `<priority>` (ignorados pelo Google; ruído).
- `<lastmod>` é sempre uma data real:
  - estáticas: `STATIC_PAGES_LASTMOD` (data fixa; actualizar quando a copy/estrutura
    estática mudar de forma material) — nunca `now`;
  - blog: índice = data do artigo mais recente; artigo = `date` do frontmatter;
  - criador/serviço: `updatedAt`;
  - landing serviço×localização: `updatedAt` mais recente dos serviços que a
    compõem.
- Entram: estáticas PT/EN, `/blog` + artigos publicados, criadores/serviços
  ativos, landings com ≥1 serviço ativo, `/pesquisar?tipo=servicos` e
  `/en/search?tipo=servicos`.
- **Fora:** `/feedback` e `/en/feedback` (noindex, formulário), admin/área
  pessoal, landings vazias.
- Alternates `xhtml:link` por par de idiomas (PT, EN, x-default).
- Artigos com `date` futura (UTC) **não são publicados**: filtro em
  `getPublishedPosts` (`todayUtcIso`) — aplica-se à API, ao índice do blog e à
  sitemap. Agendar um artigo = data futura no frontmatter.

## 7. robots.txt / política de bots

- `apps/web/public/robots.txt`; host sempre via `__PUBLIC_URL__` (nunca literal).
- Permitido (retrieval/citação em AI): `ChatGPT-User`, `OAI-SearchBot`,
  `ClaudeBot`, `PerplexityBot` + genéricos.
- Bloqueado (treino): `GPTBot`, `anthropic-ai`, `Google-Extended`, `CCBot`,
  `Bytespider`, `Applebot-Extended`, `FacebookBot`, `Meta-ExternalAgent`.
- **Não** existe `Disallow: /api/`: bloquearia o fetch do Googlebot. A API
  protege-se com `X-Robots-Tag: noindex` em **todas** as respostas
  (`apps/api/src/middleware/noindex.ts`, montado em `apps/api/src/index.ts`).
  Escolha Express (não nginx): cobre erros, rate-limit, acesso direto à API e
  não toca em `/sitemap.xml` (XML legítimo, fora de `/api`).
- `X-Robots-Tag: noindex, nofollow` em stage/preview via `ROBOTS_HEADER`
  (nginx/compose). Produção: vazio.

## 8. Redireccionamentos (nginx, server-level)

- `301 /index.html` → `/` (preserva query).
- `301` barra final → sem barra (`/blog/` → `/blog`), excepto `/api/` e
  `/patacerta-uploads/`.
- `301` caixa: rotas estáticas conhecidas (`/Pesquisar` → `/pesquisar`,
  `/EN/Search` → `/en/search`, …). Slugs dinâmicos são case-sensitive e não são
  "corrigidos" (caixa errada → 404).
- Legado client-side (200): `/diretorio`, `/servicos`, `/mapa`, `/explorar`,
  `/painel`, `/publicar/*`, `/onboarding/criador` e equivalentes EN.

## 9. Landings serviço×localização (`SEO-07`)

- Pares homónimos distrito vs concelho (ex.: `/servicos/treino/lisboa` e
  `/servicos/treino/lisboa/lisboa`) distinguem-se no `<title>`/H1 e no
  breadcrumb: `"{category} no distrito de {place}"` vs
  `"{category} em {place} (concelho)"` (EN `in {place} district` /
  `in {place} (municipality)`); breadcrumb `"Distrito de {place}"` vs
  `"{place} (concelho)"`. Ambas as URLs continuam válidas, na sitemap e com
  alternates PT/EN.
- Breadcrumb de categoria usa `categoryId=<id>` (query que a pesquisa entende);
  o mesmo critério nas landings e na ficha de serviço (não usar `categoria`,
  que espera slug).

## 10. Imagens / alt

- Conteúdo de utilizador continua a passar por `ImageFallback`; o fallback
  mantém-se.
- `alt` não vazio em: capas do índice do blog (`post.title`), capa do artigo,
  galeria da ficha de criador (label do botão/lightbox), ficha de serviço
  (título + nº da foto).
- Imagens decorativas só quando o elemento pai já tem nome acessível próprio
  (ex.: avatares/iniciais).

## 11. i18n

- Copy de UI sempre via `t()` — incluindo `PedirServicoPage` (PT/EN completos
  em `dictionary.ts`, `requestService.*`). `pt` é a fonte de chaves; `en` tem
  de implementar o mesmo conjunto (o `tsc` falha se faltar).
- `/en/request-service` usa título/H1/labels/validações EN; canonical/og:url
  saem no locale (`usePageMeta` localiza `canonicalPath`).
- Dados da BD (nomes de categorias, distritos, títulos de serviços) não se
  traduzem.

## 12. Testes que guardam estas decisões

- API: `apps/api/src/modules/blog/blog.test.ts` (filtro de datas futuras),
  `apps/api/src/modules/sitemap/sitemap.router.test.ts` (lastmod real, sem
  changefreq/priority, `/feedback` fora, alternates, host),
  `apps/api/src/middleware/noindex.test.ts`.
- Web unit: `apps/web/src/lib/seo.test.ts`, `apps/web/src/hooks/usePageMeta.test.ts`,
  `apps/web/src/lib/jsonld.test.ts`, `apps/web/src/nginx-security-headers.test.ts`.
- E2E: `apps/web/e2e/specs/seo-quickwins.spec.ts` (@prod-safe) + specs
  existentes `seo-metadata`, `seo-landings`, `i18n-content`, `blog*`.
