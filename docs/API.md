# PataCerta - Documentacao da API

Base URL: `/api`

## Autenticacao

A API usa JWT com access tokens (15min) e refresh tokens (7d).

### Headers

```
Authorization: Bearer <access_token>
```

### Refresh Token

O refresh token e enviado como cookie `httpOnly`:

```
Set-Cookie: refresh_token=<token>; HttpOnly; Secure; SameSite=Strict
```

### Endpoints de Auth

| Metodo | Endpoint                    | Descricao                  | Rate Limit         |
| ------ | --------------------------- | -------------------------- | ------------------ |
| POST   | `/auth/register`            | Criar conta                | 5/hora             |
| POST   | `/auth/login`               | Login                      | 10/15min           |
| POST   | `/auth/refresh`             | Renovar access token       | 30/5min            |
| POST   | `/auth/logout`              | Terminar sessao            | -                  |
| POST   | `/auth/verify-email`        | Verificar email            | 10/hora            |
| POST   | `/auth/resend-verification` | Reenviar email verificacao | 3/hora (por email) |
| POST   | `/auth/forgot-password`     | Pedir reset password       | 5/hora (por email) |
| POST   | `/auth/reset-password`      | Definir nova password      | 10/hora            |

- `POST /auth/register` aceita `locale` opcional (`"pt"` | `"en"`, default
  `pt`; validado por `userLocaleSchema` no shared) e persiste-o em
  `User.locale` (migração `00008_add_user_locale`, `VARCHAR(5) NOT NULL
DEFAULT 'pt'`). `POST /auth/login` devolve `user.locale`. `PATCH
/api/users/me` aceita `locale` para actualizar a preferência (o switcher do
  site chama-o com sessão iniciada). Os emails transaccionais
  (`sendVerificationEmail`, `sendPasswordResetEmail`,
  `sendSponsoredSlotPaidEmail`) usam `User.locale` com fallback `pt` e links
  EN (`/en/verify-email`, `/en/reset-password`).
- `POST /api/breed-matcher/match?lang=pt|en` (default `pt`): os `highlights` e
  mensagens do fallback são devolvidos no idioma pedido.

#### Exemplo: Login

```bash
POST /api/auth/login
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "MinhaPassword123"
}
```

Response:

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": 1,
    "email": "user@example.com",
    "firstName": "Joao",
    "lastName": "Silva",
    "role": "BREEDER"
  }
}
```

## Endpoints Principais

### Criadores (Breeders)

| Metodo | Endpoint                           | Auth | Descricao                       |
| ------ | ---------------------------------- | ---- | ------------------------------- |
| GET    | `/breeders/:id`                    | Nao  | Ver perfil publico (id ou slug) |
| POST   | `/breeders`                        | Sim  | Criar perfil de criador         |
| GET    | `/breeders/me/profile`             | Sim  | Ver meu perfil                  |
| PATCH  | `/breeders/me`                     | Sim  | Editar meu perfil               |
| DELETE | `/breeders/me`                     | Sim  | Apagar meu perfil               |
| POST   | `/breeders/me/submit-verification` | Sim  | Submeter para verificacao       |
| POST   | `/breeders/me/photos`              | Sim  | Upload fotos                    |
| PATCH  | `/breeders/me/photos/reorder`      | Sim  | Reordenar fotos                 |
| DELETE | `/breeders/me/photos/:photoId`     | Sim  | Apagar foto                     |

#### Exemplo: Criar Perfil

```bash
POST /api/breeders
Authorization: Bearer <token>
Content-Type: application/json

