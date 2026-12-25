# Auditoria SEO + GEO — PataCerta

**Data:** 2026-12-25
**Âmbito:** PT + EN · `https://stage.patacerta.pt` (crawl com Playwright, basic auth) e `https://patacerta.pt` (só leitura) · `dev` = `fec4a09`
**Alvo:** `docs/audits/2026-12-25-seo-geo-audit.md` (só relatório; nenhum fix de aplicação nesta card)
**Ferramentas:** `curl` (HTML cru + headers), Playwright 1.65 (chromium 1259, DOM renderizado), scripts em
`~/.hermes/cache/scratch/seo-audit/` (`crawl.mjs`, `perf.mjs`, `analyze_sitemap.py`, `classify.py`, `coverage.py`)

> Pergunta a que esta auditoria responde: **quando alguém pesquisa no Google/Bing/ChatGPT/Perplexity/Gemini,
> o PataCerta aparece e é a melhor resposta?**

---

## 1. Sumário executivo

1. **Produção está 11 dias atrás de `dev` e não tem o produto SEO actual**: o blog (34 URLs), o site EN (~100 URLs),
   as landings serviço×local, o `hreflang` e a sitemap de 200 URLs só existem em stage. Em `patacerta.pt`,
   `/blog/...` e `/en` devolvem a página 404 (`noindex`), a sitemap tem **13 URLs** (vs 200), e **não há um único
   `<link rel="alternate" hreflang>`** em nenhuma página.
2. **O site é uma SPA e o HTML cru é a mesma casca para todas as URLs** (4154 bytes, `<div id="root"></div>` vazio,
   `<title>`/`canonical`/`og:*` do home, canonical fixo em `https://patacerta.pt/`). Tudo o que não executa JS —
   `ChatGPT-User`, `OAI-SearchBot`, `ClaudeBot`, `PerplexityBot`, e os scrapers de WhatsApp/Facebook/X/LinkedIn —
   recebe zero conteúdo: `curl` com UA `ChatGPT-User` a um artigo devolve 4154 bytes com **0 ocorrências** de
   "Border Collie". **GEO (citação por answer engines) é hoje residual**, e as prévias sociais mostram sempre o
   título do home.
3. **Produção não tem inventário**: `GET /api/search/stats` em `patacerta.pt` → `breederCount: 0`, `reviewCount: 0`,
   `serviceCount: 6` (stage: 6 / 8 / 25). Mesmo com o técnico resolvido, não há conteúdo de catálogo para ranquear.
4. **O que já está bem feito (e não se deve estragar)**: no renderizado, `hreflang` PT/EN/x-default está correcto nos
   pares (incl. blog via `translationOf`), canónicos são absolutos e self-referencing, `noindex,nofollow` está onde
   deve (admin, área pessoal, publicar, auth, 404, landings vazias), `FAQPage`/`BlogPosting`/`BreadcrumbList`/`LocalBusiness`
   validam em `JSON.parse`, e o `robots.txt` permite explicitamente os bots de retrieval (mas não os de treino).
5. **Três contradições de sinal** que custam cliques: a sitemap anuncia `/pesquisar?tipo=servicos` mas o canonical
   dessa página é `/pesquisar` (a vista de serviços nunca indexa sozinha); **17 pares** de landing distrito/concelho
   homónimos têm **título e H1 idênticos**; e 17 dos 34 artigos do blog estão datados **no futuro** (até 2027-01-03),
   com esse `lastmod` a entrar na sitemap.
6. **O maior buraco de conteúdo é o catálogo de 104 raças**: existe na API (`/api/breeds`, imagens em `/breeds/<slug>.jpg`)
   e alimenta o simulador, mas **não tem uma única URL indexável**. Só há 2 artigos de raça no blog.
7. **Performance**: LCP da homepage é `/malinois-hero.png` com **647 800 bytes**; home ≈ **1,7 MB / 37 recursos**;
   as 103 imagens de raça somam **17 MB** em JPG sem `width`/`height` em nenhuma `<img>`; Google Fonts em CSS
   bloqueante; só gzip (sem brotli).
8. **Esforço para sair do 0**: ~1 dia para os quick wins de sinal (S), 2–4 dias para páginas de raça + landings com
   conteúdo, e 4–8 dias para o prerender de meta+conteúdo (o que destranca GEO e prévias sociais).

---

## 2. Findings

Severidade: **P0** bloqueia indexação/ranking ou GEO · **P1** alto impacto · **P2** melhoria.
Esforço: **S** ≤ 1 dia · **M** 2–4 dias · **L** > 4 dias.

