# Blog PataCerta — guia editorial e de publicação

Blog público do PataCerta: `/blog` (índice) e `/blog/:slug` (artigo) em PT;
`/en/blog` e `/en/blog/:slug` em EN. O conteúdo é **Markdown versionado no
repositório** — sem CMS, sem base de dados. Publicar é fazer commit em `dev`;
o Dokploy publica em stage em ~3–5 min.

> Conteúdo original, em **português de Portugal**. Nunca copiar artigos de
> outros sites (ex.: Dogggo) nem traduzir sem reescrever por completo.

## 1. Onde ficam os ficheiros

```
apps/api/content/blog/<slug>.md          # PT (default, lang implícito pt)
apps/api/content/blog/en/<slug>.md       # EN (lang: en no frontmatter)
```

- Um ficheiro por artigo; o nome do ficheiro é o `slug` por omissão
  (`bem-vindo-ao-blog-patacerta.md` → `/blog/bem-vindo-ao-blog-patacerta`).
- A subpasta `en/` contém os artigos ingleses. O `slug` pode ser o mesmo nos
  dois idiomas — nesse caso são um **par de traduções** e o detalhe declara
  `translations: [{ lang, slug }]`; o sitemap/hreflang só emite o alternate
  EN quando existe o par same-slug. Artigo só PT (ou só EN) fica com
  hreflang self-only.
- O diretório é lido em runtime pela API (dev: `apps/api/content/blog`; Docker:
  `/app/apps/api/content/blog`, copiado no `apps/api/Dockerfile`). Override
  opcional: `BLOG_CONTENT_DIR`.
- O conteúdo tem cache de 60s (`cacheGetOrSet`); um artigo novo aparece até
  1 minuto depois do deploy da API.

## 2. Frontmatter

No topo do ficheiro, entre linhas `---`. Parser simples `chave: valor` (sem
YAML pesado): uma chave por linha, valores entre aspas se tiverem `:` ou `#`.

| Campo        | Obrigatório | Regras                                                                                                                      |
| ------------ | ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| `title`      | sim         | Texto do `<h1>` e do `<title>` (o sufixo ` — PataCerta` é automático).                                                      |
| `slug`       | não         | `[a-z0-9-]+` (kebab-case). Se faltar, deriva do nome do ficheiro.                                                           |
| `excerpt`    | recomendado | 1–2 frases, **≤160 chars** (limite técnico 200). Usada na meta description e nos cards. Se faltar, deriva do 1.º parágrafo. |
| `date`       | sim         | `YYYY-MM-DD` (data real). Ordena o índice (mais recente primeiro) e é o `lastmod` no sitemap.                               |
| `author`     | não         | Default `Equipa PataCerta`. Nomes próprios saem como `Person` no JSON-LD; `Equipa…` como `Organization`.                    |
| `tags`       | não         | `[tag1, tag2]` (ou `tag1, tag2`). Usadas nos "Artigos relacionados" (até 3 por tag comum).                                  |
| `coverImage` | não         | Path público (ex.: `/breeds/cao-pastor-belga.jpg`) ou URL `https://`. Sem imagem → fallback editorial `ImageFallback`.      |
| `draft`      | não         | `draft: true` → excluído da API, das páginas e do sitemap.                                                                  |
| `lang`       | não         | `pt` (default) ou `en`. Obrigatório ser `en` dentro de `en/`; valor desconhecido torna o post inválido (ignorado).          |

Exemplo mínimo:

```markdown
---
title: 'Bem-vindo ao Blog PataCerta'
slug: bem-vindo-ao-blog-patacerta
excerpt: 'Guias para escolher, criar e viver bem com um cão em Portugal.'
date: 2026-12-23
author: 'Equipa PataCerta'
tags: [blog, criadores, portugal]
coverImage: /breeds/cao-pastor-belga.jpg
---

Corpo do artigo…
```

Um post sem `title`, sem `date` válida, com slug fora de `[a-z0-9-]+` ou sem
corpo é **ignorado** (a API regista um aviso no log e a listagem continua a
funcionar). Testar localmente antes de commitar:

```bash
env -u NODE_ENV -u FRONTEND_URL -u PUBLIC_URL pnpm --filter @patacerta/api test
pnpm --filter @patacerta/api exec tsx -e "import {loadPublishedPostsFromDir,resolveBlogContentDir} from './src/modules/blog/blog.content.ts'; console.log(loadPublishedPostsFromDir(resolveBlogContentDir()).map(p=>[p.slug,p.date,p.readingMinutes]))"
```

## 3. Markdown suportado

O renderer é próprio (`apps/web/src/lib/markdown.tsx`) e **nunca executa HTML
cru** — `<script>`, `<iframe>`, `<img onerror=…>` e afins aparecem como texto
literal. Escrever HTML no artigo não tem efeito.