{
  "businessName": "Canil das Estrelas",
  "nif": "123456789",
  "dgavNumber": "DGAV-2024-001",
  "districtId": 11,
  "municipalityId": 1101,
  "breedIds": [1, 5, 12],
  "phone": "+351912345678",
  "website": "https://canilestrelas.pt",
  "description": "Criador de Labrador Retriever desde 2010..."
}
```

### Servicos

| Metodo | Endpoint                                             | Auth | Descricao                         |
| ------ | ---------------------------------------------------- | ---- | --------------------------------- |
| GET    | `/services`                                          | Nao  | Listar servicos (com filtros)     |
| GET    | `/services/map`                                      | Nao  | Servicos para mapa (lat/lng)      |
| GET    | `/services/categories`                               | Nao  | Categorias activas                |
| GET    | `/services/landings/:categoria/:distrito`            | Nao  | Landing SEO categoria × distrito  |
| GET    | `/services/landings/:categoria/:distrito/:municipio` | Nao  | Landing SEO categoria × município |
| GET    | `/services/:id`                                      | Nao  | Detalhe do servico                |
| GET    | `/services/mine`                                     | Sim  | Meus servicos                     |
| POST   | `/services`                                          | Sim  | Criar servico                     |
| PATCH  | `/services/:id`                                      | Sim  | Editar servico                    |
| DELETE | `/services/:id`                                      | Sim  | Apagar servico                    |
| POST   | `/services/:id/publish`                              | Sim  | Publicar servico                  |
| POST   | `/services/:id/pause`                                | Sim  | Pausar servico                    |
| POST   | `/services/:id/photos`                               | Sim  | Upload fotos                      |
| POST   | `/services/:id/contact`                              | Sim  | Iniciar conversa                  |
| POST   | `/services/:id/report`                               | Sim  | Denunciar servico                 |

#### Perfil do servico (idiomas, comodidades, servicos oferecidos)

`Service` tem tres listas de codigos (allowlists partilhadas em
`packages/shared/src/constants.ts`) e um limite opcional de caes:

| Campo             | Tipo       | Valores permitidos                                                                                             |
| ----------------- | ---------- | -------------------------------------------------------------------------------------------------------------- |
| `languages`       | `String[]` | `pt`, `en`, `es`, `fr`                                                                                         |
| `amenities`       | `String[]` | `casa`, `jardim`, `sem_outros_animais`, `transporte`, `supervisao_24h`                                         |
| `servicesOffered` | `String[]` | `passeio_individual`, `passeio_grupo`, `treino_basico`, `treino_comportamento`, `estadia_dia`, `estadia_noite` |
| `maxDogs`         | `Int?`     | `1`..`20` (`null` = nao indicado)                                                                              |

- Valores fora da allowlist, duplicados ou listas maiores que a allowlist ->
  `400 VALIDATION_ERROR` (Zod em `packages/shared/src/schemas/service.ts`).
- `POST /api/services` e `PATCH /api/services/:id` aceitam estes campos; no
  `PATCH`, omitir nao toca e `maxDogs: null` / listas `[]` limpam.
- Devolvidos no detalhe publico, na listagem e em `/services/mine` (arrays
  vazios / `null` por defeito para anuncios anteriores a migracao 00007).
- `GET /api/services` aceita os filtros `language`, `amenity` e `offered`
  (um codigo valido da allowlist respectiva; valor invalido -> `400