| ID     | Sev | Área                  | Evidência (actual → esperado)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Recomendação (ficheiro / abordagem)                                                                                                                                                                                                                                                         | Esf. |
| ------ | --- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| SEO-01 | P0  | Deploy / indexação    | `prod` `/blog/bem-vindo-ao-blog-patacerta` → página 404 `noindex`; `/en` → 404; sitemap `patacerta.pt/sitemap.xml` tem **13 URLs / 0 `xhtml:link`** vs `stage` **200 / 200**; crawl prod: `alternates: []` em todas as páginas; `llms.txt` de prod ainda diz "disponível apenas em português de Portugal". → Esperado: `main` = `dev`.                                                                                                                                                                                                                                                                                                                                                                                                                     | Promover `dev` → `main` por PR + `gh pr merge --merge` (ver `docs/RELEASE_PROCESS.md`). Nada de código novo: é a promoção que já estava pendente.                                                                                                                                           | S    |
| SEO-02 | P0  | GEO / crawl sem JS    | HTML cru idêntico em `/`, `/blog/<slug>`, `/servicos/<slug>`, `/criador/<slug>`, `/servicos/treino/lisboa`: 4154 B, `<div id="root"></div>`, `<title>` do home, `canonical` fixo `https://patacerta.pt/`. `curl -A ChatGPT-User` a um artigo → 4154 B, 0×"Border Collie". → Esperado: título/descrição/OG/canonical/hreflang e conteúdo textual por rota no HTML.                                                                                                                                                                                                                                                                                                                                                                                          | Prerender (ver §6): (a) `vite build` + plugin que emite `dist/<rota>/index.html` para rotas estáticas e blog a partir do mesmo conteúdo `apps/api/content/blog/*.md`; (b) middleware Node (`/__prerender?path=`) atrás do nginx para rotas dinâmicas (criador/serviço/landing), com cache.  | L    |
| SEO-03 | P0  | Conteúdo / inventário | `https://patacerta.pt/api/search/stats` → `{"breederCount":0,"serviceCount":6,"reviewCount":0}`. Homepage e `/pesquisar` são o topo de funil de um diretório sem diretório.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Não é código: é operação (onboarding de criadores). Em paralelo, garantir que **listagens e landings vazias** continuam `noindex` (já acontece: `/servicos/tosquia/lisboa` → `noindex,nofollow`) e evitar que a home prometa um catálogo inexistente.                                       | L    |
| SEO-04 | P0  | Técnico / 404         | `/rota-inexistente-xyz`, `/en`, `/blog/slug-inexistente-xyz`, `/simulador-raca/resultado` → **HTTP 200** com página "não encontrada" + `noindex`. Qualquer path acerta no fallback do nginx → `index.html`. → Esperado: HTTP 404 real.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Resolver no servidor: lista de prefixos de rotas conhecidas no nginx (`/pesquisar`, `/blog`, `/criador`, …) — o que não casar devolve 404 (ou `/__prerender` com status). Depende naturalmente do prerender de SEO-02.                                                                      | M    |
| SEO-05 | P1  | Social / OG           | `og:image` por omissão = `https://patacerta.pt/og-image.svg` (`Content-Type: image/svg+xml`, 2527 B). Facebook, LinkedIn, WhatsApp e X **não** renderizam SVG → prévia sem imagem. E, por SEO-02, todas as URLs partilham o mesmo título/OG do home (`og:url` = `https://patacerta.pt/`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Gerar `og-image-1200x630.png` (raster) e `usePageMeta` passar a apontar `DEFAULT_OG_IMAGE` para ele (`apps/web/src/lib/seo.ts:18`, `index.html:43/59`). O OG por página só fica correcto com SEO-02.                                                                                        | S    |
| SEO-06 | P1  | Canónicos / indexação | Sitemap lista `https://stage.patacerta.pt/pesquisar?tipo=servicos` (e `/en/search?tipo=servicos`), mas o crawl mostra `canonical: https://stage.patacerta.pt/pesquisar` (`PesquisarPage.tsx` → `canonicalPath: '/pesquisar'` fixo). Consequência: a vista de **serviços** (25 serviços, 41 landings) não tem URL indexável próprio; `/pesquisar` indexa como "criadores".                                                                                                                                                                                                                                                                                                                                                                                  | Dar canónico próprio à vista de serviços (`canonicalPath: tipo === 'servicos' ? '/pesquisar?tipo=servicos' : '/pesquisar'`, idem EN) **ou** retirar a variante da sitemap. A primeira opção é a que capta "serviços para cães".                                                             | S    |
| SEO-07 | P1  | Canibalização         | `/servicos/treino/lisboa` e `/servicos/treino/lisboa/lisboa` → **mesmo `<title>`** ("Treino / Comportamento em Lisboa — PataCerta"), mesmo `<h1>`; idem `/servicos/passeio/porto` vs `/servicos/passeio/porto/porto`. **17 pares** (categoria × concelho homónimo do distrito: Lisboa, Porto, Braga, Coimbra, Faro, Aveiro, Évora, Leiria, Viseu) em que ambas as landings existem e são quase idênticas (só o contador de serviços difere).                                                                                                                                                                                                                                                                                                               | Diferenciar copy: distrito = "no distrito de Lisboa", concelho = "no concelho de Lisboa"; **ou** canonical concelho→distrito quando o concelho é a capital (`ServiceLandingPage.tsx`).                                                                                                      | S    |
| SEO-08 | P1  | Blog / datas          | 17 dos 34 ficheiros `apps/api/content/blog/**` têm `date` > 2026-12-25 (até **2027-01-03**) e estão publicados (blog index 17 + sitemap). `getPublishedPosts` não filtra por data (`blog.content.ts`). A sitemap tem `<lastmod>2027-01-02` e `2027-01-03` — valor inválido para o Google. `datePublished`/`dateModified` futuros no `BlogPosting`.                                                                                                                                                                                                                                                                                                                                                                                                         | Filtrar por `date <= hoje` em `getPublishedPosts` (deixa de emitir no index, sitemap e JSON-LD) **ou** corrigir as datas. Datas futuras minam a confiança do `lastmod`.                                                                                                                     | S    |
| SEO-09 | P1  | i18n / paridade EN    | `/en/request-service`: `<title>` "Pedir um serviço — PataCerta", `h1` "Diga-nos o que precisa.", copy em PT (`PedirServicoPage.tsx:49-54` com strings literais; é a única página pública que não usa `t()`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Mover título/descrição/H1 e copy para `pt/en` do dicionário (`apps/web/src/i18n/dictionary.ts`).                                                                                                                                                                                            | S    |
| SEO-10 | P1  | Conteúdo / intenção   | 104 raças em `GET /api/breeds` (com `imageUrl` local) e 0 páginas `/racas/<slug>`; só `/simulador-raca` (SPA, 433 caracteres de texto útil) e 2 artigos de raça (border collie, malinois). Nenhuma entrada de sitemap de raças.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Página por raça `/racas/:slug` + `/en/breeds/:slug` gerada dos atributos já existentes (energia, tamanho, vida, crianças, apartamento, exercício), 300–600 palavras, FAQ, link para criadores que criam essa raça. Maior alavanca de tráfego orgânico de longo prazo.                       | M    |
| SEO-11 | P1  | SEO local / landings  | Landings indexáveis: **17 distrito + 24 concelho** = 41 pares, só em **3 de 6** categorias activas (`passeio` 7+10, `pet-sitting` 8+12, `treino` 2+2). `tosquia`, `pet-hotel`, `visitas-diarias` têm 0 serviços → 0 landings, e os chips da home (`HomePage.tsx:382-412`) apontam para `?categoria=tosquia` etc. → resultado vazio. Cobertura: **9 de 20 distritos**, **16 de 308 concelhos**. E **nenhuma página de topo linka para uma landing** (só o detalhe de serviço → landing e landing → landing).                                                                                                                                                                                                                                                | (1) Bloco "Serviços por localidade" no footer ou hub `/servicos` com links para as landings; (2) páginas de categoria×distrito **informativas** (custos, o que perguntar, frequência) mesmo com 0 ofertas — indexáveis sem listagem vazia; (3) alargar cobertura aos 11 distritos em falta. | M    |
| SEO-12 | P1  | Performance / CWV     | Home: **1696 KB / 37 recursos**, LCP = `/malinois-hero.png` **647 800 B** (PNG), JS 206 KB (13 chunks), CSS 16.6 KB. Artigo: 368 KB, LCP `border-collie.jpg` 150 KB. Ficha de criador: 572 KB, JS 446 KB (29 chunks). `/breeds`: 103 JPG, **17 MB**, máx `greyhound.jpg` 701 KB, sem WebP/AVIF (`Accept: image/webp` devolve JPG). **Todas** as `<img>` sem `width`/`height` (CLS). Google Fonts (2 famílias, 10 ficheiros) em `<link rel=stylesheet>` bloqueante. Só `gzip` (pedido `br` → `gzip`). `index.html` sem `Cache-Control` (só ETag).                                                                                                                                                                                                           | Converter o hero e as raças para WebP/AVIF + `srcset`/`sizes`, `width`/`height` em todas as `<img>`, `fetchpriority="high"` no hero, self-host das fontes (ou `preload` + `media="print"` swap) e brotli no nginx.                                                                          | M    |
| SEO-13 | P2  | JSON-LD               | `<script type="application/ld+json" data-managed="patacerta-page">` **vazio** em `/`, `/en`, `/pedir-servico`, `/en/request-service`, `/feedback`, `/entrar`, `/registar`, `/admin`, 404 → `JSON.parse` lança `SyntaxError: Unexpected end of JSON input`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Em `usePageMeta.ts:278-283`, quando `jsonLd` é `undefined`, remover o elemento em vez de escrever `textContent = ''`.                                                                                                                                                                       | S    |
| SEO-14 | P2  | JSON-LD / breadcrumb  | Breadcrumb do detalhe de serviço: `https://…/pesquisar?tipo=servicos&categoria=3` (`ServiceDetailPage.tsx:230` passa `service.category.id` no param que espera **slug**); a landing usa `categoryId=3` (`ServiceLandingPage.tsx:118`). `PesquisarPage.tsx:85-95` só reescreve `categoria` se casar `nameSlug` → **o link do breadcrumb não filtra nada**.                                                                                                                                                                                                                                                                                                                                                                                                  | Usar `categoryId=${id}` no detalhe (consistente com a landing).                                                                                                                                                                                                                             | S    |
| SEO-15 | P2  | GEO / llms.txt        | `llms.txt` (3,9 KB) lista 4 links (home, pesquisar, simulador, EN) — **sem blog, sem FAQ, sem landings, sem raças**; descreve os serviços como "treino, banhos, alojamento, transporte" (as categorias reais são passeio, pet-sitting, treino, tosquia, pet-hotel, visitas-diárias); refere `/criador/:id` e `/servicos/:id` (hoje são slugs). **Não existe `llms-full.txt`.**                                                                                                                                                                                                                                                                                                                                                                             | Actualizar `llms.txt` (links, categorias reais, contagens, data) e gerar `llms-full.txt` no build com o texto integral dos 34 artigos + FAQ + fichas de raça (`/llms-full.txt` e `/en/llms-full.txt`).                                                                                      | M    |
| SEO-16 | P2  | Técnico / API         | `/api/*` não tem `X-Robots-Tag` em produção (stage tem-no por header de ambiente) e o `robots.txt` não menciona `/api/`. Endpoints JSON podem ser indexados como documentos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `X-Robots-Tag: noindex` nas respostas JSON da API (helmet). **Não** usar `Disallow: /api/`: bloquearia o fetch que o Googlebot precisa para renderizar.                                                                                                                                     | S    |
| SEO-17 | P2  | Sitemap               | `<lastmod>` sintético `now` em **104 das 200 entradas** (home, 18 estáticas, índice do blog, 82 landings) — todas com o mesmo timestamp, renovado a cada 5 min de cache; `changefreq`/`priority` preenchidos (ignorados pelo Google desde 2023).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `lastmod` real por página (data de conteúdo/deploy) ou omitir; remover `priority`/`changefreq`.                                                                                                                                                                                             | S    |
| SEO-18 | P2  | Micro / higiene       | (a) `twitter:site`/`og:image:alt` fixos, sem `og:image` por página; (b) `og:type=article` no detalhe de serviço e `profile` na ficha de criador; (c) `WebSite` JSON-LD só `inLanguage: pt-PT` + `SearchAction` para `/pesquisar` mesmo em páginas EN; (d) `Organization.logo` é SVG (`/icon-512.svg`) — Google pede raster ≥112 px; `knowsLanguage` string única; sem `contactPoint`; (e) `alt` vazio em 9/9 capas do índice do blog, 6/9 imagens da ficha de criador, 5/8 da ficha de serviço; (f) `/Pesquisar`, `/blog/`, `/index.html` devolvem 200 (canonical salva, mas gera duplicados); (g) `/feedback` indexável (`index,follow`) e na sitemap; (h) 404 com `<link rel=canonical>` a apontar para o URL inexistente; (i) não existe `docs/SEO.md`. | Lote de correcções pequenas; `docs/SEO.md` a registar as decisões (hreflang, canonicals, política de bots).                                                                                                                                                                                 | S    |

---

## 3. Top 10 prioridades

| #   | ID     | Porque agora                                                                                                                  | Esf. |
| --- | ------ | ----------------------------------------------------------------------------------------------------------------------------- | ---- |
| 1   | SEO-01 | Sem promoção, nada do que foi feito em `dev` (blog, EN, landings, hreflang) conta para o Google. Uma ação destranca 187 URLs. | S    |
| 2   | SEO-02 | Destranca **GEO** e as prévias sociais em simultâneo; sem isto os answer engines continuam a ver uma página em branco.        | L    |
| 3   | SEO-03 | Um diretório com 0 criadores e 0 avaliações não tem o que ranquear; é o limite real do negócio, não do código.                | L    |
| 4   | SEO-06 | A vista de serviços é metade do produto e hoje não tem URL indexável. Custo quase nulo.                                       | S    |
| 5   | SEO-07 | 17 pares de páginas quase idênticas a competir entre si em queries locais ("tosquia lisboa").                                 | S    |
| 6   | SEO-08 | Datas futuras + `lastmod` 2027 na sitemap: sinal de qualidade negativo em todo o blog.                                        | S    |
| 7   | SEO-09 | `/en/request-service` em português contradiz o hreflang `en` que a própria página declara.                                    | S    |
| 8   | SEO-11 | As landings são a única superfície de SEO local e estão isoladas: 0 links de topo, 3/6 categorias, 9/20 distritos.            | M    |
| 9   | SEO-10 | 104 raças com dados e imagens já pagos, sem URL: é o maior ganho de tráfego orgânico disponível.                              | M    |
| 10  | SEO-12 | Hero PNG de 648 KB como LCP + 17 MB de JPGs + fontes bloqueantes: CWV no vermelho em mobile.                                  | M    |

---

## 4. Quick wins (esforço S)

1. **SEO-01** — promoção `dev`→`main` (PR + merge). 187 URLs passam a existir.
2. **SEO-06** — canónico próprio para `/pesquisar?tipo=servicos` / `/en/search?tipo=servicos`.
3. **SEO-07** — distinguir títulos/H1 distrito vs concelho homónimos.
4. **SEO-08** — filtrar posts com data futura (ou corrigir as datas).
5. **SEO-09** — traduzir `PedirServicoPage` (meta + copy).
6. **SEO-13** — não emitir `<script type="application/ld+json">` vazio.
7. **SEO-14** — breadcrumb do serviço com `categoryId`.
8. **SEO-05** — `og-image` em PNG 1200×630.
9. **SEO-15** — `llms.txt` com blog/FAQ/landings + `llms-full.txt` gerado no build (a parte estática é S; o gerador é M).
10. **SEO-16** — `X-Robots-Tag: noindex` na API.
11. **SEO-17** — remover `priority`/`changefreq` e parar de reescrever `lastmod` em cada cache.
12. **SEO-18 (a–h)** — lote de micro-correcções (alt, `twitter:site`, `logo` PNG, `contactPoint`, redirect 301 de caixa/trailing slash, `noindex` em `/feedback` se o produto concordar, remover canonical do 404).

---

## 5. Oportunidades de conteúdo e de SEO local

**Categorias × localidade (o motor de SEO local)**

- Activas com oferta: `passeio`, `pet-sitting`, `treino`. **Activas sem oferta: `tosquia`, `pet-hotel`, `visitas-diarias`.**
- Landings actuais: 41 pares (17 distrito, 24 concelho), 9 de 20 distritos, 16 de 308 concelhos.
- Cobertura por omissão: Beja, Bragança, Castelo Branco, Guarda, Portalegre, Santarém, Setúbal, Viana do Castelo,
  Vila Real, Açores, Madeira (11 distritos sem nenhuma landing).
- Queries-alvo a atacar com página própria (categoria × município): `pet hotel lisboa`, `tosquia porto`,
  `passeador de cães sintra`, `pet sitting cascais`, `visitas diárias porto`, `creche para cães braga`.
- Regra: uma landing só deve ser indexável quando tem oferta **ou** conteúdo informativo real (custos, prazos, o que
  perguntar na visita). Estado vazio = `noindex` (já é o comportamento actual em `/servicos/tosquia/lisboa`).

**Catálogo de raças (104)**

- `/racas/<slug>` + `/en/breeds/<slug>`: existe já `nameSlug`, `namePt`, `fciGroup` e `imageUrl`; o simulador tem
  atributos 1–5 (energia, espaço, tempo, experiência, crianças, apartamento).
- Estrutura mínima: resumo de 40–60 palavras ("Resposta rápida"), atributos em tabela, âmbito de exercício,
  saúde/esperança média de vida, adequação a crianças, "criadores desta raça" (link dinâmico) e 3–5 FAQs.
- Long tail real: "border collie características", "serra da estrela raça", "cão de fila de são miguel temperamento".
- Ligar de `/simulador-raca` (resultados) e da ficha do criador ("raças criadas") — o grafo fecha sem trabalho extra.

**Tópicos que os artigos já cobrem** (17 PT / 17 EN, paridade completa): custo anual, primeiro cão, raça vs SRD,
apartamento, tosquia, pet hotel/férias, passeador, treinador, criar sozinho em casa, foguetes, crianças, verificações
DGAV/LOP/CPC, como escolher raça, bem-treinados, border collie, malinois, bem-vindo.

**Lacunas de conteúdo evidentes** (intenção comercial): "quanto custa um cachorro de <raça>" por raça,
"criadores de <raça> em <distrito>" (landing de raça × local), "passeador de cães: preços e seguro",
"contrato de compra de cachorro em Portugal", "saúde e garantias do cachorro" e "como reclamar / livro de
reclamações". Falta também uma página **/sobre** com metodologia de verificação e quem escreve (entidade para
E-E-A-T e para `Organization.sameAs`).

**Entidade / NAP**: hoje não existe entidade local. Criar Google Business Profile do PataCerta (escritório em
Portugal), página `/sobre`, `Organization.contactPoint`, `logo` em PNG, e manter o mesmo nome/NAP no footer, no
JSON-LD e no GBP.

---

## 6. GEO — answer engines (estado e plano de 20 pontos)

**Estado real (medido)**

- `robots.txt` permite os bots de retrieval: `ChatGPT-User`, `OAI-SearchBot`, `ClaudeBot`, `PerplexityBot` (Allow + disallow de admin/área pessoal/publicar/onboarding); bloqueia treino: `GPTBot`, `Google-Extended`, `anthropic-ai`, `CCBot`, `Applebot-Extended`, `Bytespider`, `FacebookBot`, `Meta-ExternalAgent`. `User-agent: *` = regra por omissão (Allow). **Política de bots está correcta.**
- `llms.txt` existe e resolve o host do ambiente (bom), mas está desactualizado (SEO-15) e não há `llms-full.txt`.
- **O que o crawler vê**: exactamente 4154 bytes de casca HTML — sem título correcto, sem texto, sem JSON-LD,
  sem hreflang. `curl -A ChatGPT-User` a `/blog/border-collie-…` revê 0 ocorrências do tema.
- Renderização só-clientes: JSON-LD, OG por página, `hreflang` e `<h1>` existem **apenas** depois de ~200–400 ms de JS.

**20 recomendações** (ordenadas por retorno):

1. **Prerender de rotas estáticas e do blog no build** (`vite build` gera `dist/<rota>/index.html` a partir do mesmo
   conteúdo `.md`): cobre home, pesquisar, simulador, FAQ, legais, pedir-serviço, blog (34) — ~50 URLs com texto real.
2. **Middleware de prerender para rotas dinâmicas** (criador, serviço, landing): nginx envia apenas estes paths
   (ou todos os user-agents de bots) para `/__prerender?path=…`, que devolve HTML com meta + conteúdo e cache de 5–15 min.
3. **Fase intermédia mais barata** se o render for caro: template HTML mínimo por rota (title, description, canonical,
   hreflang, OG, JSON-LD, H1 e primeiro parágrafo) sem React — suficiente para AI crawlers e prévias sociais.
4. **`llms-full.txt`** gerado no build com o corpo integral dos 34 artigos + FAQ + fichas de raça; `/en/llms-full.txt` idem.
5. **`llms.txt` actualizado**: blog, FAQ, landings, categorias reais, contagens, slugs (não `:id`), data de geração.
6. **Bloco "Resposta rápida"** (40–60 palavras) no topo de cada artigo antes do primeiro H2 — é o excerto que os
   answer engines citam. Os artigos actuais começam com narrativa.
7. **FAQ por artigo** (3–5 perguntas) + `FAQPage` JSON-LD; hoje só existe na página `/perguntas-frequentes`.
8. **Datas fiéis**: `datePublished`/`dateModified` sem datas futuras, com "Última actualização" visível.
9. **Autoria com entidade**: `author` com `url` para `/sobre` e `sameAs`; página `/sobre` com metodologia, quem revê
   os perfis e como se financia o site.
10. **`Organization.contactPoint` + email + `logo` raster** (hoje `/icon-512.svg`) e `sameAs` para Instagram, YouTube,
    TikTok **e** `/sobre`, GBP e Wikidata (criar).
11. **`WebSite.inLanguage: ['pt-PT','en']`** e `SearchAction` por idioma (ou dois nós `WebSite`).
12. **Páginas de raça** com atributos estruturados e tabelas — o formato que os LLMs extraem melhor.
13. **Tabelas comparativas** ("raças para apartamento", "custo anual por porte", "frequência de tosquia") em markdown.
14. **`areaServed` estruturado** nas landings (`{"@type":"City","name":…}`) e `Service.areaServed` como objeto em vez
    de string "Lisboa, Lisboa"; `provider` como `Person` quando o anunciante é pessoa.
15. **NAP único** em footer, `Organization`, `/sobre` e Google Business Profile.
16. **`hreflang` no HTML cru** (depende do prerender; a sitemap já o faz correctamente — manter).
17. **HTML shell enxuto**: CSS crítico inline, fontes self-hosted e hero em WebP → LCP < 2,5 s também para bots que
    executam JS.
18. **`X-Robots-Tag: noindex` na API** (não `Disallow`) para não poluir o índice com JSON.
19. **Medição**: log de acessos por `User-Agent` (ChatGPT-User, OAI-SearchBot, ClaudeBot, PerplexityBot, Googlebot,
    Bingbot) e relatório mensal; Google Search Console + Bing Webmaster Tools (não acessíveis nesta auditoria — não
    verificado se estão configurados).
20. **`robots.txt` a manter**: a política (permitir retrieval, bloquear treino) está correcta; só falta documentar
    a decisão em `docs/SEO.md` e reavaliar se/quando abrir treino em troca de citação.

---

## 7. Anexo A — provas

### A.1 Contagens de sitemap (2026-12-25 03:12 UTC)

| Tipo                                                                                           | stage.patacerta.pt  | patacerta.pt                             |
| ---------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------------- |
| URLs totais                                                                                    | **200** (100 pares) | **13**                                   |
| `xhtml:link` alternates                                                                        | 200                 | **0**                                    |
| duplicados                                                                                     | 0                   | 0                                        |
| lastmod                                                                                        | 200                 | 13                                       |
| home                                                                                           | 2                   | 1                                        |
| estáticas (pesquisar, simulador, faq, termos, privacidade, pagamento, feedback, pedir-serviço) | 18                  | 6 (sem pedir-serviço/feedback/pagamento) |
| blog índice                                                                                    | 2                   | 0                                        |
| blog artigo                                                                                    | 34 (17 PT + 17 EN)  | 0                                        |
| criador                                                                                        | 12 (6×2)            | 0                                        |
| serviço                                                                                        | 50 (25×2)           | 6                                        |
| landings serviço×local                                                                         | 82 (41×2)           | 0                                        |

Landings por categoria/município (stage): distrito `passeio` 7, `pet-sitting` 8, `treino` 2 (17); concelho
`passeio` 10, `pet-sitting` 12, `treino` 2 (24). Distritos com landing: 9 (`aveiro, braga, coimbra, evora, faro,
leiria, lisboa, porto, viseu`) de 20.

### A.2 Inventário (API pública)

```
stage  /api/search/stats → {"breederCount":6,"breedCount":104,"districtCount":20,"reviewCount":8,"serviceCount":25}
prod   /api/search/stats → {"breederCount":0,"breedCount":104,"districtCount":20,"reviewCount":0,"serviceCount":6}
```

### A.3 HTML cru — 5 URLs, 4 cópias do mesmo documento (stage)

```
=== /blog/border-collie-caracteristicas-temperamento-cuidados ===
<title>Criadores Verificados e Serviços para Cães em Portugal — PataCerta</title>
<link rel="canonical" href="https://patacerta.pt/" />
<meta property="og:url" content="https://patacerta.pt/" />
<meta property="og:image" content="https://patacerta.pt/og-image.svg" />
<div id="root"></div>

=== /servicos/treino-comportamental-reforco-positivo ===   (byte-idêntico)
=== /criador/canil-de-aveiro ===                            (byte-idêntico)
=== /servicos/treino/lisboa ===                             (byte-idêntico)
```

`curl -A ChatGPT-User … /blog/border-collie-caracteristicas-temperamento-cuidados` → `HTTP/2 200`, 4154 bytes,
`grep -c "Border Collie"` → **0**.

### A.4 Headers relevantes

```
stage /                    200  content-type: text/html   last-modified: Fri, 25 Dec 2026 02:35:41 GMT
                                (sem cache-control)  x-robots-tag: noindex, nofollow  (staging, correcto)
prod  /                    200  content-type: text/html   last-modified: Mon, 14 Dec 2026 23:23:59 GMT
stage /sitemap.xml         200  application/xml   cache-control: public, max-age=3600
stage /assets/index-*.js   200  cache-control: max-age=31536000 / public, immutable   content-encoding: gzip
stage /breeds/border-collie.jpg  150 172 B  image/jpeg  max-age=31536000, immutable
stage /malinois-hero.png   200  image/png  647 800 B
stage /og-image.svg        200  image/svg+xml  2 527 B  (incompatível com FB/LinkedIn/WhatsApp/X)
http://stage.patacerta.pt/ 301 → https://stage.patacerta.pt/
https://www.patacerta.pt/  sem resposta (host inexistente — sem conteúdo duplicado por www)
```

### A.5 Cenário de 404 / redirects

```
STAGE/PROD 200 /rota-inexistente-xyz            → "Página não encontrada" + noindex,nofollow   (soft-404)
STAGE/PROD 200 /blog/slug-inexistente-xyz       → "Artigo não encontrado" + noindex,nofollow
PROD       200 /en                              → página 404 ("Página não encontrada"), noindex
STAGE      200 /servicos/tosquia/lisboa         → noindex,nofollow (landing vazia, correto)
STAGE      200 /servicos/lisboa                 → "Anúncio não encontrado" + noindex
STAGE      200 /diretorio, /servicos            → redirect client-side para /pesquisar (canonical ok)
STAGE      200 /Pesquisar, /blog/, /index.html  → duplicados servidos com 200 (canonical salva)
```

### A.6 JSON-LD emitido (render)

| Página                                                     | Tipos                                                                                                              | Nota                                                                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/` (PT/EN)                                                | Organization, WebSite + **script vazio (PARSE_ERROR)**                                                             | `Organization`: `sameAs` (IG/YouTube/TikTok), `areaServed` Country PT, `knowsLanguage` "pt-PT"; `WebSite` SearchAction → `/pesquisar?q={search_term_string}` |
| `/pesquisar`                                               | Organization, WebSite, BreadcrumbList, ItemList                                                                    | canónico `/pesquisar`                                                                                                                                        |
| `/simulador-raca`                                          | + WebApplication (Offer 0 EUR)                                                                                     | ok                                                                                                                                                           |
| `/criador/:slug`                                           | + LocalBusiness,PetStore + BreadcrumbList                                                                          | `telephone`, `address` (locality+region), `geo`; **sem** `aggregateRating` (bom — sem reviews fabricadas)                                                    |
| `/servicos/:slug`                                          | + Service + BreadcrumbList                                                                                         | `provider` Organization "Ana Martins"; `areaServed` string "Lisboa, Lisboa"; breadcrumb com `categoria=3` (param morto)                                      |
| `/servicos/:cat/:distrito`                                 | BreadcrumbList + ItemList                                                                                          | breadcrumb com `categoryId=3`                                                                                                                                |
| `/blog`                                                    | BreadcrumbList + Blog (17 `blogPost`)                                                                              |                                                                                                                                                              |
| `/blog/:slug`                                              | BlogPosting (author Organization "Equipa PataCerta", datePublished/dateModified, image, keywords) + BreadcrumbList | datas futuras em 17 de 34                                                                                                                                    |
| `/perguntas-frequentes`                                    | FAQPage (12 Q/A) + BreadcrumbList                                                                                  | `FAQPage.inLanguage` pt-PT / en conforme                                                                                                                     |
| `/pedir-servico`, `/feedback`, `/entrar`, `/registar`, 404 | Organization, WebSite + **script vazio**                                                                           |                                                                                                                                                              |

### A.7 Documento renderizado — exemplo de metadados (stage)

```
/                            lang=pt-PT  title(66) canonical=https://stage.patacerta.pt/   h1=1  img=23 noAlt=0
/en                          lang=en     og:locale=en_GB alt=pt_PT  hreflang pt-PT/en/x-default
/blog                        title(16) "Blog — PataCerta"  h1=1  h2=19  img=9 noAlt=9
/blog/border-collie-…        title(67)  desc(109)  h1=1  h2=15  jsonld=BlogPosting
/servicos/treino/lisboa      title(44) == /servicos/treino/lisboa/lisboa (title + h1 idênticos)
/en/request-service          title(28) "Pedir um serviço — PataCerta"  h1 "Diga-nos o que precisa." (PT)
```

### A.8 Performance (Playwright, 1440×900, rede local, sem throttle)

| Página                     | Peso total | Recursos | LCP                                          | JS                 |
| -------------------------- | ---------- | -------- | -------------------------------------------- | ------------------ |
| `/`                        | 1696 KB    | 37       | `/malinois-hero.png`, 764 ms (648 KB)        | 206 KB (13 chunks) |
| `/blog/border-collie-…`    | 368 KB     | 17       | `/breeds/border-collie.jpg`, 584 ms (150 KB) | 200 KB (10)        |
| `/criador/canil-de-aveiro` | 572 KB     | 44       | unsplash (terceiro domínio)                  | 446 KB (29)        |

### A.9 Artigos com data futura (17 de 34, hoje 2026-12-25)

`2026-12-26` dog-walker-how-to-choose, how-to-choose-dog-trainer-portugal, passeador-caes-como-escolher ·
`2026-12-27` cao-sozinho-em-casa-…, dog-home-alone-how-long, well-trained-dogs-7-daily-habits ·
`2026-12-28` quanto-custa-ter-um-cao-portugal, what-to-check-breeder-portugal ·
`2026-12-29` cao-de-raca-ou-srd-…, first-month-puppy-portugal, purebred-or-mixed-breed-dog ·
`2026-12-30` medo-foguetes-…, dogs-scared-of-fireworks-thunder ·
`2026-12-31` cao-com-criancas-…, dogs-and-children-safety-rules ·
`2027-01-02` where-to-leave-dog-holidays-portugal · `2027-01-03` how-much-does-a-dog-cost-portugal

Sitemap: `<lastmod>2027-01-02` (×2), `<lastmod>2027-01-03` (×2).

### A.10 `robots.txt` (stage) — política de bots

`sitemap: __PUBLIC_URL__/sitemap.xml` → `https://stage.patacerta.pt/sitemap.xml` (resolvido no build; prod = `patacerta.pt`).
Allow: `*`, `ChatGPT-User`, `OAI-SearchBot`, `ClaudeBot`, `PerplexityBot`. Disallow `/`: `GPTBot`, `anthropic-ai`,
`Google-Extended`, `CCBot`, `Bytespider`, `Applebot-Extended`, `FacebookBot`, `Meta-ExternalAgent`.
Disallow em `*`/retrieval: `/admin`, `/area-pessoal`, `/painel`, `/publicar`, `/onboarding`, `/verificar-email`,
`/recuperar-palavra-passe`, `/redefinir-password`, `/diretorio`, `/servicos$`, `/mapa`, `/explorar`.

### A.11 Como reproduzir

```bash
# 1. sitemap/robots/llms crus (stage com basic auth, prod sem)
curl -sS -u "$E2E_HTTP_USER:$E2E_HTTP_PASS" https://stage.patacerta.pt/sitemap.xml -o stage_sitemap.xml
curl -sS https://patacerta.pt/sitemap.xml -o prod_sitemap.xml
env -u PYTHONPATH python3 classify.py            # contagens por tipo
# 2. crawl renderizado (Playwright 1.65 + chromium-1259)
CRAWL_AUTH=1 node crawl.mjs https://stage.patacerta.pt out.json '["/","/blog","/en/blog", …]'
node perf.mjs https://stage.patacerta.pt / /blog/border-collie-caracteristicas-temperamento-cuidados
# 3. HTML cru
curl -sS -u "$E2E_HTTP_USER:$E2E_HTTP_PASS" https://stage.patacerta.pt/blog/<slug> | grep -E '<title>|canonical|og:'
```

Scripts em `~/.hermes/cache/scratch/seo-audit/` (não versionados): `crawl.mjs`, `perf.mjs`, `analyze_sitemap.py`,
`classify.py`, `coverage.py`, `final_counts.py`, `summarize.py`, `dump_jsonld.py`; dados em `stage_crawl_pt.json`,
`stage_crawl_en.json`, `stage_crawl_extra.json`, `prod_crawl.json`, `stage_sitemap.xml`, `prod_sitemap.xml`.

### A.12 O que **não** foi possível verificar

- Google Search Console / Bing Webmaster Tools (cobertura, erros de indexação, canónicas escolhidas pelo Google) —
  sem credenciais nesta sessão.
- Core Web Vitals de campo (CrUX) — sem acesso ao CrUX/PSI; os números de §A.8 são de laboratório, sem throttle.
- Interpretação de prévias sociais em clientes reais (WhatsApp/Facebook/LinkedIn) — avaliada por especificação
  (SVG não é suportado por nenhuma das plataformas).
