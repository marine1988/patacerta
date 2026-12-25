# `apps/web/public/` — assets estáticos servidos sob `/`

## Inventário

- `paw.svg` — favicon (32×32, mantém-se nítido a 16px).
- `icon-192.svg` / `icon-512.svg` — ícones PWA (maskable, fundo cream + pata caramel).
- `og-image.svg` — fonte do Open Graph card (1200×630).
- `og-image.png` — Open Graph card raster 1200×630 (**usado** em `index.html`
  e nos defaults de `usePageMeta`; gerado com
  `rsvg-convert -w 1200 -h 630 og-image.svg -o og-image.png`). Redes sociais
  (WhatsApp, Facebook, LinkedIn, X) não renderizam SVG — o PNG é o formato
  efectivamente suportado. Regenerar se o SVG mudar.
- `icon-512.png` — ícone raster 512×512 (gerado com
  `rsvg-convert -w 512 -h 512 icon-512.svg -o icon-512.png`); usado como
  `Organization.logo` no JSON-LD (`lib/jsonld.ts`).
- `manifest.webmanifest` — PWA manifest (apenas SVG por enquanto).
- `robots.txt` — directivas para crawlers (genéricos + LLMs). O host da linha
  `Sitemap:` é um placeholder resolvido no build/dev a partir de `VITE_PUBLIC_URL`
  (plugin `patacerta:public-url` em `apps/web/vite.config.ts`) — **nunca** escrever
  lá um domínio literal, senão o stage anuncia a sitemap de produção (PATA-BUG-9).
- `llms.txt` — índice em Markdown para LLMs (Anthropic / llmstxt.org). Igual ao
  `robots.txt`: o host vive no placeholder `__PUBLIC_URL__` (prosa, links
  Markdown e código inline) e a data de geração em `__BUILD_DATE__`, resolvidos
  pelo mesmo plugin, pelo que o `llms.txt` servido em stage fala de **stage**.
  Aqui o placeholder _aparece na prosa_ do ficheiro fonte — decisão consciente
  (PATA-BUG-10): as alternativas eram (a) templatar só a linha do domínio
  canónico e deixar os links absolutos a apontar a produção, ou (b) trocar tudo
  por paths relativos, que num documento citado por LLMs perdem a
  canonicalidade. O build **falha** se o `dist/llms.txt` ficar com um
  placeholder, sem a linha `Domínio canónico:` ou a anunciar outro domínio. Não
  escrever aqui hosts literais.
- `llms-full.txt` / `en/llms-full.txt` — **gerados no build** pelo plugin
  `patacerta:llms-full` (`apps/web/vite.config.ts`, lógica em
  `src/lib/llmsFull.ts`): conteúdo integral dos artigos publicados
  (`apps/api/content/blog/**`), FAQs (`src/lib/faq.ts`) e categorias activas
  (`src/lib/serviceCategories.ts`). Não são ficheiros versionados aqui; o
  `Dockerfile` do web copia `apps/api/content/blog/` para o build context e o
  build falha se faltar algum artigo ou sobrar placeholder. Em dev/preview são
  servidos por middleware com o mesmo conteúdo.

## TODO: PNGs restantes

Alguns crawlers (Twitter/X, WhatsApp, certas redes empresariais) não
renderizam SVG nas previews de partilha. `og-image.png` e `icon-512.png` já
existem; faltam:

- `apple-touch-icon.png` (180×180, fundo opaco — iOS aplica sempre máscara)
- `icon-192.png` (PWA Android)
- `icon-32.png` (favicon legacy)

Depois, no `index.html` e no `manifest.webmanifest`:

1. Adicionar de volta as referências `<link rel="alternate icon" type="image/png" ...>`
   e `<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">`.
2. Adicionar entradas PNG em `manifest.webmanifest` no array `icons`.

Ferramentas sugeridas: `rsvg-convert` (já usado), `sharp` (Node), `imagemagick`
(CLI), ou render via headless Chromium (Playwright/Puppeteer). Manter os SVGs
como fonte de verdade.