VALIDATION_ERROR`), combinaveis com `categoryId`, `districtId`,
  `municipalityId`, `q`, `priceMin`, `priceMax`, `sort` e paginacao. Cada
  filtro usa `has` sobre o array (correspondencia exacta do codigo).

#### Landings SEO servico × localizacao

`GET /api/services/landings/:categoria/:distrito` e `GET /api/services/landings/:categoria/:distrito/:municipio`

- `categoria` e o `nameSlug` de uma `ServiceCategory.isActive`; distrito e
  municipio sao o resultado de `slugify(namePt)` (minusculas, sem acentos —
  `Évora` -> `evora`, `Guimarães` -> `guimaraes`; a mesma funcao de
  `@patacerta/shared` usada pela Web e pela sitemap).
- Categoria inactiva/desconhecida, distrito desconhecido ou municipio que nao
  pertence ao distrito -> `404` (`LANDING_NOT_FOUND`).
- Combinação valida sem servicos ACTIVE -> `200` com `services: []` e
  `total: 0` (a pagina web mostra estado vazio e `noindex`; nunca entra na
  sitemap).
- `services` lista apenas servicos `ACTIVE` de providers activos e nao
  suspensos, ordenados por `avgRating` desc (sem rating no fim) e
  `publishedAt` desc, limitado a 60.
- Response: `{ category, district, municipality, services, total,
otherLocations, otherCategories }`. `otherLocations` sao outras
  localizacoes da mesma categoria com servicos (outros distritos na landing
  de distrito; concelhos irmaos na de municipio) e `otherCategories` sao as
  outras categorias activas com servicos no mesmo local.
- `Cache-Control: public, max-age=300`.

#### Exemplo: Listar com Filtros

```bash
GET /api/services?categoryId=1&districtId=11&language=pt&amenity=jardim&page=1&limit=20&sort=price_asc
```

Response:

```json
{
  "data": [
    {
      "id": 1,
      "title": "Dog Walking Premium",
      "slug": "dog-walking-premium-1",
      "description": "Passeios personalizados...",
      "priceCents": 1500,
      "priceUnit": "HOURLY",
      "category": { "id": 1, "namePt": "Passeios" },
      "district": { "namePt": "Lisboa" },
      "avgRating": "4.50",
      "reviewCount": 12
    }
  ],
  "total": 45,
  "page": 1,
  "totalPages": 3
}
```

### Homepage

| Metodo | Endpoint         | Auth | Descricao                                              |
| ------ | ---------------- | ---- | ------------------------------------------------------ |
| GET    | `/home/featured` | Nao  | Servicos e criadores em destaque para os carrosseis    |
| GET    | `/home/reviews`  | Nao  | Prova social: media global + ate 6 avaliacoes recentes |

#### `GET /api/home/reviews` — prova social da homepage

- Publico. Cache em Redis de 60s (payload identico para todos os visitantes)
  e rate-limit proprio (`home-reviews`: 60 pedidos/min por IP), para nao
  consumir o balde do `searchRateLimit` partilhado com `/home/featured`.
- `summary`: `{ avgRating, count }` — media global (arredondada a 1 casa,
  ponderada pelo numero de avaliacoes) e total das avaliacoes `PUBLISHED`
  de criadores (`Review`) e servicos (`ServiceReview`). Sem avaliacoes
  publicadas: `avgRating: null` e `count: 0`.
- `items`: ate 6 avaliacoes `PUBLISHED` com `rating >= 4` e texto nao vazio
  (`body`), de criadores `VERIFIED` com utilizador activo e de servicos
  `ACTIVE` com provider activo; ordenadas por `createdAt` desc (tabelas
  combinadas). Cada item:
  `{ id, rating, text, authorFirstName, targetType, targetName, targetSlug, createdAt }`
  com `targetType` em `'breeder' | 'service'`, `text` igual ao `body`
  normalizado (espacos colapsados) e cortado a 300 caracteres com `…`, e
  `createdAt` em ISO 8601.
- Sem avaliacoes publicadas -> `{ "summary": { "avgRating": null, "count": 0 }, "items": [] }`.
  A homepage nao renderiza a seccao nesse caso.

```json
{
  "summary": { "avgRating": 4.6, "count": 8 },
  "items": [
    {
      "id": 8,
      "rating": 4,
      "text": "Muito satisfeito com o nosso cachorro. Pais testados, cão saudável e bem socializado.",
      "authorFirstName": "Tiago",
      "targetType": "breeder",
      "targetName": "Criador do Minho",
      "targetSlug": "criador-do-minho",
      "createdAt": "2026-09-02T19:32:52.328Z"
    }
  ]
}
```

### Racas (Breeds)

| Metodo | Endpoint  | Auth | Descricao             |
| ------ | --------- | ---- | --------------------- |
| GET    | `/breeds` | Nao  | Listar todas as racas |

### Pesquisa

| Metodo | Endpoint           | Auth | Descricao           |
| ------ | ------------------ | ---- | ------------------- |
| GET    | `/search/breeders` | Nao  | Pesquisar criadores |
| GET    | `/search/map`      | Nao  | Criadores para mapa |

### Avaliacoes (Reviews)

| Metodo | Endpoint                      | Auth | Descricao                |
| ------ | ----------------------------- | ---- | ------------------------ |
| GET    | `/reviews/breeder/:breederId` | Nao  | Avaliacoes de um criador |
| POST   | `/reviews`                    | Sim  | Criar avaliacao          |
| POST   | `/reviews/:id/flag`           | Sim  | Denunciar avaliacao      |
| POST   | `/reviews/:id/reply`          | Sim  | Responder (como criador) |

### Mensagens

| Metodo | Endpoint                         | Auth | Descricao                 |
| ------ | -------------------------------- | ---- | ------------------------- |
| GET    | `/messages/threads`              | Sim  | Minhas conversas          |
| GET    | `/messages/threads/:id`          | Sim  | Mensagens de uma conversa |
| POST   | `/messages/threads/:id/messages` | Sim  | Enviar mensagem           |
| POST   | `/messages/threads/:id/read`     | Sim  | Marcar como lidas         |

### Pagamentos (Stripe)

| Metodo | Endpoint                                  | Auth | Descricao                            |
| ------ | ----------------------------------------- | ---- | ------------------------------------ |
| POST   | `/payments/sponsored-slot/checkout`       | Sim  | Criar checkout para slot patrocinado |
| GET    | `/payments/sponsored-slot/:slotId/status` | Sim  | Estado do pagamento                  |

### Webhooks

| Metodo | Endpoint           | Auth          | Descricao      |
| ------ | ------------------ | ------------- | -------------- |
| POST   | `/webhooks/stripe` | Header Stripe | Eventos Stripe |

> **Nota:** O webhook Stripe usa `express.raw()` para validar a assinatura.

### Admin

Todos os endpoints admin requerem `role: ADMIN`.

| Metodo | Endpoint                       | Descricao                                                    |
| ------ | ------------------------------ | ------------------------------------------------------------ |
| GET    | `/admin/stats`                 | Dashboard stats                                              |
| GET    | `/admin/pending-counts`        | Contadores pendentes                                         |
| GET    | `/admin/verifications/pending` | Fila de verificacoes                                         |
| GET    | `/admin/users`                 | Listar utilizadores                                          |
| GET    | `/admin/users/:id`             | Detalhe utilizador                                           |
| PATCH  | `/admin/users/:id/suspend`     | Suspender utilizador                                         |
| PATCH  | `/admin/users/:id/unsuspend`   | Reactivar utilizador                                         |
| GET    | `/admin/breeders`              | Listar criadores                                             |
| GET    | `/admin/breeders/:id`          | Detalhe criador                                              |
| PATCH  | `/admin/breeders/:id/suspend`  | Suspender criador                                            |
| GET    | `/admin/services`              | Listar servicos                                              |
| POST   | `/admin/services/:id/suspend`  | Suspender servico                                            |
| GET    | `/admin/reviews/flagged`       | Avaliacoes denunciadas                                       |
| GET    | `/admin/message-reports`       | Denuncias de mensagens                                       |
| GET    | `/admin/service-reports`       | Denuncias de servicos                                        |
| GET    | `/admin/audit-logs`            | Logs de auditoria                                            |
| GET    | `/admin/sponsored-slots`       | Slots patrocinados                                           |
| POST   | `/admin/sponsored-slots`       | Criar slot (legacy)                                          |
| GET    | `/admin/feedback`              | Listar feedback (paginado, filtro categoria)                 |
| GET    | `/admin/feedback/export.md`    | Exportar feedback em Markdown (anexo)                        |
| GET    | `/admin/service-requests`      | Listar pedidos de serviço (paginado, filtro `status`)        |
| PATCH  | `/admin/service-requests/:id`  | Mudar estado de um pedido (`NEW` \| `CONTACTED` \| `CLOSED`) |

### Pedir um serviço (service requests)

Fluxo público "Pedir um serviço" (wizard de 3 passos em `/pedir-servico`),
lead/concierge sem pagamentos nem atribuição automática. O `POST` é público
(anónimo ou autenticado — associa `userId` quando há token válido de conta
activa) e **nunca devolve os dados do pedido**: só `{ id, status }`.

| Metodo | Endpoint                      | Auth  | Descricao                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------ | ----------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/service-requests`           | Não   | Cria pedido. Body Zod (`createServiceRequestSchema`): `categoryId` (categoria activa), `districtId`, `municipalityId` (tem de pertencer ao distrito), `desiredDate?` (`YYYY-MM-DD`, não passada), `frequency?` (`uma vez`/`regular`), `petDetails?` (≤500), `message` (10–2000), `contactName` (2–120), `contactEmail`, `contactPhone?`, `consent: true`. Rate-limit: 10/hora/IP. 201 `{ id, status: "NEW" }`. 400 `SERVICE_REQUEST_INVALID_CATEGORY` / `SERVICE_REQUEST_INVALID_LOCATION`. |
| GET    | `/admin/service-requests`     | ADMIN | Lista paginada (`page`, `limit` ≤50, `status`) ordenada por `createdAt desc`, com categoria/distrito/concelho/user.                                                                                                                                                                                                                                                                                                                                                                         |
| PATCH  | `/admin/service-requests/:id` | ADMIN | Muda `status` (`NEW` → `CONTACTED` → `CLOSED`). 404 `SERVICE_REQUEST_NOT_FOUND`. Auditado (`SERVICE_REQUEST_STATUS_UPDATED`).                                                                                                                                                                                                                                                                                                                                                               |