| Sintaxe                                  | Resultado                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| `## Título` / `### Subtítulo`            | `<h2>` / `<h3>` (o `#` também vira `<h2>`: o `<h1>` é o título do artigo) |
| parágrafos separados por linha vazia     | `<p>`                                                                     |
| `**negrito**`, `*itálico*` (ou `__`/`_`) | `<strong>` / `<em>`                                                       |
| `` `código` ``                           | `<code>` inline                                                           |
| blocos cercados ` ``` `                  | `<pre><code>` (mostra o texto tal como está)                              |
| `- item` / `1. item`                     | listas `<ul>` / `<ol>`                                                    |
| `> citação`                              | `<blockquote>`                                                            |
| `---`                                    | linha horizontal                                                          |
| `[texto](https://…)`                     | link externo (`target="_blank"` + `rel="noopener noreferrer"`)            |
| `[texto](/pesquisar)`                    | link interno SPA (router, sem reload)                                     |

- Links com `javascript:`, `data:`, `vbscript:` ou `file:` são rejeitados
  (só fica o texto).
- Links relativos sem `/` inicial (ex.: `blog/outro`) não são suportados —
  usar sempre `/blog/outro`.
- Sem HTML, sem tabelas, sem imagens inline no corpo (a imagem de capa é o
  `coverImage` do frontmatter). Imagens adicionais, se necessárias, ficam como
  link.

## 4. Imagens de capa disponíveis

O site já serve **103 fotos de raças** em `apps/web/public/breeds/<slug>.jpg`,
utilizáveis como `coverImage: /breeds/<slug>.jpg` (caminho local, servido pelo
nginx). Exemplos: `cao-pastor-belga`, `pastor-alemao`, `labrador-retriever`,
`cao-da-serra-da-estrela`, `alaskan-malamute`, `beagle`, `bichon-maltes`.
Listar todas:

```bash
ls apps/web/public/breeds | sed 's/\.jpg$//'
```

- **Nunca** usar hotlinks externos (Unsplash, images.dog.ceo, …) — sem licença
  garantida e apodrecem (404).
- A imagem é validada no browser: se falhar o carregamento entra o
  `ImageFallback` editorial (não há imagem quebrada).

## 5. Regras editoriais e SEO

- **Idioma:** pt-PT (pós-Acordo Ortográfico), registo editorial. Pode usar
  "tu" em conteúdo de comunidade ou "você/formal" em guias — manter consistente
  dentro do mesmo artigo.
- **Slug:** kebab-case, curto, descritivo, sem anos nem stop-words
  (`escolher-criador-verificado` em vez de `artigo-sobre-como-escolher`).
  Nunca mudar o slug de um artigo já publicado (parte links e SEO).
- **Excerpt:** ≤160 caracteres, com a promessa concreta do artigo (é a meta
  description e o texto do card).
- **Título:** 45–65 caracteres, específico. Evitar clickbait e maiúsculas.
- **Estrutura:** pelo menos 2 `##`; parágrafos curtos (2–4 linhas); listas
  quando ajudam. Mínimo ~300 palavras (artigos <200 palavras dão 1 min de
  leitura).
- **Links internos:** apontar para páginas reais do site — `/pesquisar`,
  `/pesquisar?tipo=servicos`, `/simulador-raca`, `/perguntas-frequentes`,
  `/criador/<slug>`, `/blog/<slug>`. Cada artigo deve ter 1–2 links internos
  relevantes (ex.: guia de raça → `/simulador-raca`).
- **Links externos:** só fontes primárias e fiáveis (DGAV, CPC, FCI,
  organismos oficiais); abrem automaticamente em novo separador.
- **Sem promessas médicas:** saúde → "consulte o veterinário"; nunca dosagens
  ou diagnósticos.
- **Títulos e descrição não podem incluir "PataCerta" a mais:** o sufixo
  ` — PataCerta` é acrescentado automaticamente quando o título não o menciona.
- **Datas:** usar a data real de publicação em `date` (afecta ordenação,
  `datePublished` no JSON-LD e `lastmod` do sitemap).

## 6. SEO automático (o que cada artigo ganha)

- `usePageMeta` (`apps/web/src/pages/blog/BlogPostPage.tsx`): `<title>` do
  `title`, `meta description` do `excerpt`, `canonical` `/blog/<slug>`,
  `og:type=article`, `og:image` do `coverImage` (ou imagem por omissão).
- JSON-LD `BlogPosting`: `headline`, `description`, `datePublished`/
  `dateModified` (= `date`), `author`, `publisher` (`Organization` PataCerta),
  `mainEntityOfPage`, `image` (se houver), `keywords` (tags).
- JSON-LD `BreadcrumbList` (Início › Blog › título).
- Índice `/blog`: JSON-LD `Blog` com os artigos + `BreadcrumbList`.
- `/sitemap.xml`: `/blog` e cada artigo publicado
  (`lastmod=date`, `changefreq=monthly`, `priority=0.7`).
- Índice: grelha responsiva (3/2/1 colunas) com capa (ou fallback), data
  longa pt-PT, título, excerpt, autor e "X min de leitura".
- Artigo: coluna única centrada, link "← Blog", capa, CTA para
  `/pesquisar` e `/simulador-raca`, "Artigos relacionados" por tag comum.

## 7. Como publicar

1. Criar o ficheiro em `apps/api/content/blog/<slug>.md` (em `dev`).
2. Validar localmente:
   ```bash
   env -u NODE_ENV -u FRONTEND_URL -u PUBLIC_URL pnpm --filter @patacerta/api test
   pnpm --filter @patacerta/web test
   pnpm typecheck && pnpm format:check
   ```
3. Commit explícito (ficheiro a ficheiro — nunca `git add -A`) em `dev`:
   ```bash
   git add apps/api/content/blog/<slug>.md
   git commit -m "content(blog): <título curto>"
   git push origin dev
   ```
4. O Dokploy faz deploy de `dev` → **stage** (`https://stage.patacerta.pt/blog`)
   em ~3–5 min. Confirmar:
   ```bash
   curl -sS -u "$E2E_HTTP_USER:$E2E_HTTP_PASS" https://stage.patacerta.pt/api/blog | head -c 400
   ```
5. Publicação em produção é uma promoção `dev` → `main` por PR (fora do âmbito
   deste guia).

Para escrever um artigo **sem o publicar**, usar `draft: true` no frontmatter
— fica no repositório mas invisível na API, nas páginas e no sitemap.

## 8. Exemplo completo

```markdown
---
title: 'Pastor-alemão: o que saber antes de escolher'
slug: pastor-alemao-o-que-saber
excerpt: 'Temperamento, exercício e saúde do pastor-alemão: o guia honesto para saber se esta raça encaixa no teu dia-a-dia.'
date: 2027-01-15
author: 'Equipa PataCerta'
tags: [raças, pastor-alemão, treino]
coverImage: /breeds/pastor-alemao.jpg
---

O pastor-alemão é uma das raças mais reconhecíveis em Portugal — e também uma
das que mais exige do tutor. Antes de avançar, vale a pena perceber o que
esperar.

## Temperamento

- Inteligente e muito treinável.
- Protector por natureza — precisa de socialização desde cachorro.
- Energia alta: **duas caminhadas longas por dia** é o mínimo razoável.

> Um cão com trabalho é um cão equilibrado. Sem estímulo, a inteligência
> vira frustração.

## Saúde e cuidados

Tal como em qualquer raça, a compra a um criador sério passa por pedir o
historial de saúde dos progenitores e visitar o canil. Ver [criadores
verificados](/pesquisar) perto de ti.

Se ainda não sabes se esta raça é para ti, começa pelo [simulador de
raça](/simulador-raca).
```

## 9. Artigos em inglês (EN)

- Ficheiro em `apps/api/content/blog/en/<slug>.md` com `lang: en` no
  frontmatter (obrigatório; um `lang` inválido torna o post inválido e é
  ignorado com aviso no log).
- `/en/blog` lista **só** artigos `en`; `/blog` lista **só** `pt` (o mesmo
  ficheiro nunca aparece nos dois idiomas). Detalhe: `/en/blog/:slug` só
  serve `en` — pedir um slug PT em EN dá 404 (e vice-versa).
- API: `GET /api/blog?lang=en`, `GET /api/blog/:slug?lang=en`. Default `pt`;
  `lang` inválido → `400 { code: "INVALID_LANG" }`. Resposta do índice inclui
  `lang`; o detalhe inclui `lang` e `translations: [{ lang, slug }]`.
- **Par de traduções**: usar o mesmo `slug` em `blog/<slug>.md` e
  `blog/en/<slug>.md`. Nesse caso `/en/blog/:slug` declara
  `translations: [{ lang: 'pt', slug }]` (e o PT o inverso), e o sitemap/hreflang
  emite o alternate EN. Artigo sem par fica com hreflang self-only e **não**
  inventa `/en/blog/<slug>` no sitemap.
- `readingMinutes` usa a mesma fórmula (200 palavras/min) nos dois idiomas.
- Conteúdo editorial EN é escrito por revisor humano/nativo (en-GB), não é
  tradução automática. Empty state EN («No articles published yet») já existe
  até chegarem os primeiros artigos.