- Notificação best-effort: se `SERVICE_REQUESTS_NOTIFY_EMAIL` (ou `ADMIN_EMAIL`)
  estiver definido e o email configurado, envia um aviso à equipa com **apenas**
  id, serviço, localização e link para o painel — sem contacto nem mensagem.
  Falha de email não falha o pedido.
- RGPD: com `consent: true`, o pedido e um registo `ServiceRequestConsent`
  (tipo `SERVICE_REQUEST`, versão do texto, timestamp, IP, User-Agent) são
  criados **na mesma transacção**; sem `consent: true` não há pedido nem
  consentimento (400 `VALIDATION_ERROR`; defesa extra no controller:
  `SERVICE_REQUEST_CONSENT_REQUIRED`).
- `GET /api/users/me/export` inclui `serviceRequests`; `DELETE /api/users/me`
  anonimiza os pedidos associados na mesma transacção do soft-delete.

### Feedback

| Metodo | Endpoint         | Descricao                                                                                                                                                                         |
| ------ | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/feedback`      | Submeter feedback (até 5 por utilizador, limite atómico; 409 `FEEDBACK_LIMIT_REACHED` se atingir o limite, 409 `FEEDBACK_WRITE_CONFLICT` em conflito persistente de concorrência) |
| GET    | `/feedback/mine` | Feedbacks do utilizador autenticado (mais recente primeiro): `{ data: [...], limit: 5, remaining: N }`                                                                            |

### Blog público

Blog editorial do PataCerta. O conteúdo vive em Markdown versionado no
repositório (`apps/api/content/blog/<slug>.md`) — não há CMS nem tabela na
base de dados. Rotas públicas, sem autenticação. Guia editorial completo em
`docs/BLOG.md`.

| Metodo | Endpoint      | Descricao                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/blog`       | Lista artigos publicados no idioma de `?lang=pt\|en` (default `pt`; inválido → 400 `INVALID_LANG`) ordenados por `date` desc: `{ data: [{ slug, lang, title, excerpt, date, author, tags, coverImage, readingMinutes }], total, lang }` — nunca inclui `contentMd` nem drafts. Artigos EN vivem em `content/blog/en/`                                                                                                                                                                                                                                               |
| GET    | `/blog/:slug` | Artigo completo no idioma de `?lang` (default `pt`): `{ slug, lang, title, excerpt, date, author, tags, coverImage, readingMinutes, translations: [{ lang, slug }], contentMd }` — `translations` traz o **slug real** do par no outro idioma (`translationOf` ou fallback same-slug); sem par → `[]`. 404 JSON `{ error, code: "BLOG_POST_NOT_FOUND" }` para slug inexistente, draft, fora de `[a-z0-9-]+` ou que só exista no outro idioma; neste último caso, se esse artigo tiver par no idioma pedido, inclui `translation: { lang, slug }` (slug real do par) |

- `readingMinutes` = `ceil(palavras / 200)`, mínimo `1`.
- Cache em processo/Redis (`cacheGetOrSet`, TTL 60s); o diretório de conteúdo
  resolve-se em runtime (`BLOG_CONTENT_DIR` → `apps/api/content/blog` no repo e
  na imagem Docker). A cache é por idioma (`blog:posts:v1:<dir>:<lang>`).
- `slug` é validado contra `[a-z0-9-]+` antes de qualquer acesso ao
  filesystem (`..`, `/`, `%` → 404) — sem path traversal.
- **Pairing de traduções** (`translationOf` em artigos `lang: en`, ver
  `docs/BLOG.md` §9): `GET /api/blog/ola-mundo?lang=en` devolve 404 com
  `translation: { lang: "en", slug: "hello-world" }` quando existe par EN
  com outro slug; o inverso em `lang=pt` devolve `{ lang: "pt", slug: "ola-mundo" }`.
  Sem par → 404 sem `translation`. O campo `translationOf` nunca sai na resposta.
- `GET /sitemap.xml` inclui `/blog`, `/en/blog` e cada artigo publicado
  (`lastmod = max(date PT, date EN)`, `changefreq = monthly`, `priority = 0.7`)
  agrupado por par de traduções: as duas `<url>` (slugs reais) levam
  `<xhtml:link rel="alternate">` `pt-PT`, `en` e `x-default` (→ PT); artigo
  sem par fica self-only (alternate do próprio idioma).

#### Exemplo: `GET /api/blog/bem-vindo-ao-blog-patacerta`

```json
{
  "slug": "bem-vindo-ao-blog-patacerta",
  "lang": "pt",
  "title": "Bem-vindo ao Blog PataCerta",
  "excerpt": "Um espaço editorial para quem quer escolher um cão com cabeça fria…",
  "date": "2026-12-23",
  "author": "Equipa PataCerta",
  "tags": ["blog", "criadores", "portugal"],
  "coverImage": "/breeds/cao-pastor-belga.jpg",
  "readingMinutes": 2,
  "translations": [{ "lang": "en", "slug": "welcome-to-patacerta-blog" }],
  "contentMd": "A PataCerta nasceu para tornar mais simples…"
}
```

#### Exemplo: `GET /api/blog/bem-vindo-ao-blog-patacerta?lang=en` (404 com translation)

```json
{
  "error": "Artigo não encontrado",
  "code": "BLOG_POST_NOT_FOUND",
  "translation": { "lang": "en", "slug": "welcome-to-patacerta-blog" }
}
```

### Pets — "A minha matilha"

Registo de cães do utilizador autenticado (Fase 1: CRUD no dashboard + export
RGPD; **sem superfície pública**). Todas as rotas exigem `requireAuth` +
`requireActiveUser`; o ownership é sempre por `req.user.userId` e um cão de
outro utilizador responde **404** (`PET_NOT_FOUND`), nunca 403.

| Metodo | Endpoint          | Descricao                                                                                                                                                                                                                                                                                                           |
| ------ | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/pets`           | Cães do utilizador (`createdAt asc`) com `breed: { id, namePt, nameSlug, size, coatLength, groomingLevel, energyLevel }`: `{ data: [...], limit: 5 }`                                                                                                                                                               |
| POST   | `/pets`           | Cria cão (`name` 1–60, `breedId` FK ao catálogo, `birthDate` opcional `YYYY-MM-DD` não futura e máx. 30 anos, `sex` `MALE\|FEMALE\|UNKNOWN`, `isNeutered` opcional, `isPublic` default `true`). Limite de 5 atómico: 409 `PET_LIMIT_REACHED`; conflito persistente → 409 `PET_WRITE_CONFLICT`; 201 com o cão criado |
| PATCH  | `/pets/:id`       | Edita o próprio cão (PATCH parcial; aceita `isPublic`; `photoUrl` NÃO é editável aqui). Body vazio → 400 `VALIDATION_ERROR`; 404 `PET_NOT_FOUND`                                                                                                                                                                    |
| DELETE | `/pets/:id`       | Apaga o próprio cão (204); remove a foto do storage em best-effort; 404 `PET_NOT_FOUND`                                                                                                                                                                                                                             |
| POST   | `/pets/:id/photo` | Upload de foto (multipart `file`, JPG/PNG/WebP até 2 MB, `uploadRateLimit`); redimensiona para JPEG 512×512 em `pets/<userId>/<petId>/<uuid>.jpg`, substitui a anterior; 201 com o cão actualizado; 404 `PET_NOT_FOUND`                                                                                             |
| DELETE | `/pets/:id/photo` | Remove a foto (`photoUrl = null` + apaga objecto em best-effort); 200 com o cão actualizado; 404 `PET_PHOTO_NOT_FOUND` se não tiver foto                                                                                                                                                                            |

`GET /api/users/me/export` inclui `pets` (com `breed.namePt`); `DELETE
/api/users/me` apaga os cães na mesma transacção do soft-delete da conta.

| Metodo | Endpoint  | Descricao                                 |
| ------ | --------- | ----------------------------------------- |
| GET    | `/health` | Health check (retorna `{ status: "ok" }`) |

## Middlewares Importantes

### `requireAuth`

Valida JWT no header `Authorization: Bearer <token>`.

```typescript
// 401 se token ausente/invalido/expirado
throw new AppError(401, 'Token invalido ou expirado', 'INVALID_TOKEN')
```

### `requireRole(...roles)`

Verifica se o utilizador tem um dos roles especificados. O role vem **sempre** da BD,
nunca do JWT: tem de ser precedido por `requireActiveUser` (ordem:
`requireAuth` → `requireActiveUser` → `requireRole`). Sem esse guard, re-le o role
por si proprio em vez de confiar no token (fail-closed).

```typescript
requireRole('ADMIN') // Apenas admin
requireRole('BREEDER', 'ADMIN') // Criador ou admin
```

### `requireActiveUser`

Verifica se a conta nao esta suspensa **e** re-le o `role` da BD (query a DB),
sobrescrevendo `req.user.role`.
Usado em mutations para fechar a janela de 15min do JWT e como guard obrigatorio
antes de `requireRole`.

### `requireBreederProfile`

Verifica se o utilizador tem um perfil de criador associado.

### `validate(schema, target?)`

Valida body/query/params com schema Zod.

```typescript
validate(createServiceSchema) // valida req.body
validate(listServicesQuerySchema, 'query') // valida req.query
```

### Rate Limiters

Ver `apps/api/src/middleware/rate-limit.ts` para configuracao completa.

O `apiRateLimit` global (200 pedidos / 15 min por IP) isenta os endpoints de
infra/observabilidade e SEO — `/api/health`, `/api/status`, `/sitemap.xml` e
`/robots.txt` — atraves da opcao `skip` do `rateLimit()` (PATA-BUG-3). Sao
endpoints de sonda: um 429 ali nao se distingue de "servico em baixo" para um
monitor de uptime (falsos alarmes, sobretudo atras de NAT) e a SPA deixaria de
detectar manutencao, que le de `/api/status`. Um pedido isento nao incrementa o
contador (nenhum balde e gasto, sem headers `X-RateLimit-*`). Os restantes
limiters (auth, upload, mutacoes, etc.) nao sao afectados.

### `/sitemap.xml` — servido de cache (SEC-04)

Como o endpoint esta isento do rate limit, o XML passou a ser servido por
`cacheGetOrSet` (`apps/api/src/lib/cache.ts`; Redis quando disponivel, `Map`
in-process em fallback) com **TTL de 5 min**. Sem isso, um crawler em ciclo
forcava dois `findMany` com `take: 10000` (criadores VERIFIED + servicos ACTIVE)
por pedido.

- A chave (`sitemap:xml:v1:<origem canonica>`) inclui o `PUBLIC_URL` resolvido:
  hosts diferentes nunca partilham XML (a sitemap anuncia sempre o host que a
  serve — PATA-BUG-7).
- O TTL **e'** a invalidacao: um criador recem-verificado aparece em <=5 min. O
  Redis sobrevive a restarts, por isso o boot nao invalida nada.
- `Cache-Control: public, max-age=3600` mantem-se inalterado (e' para o
  browser/proxy; o cache interno e' o que poupa a DB).
- Os `<lastmod>` das entradas estaticas sao o instante em que o XML foi gerado
  (ate 5 min "atrasados" dentro da janela de cache).
- Erro do loader **nao** fica em cache (sem cache negativo): o pedido seguinte
  volta a consultar a DB.

### `/sitemap.xml` — bilingue PT/EN (PATA-I18N-1)

Cada pagina logica e emitida duas vezes (PT e EN, ex. `/pesquisar` e
`/en/search`), cada `<url>` com `<xhtml:link rel="alternate">` para `pt-PT`,
`en` e `x-default` (→ PT). Cobre estaticas EN (`/en`, `/en/search`,
`/en/breed-simulator`, `/en/blog`, `/en/faq`, `/en/terms`, `/en/privacy`,
`/en/payment-terms`, `/en/feedback`, `/en/request-service`) e entradas
dinamicas EN equivalentes (`/en/breeder/:slug`, `/en/services/:slug`,
landings `/en/services/:cat/:dist[/:mun]`, `/en/blog/:slug`). O `<urlset>`
declara `xmlns:xhtml="http://www.w3.org/1999/xhtml"`. Mapa de rotas e
detalhe em `docs/I18N.md`.

## Codigos de Erro

| Codigo                | Significado                    |
| --------------------- | ------------------------------ |
| `UNAUTHORIZED`        | Token ausente                  |
| `INVALID_TOKEN`       | Token invalido/expirado        |
| `FORBIDDEN`           | Sem permissoes                 |
| `ACCOUNT_SUSPENDED`   | Conta suspensa                 |
| `VALIDATION_ERROR`    | Dados invalidos                |
| `NOT_FOUND`           | Recurso nao encontrado         |
| `BLOG_POST_NOT_FOUND` | Artigo do blog inexistente     |
| `RATE_LIMITED`        | Demasiados pedidos             |
| `DUPLICATE_ENTRY`     | Conflito (ex: email ja existe) |

Formato de erro:

```json
{
  "error": "Mensagem em portugues",
  "code": "ERROR_CODE",
  "details": { ... }  // opcional, para erros de validacao
}
```
