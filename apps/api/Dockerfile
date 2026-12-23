FROM node:20-alpine AS base
# Cache bust: 2026-06-30-v2 - force rebuild with fixed migrations
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate

WORKDIR /app
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/

RUN pnpm install --frozen-lockfile

COPY packages/shared/ packages/shared/
COPY apps/api/ apps/api/

# Force rebuild: change this value to invalidate build cache
ARG BUILD_DATE=2026-06-30T14:35
RUN echo "Build date: $BUILD_DATE" && pnpm --filter @patacerta/shared build
RUN pnpm --filter @patacerta/api db:generate
RUN pnpm --filter @patacerta/api build
# Smoke: garantir que o sharp instalado traz libvips patchado (>= 8.18.1)
# contra CVE-2026-33327/328/35590/35591. Falha o build se a versao for antiga.
RUN node -e "const s=require('/app/apps/api/node_modules/sharp'); console.log('sharp',s.versions.sharp,'libvips',s.versions.vips); if(!s.versions.vips||s.versions.vips<'8.18.1'){console.error('libvips too old:',s.versions.vips);process.exit(1);}"
FROM node:20-alpine AS runner
# Ferramentas runtime:
#   openssl              — usado pelo Prisma client (requirido em alpine)
#   postgresql16-client  — pg_dump/pg_restore para backups (versao tem que
#                          casar com o servidor: postgres:16-alpine).
#                          Em alpine 3.19+ o pacote chama-se postgresql16-client.
#   age                  — encriptacao moderna (chave Ed25519) para backups.
#   wget                 — usado pelos scripts de backup para Healthchecks pings
#                          (ja vem na maior parte dos node:20-alpine, garantimos).
#   ca-certificates      — necessario para wget HTTPS (Healthchecks.io)
#   tar                  — empacotar uploads MinIO antes de encriptar
# Nota: o cliente MinIO `mc` e' descarregado como binario standalone
# (nao esta nos repos do alpine). E' fixado a uma release especifica para
# reprodutibilidade do build.
RUN apk add --no-cache \
      openssl \
      postgresql16-client \
      age \
      wget \
      ca-certificates \
      tar \
  && wget -qO /usr/local/bin/mc https://github.com/minio/mc/releases/download/RELEASE.2025-08-13T08-35-41Z/mc.linux-amd64.RELEASE.2025-08-13T08-35-41Z \
  && echo "01f866e9c5f9b87c2b09116fa5d7c06695b106242d829a8bb32990c00312e891  /usr/local/bin/mc" | sha256sum -c - \
  && chmod +x /usr/local/bin/mc \
  && /usr/local/bin/mc --version

WORKDIR /app
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/packages/shared/dist ./packages/shared/dist
COPY --from=base /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=base /app/packages/shared/node_modules ./packages/shared/node_modules
COPY --from=base /app/apps/api/dist ./apps/api/dist
COPY --from=base /app/apps/api/package.json ./apps/api/package.json
COPY --from=base /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=base /app/apps/api/prisma ./apps/api/prisma
# Conteúdo do blog (Markdown versionado no repo) lido em runtime pelo
# módulo `blog` — `/app/apps/api/content/blog`.
COPY --from=base /app/apps/api/content ./apps/api/content
# `src/` e' necessario em runtime apenas para o endpoint admin
# /admin/internal/run-demo-seed (e equivalente local) que executa
# `tsx prisma/seed-demo.ts`. O seed importa `src/lib/*.ts` (slugs,
# prisma client wrapper, etc.). Em producao real este endpoint esta
# bloqueado por NODE_ENV !== 'production', mas a presenca dos source
# files nao tem impacto runtime para a API normal (~1MB extra).
COPY --from=base /app/apps/api/src ./apps/api/src
COPY --from=base /app/apps/api/tsconfig.json ./apps/api/tsconfig.json
COPY apps/api/entrypoint.sh /app/entrypoint.sh
COPY apps/api/cron-entrypoint.sh /app/cron-entrypoint.sh
COPY apps/api/scripts/ /app/scripts/
RUN chmod +x /app/entrypoint.sh /app/cron-entrypoint.sh /app/scripts/*.sh

# ──────────────────────────────────────────────────────────────────────
# Utilizador non-root para o serviço `api`.
#
# O mesmo stage (`runner`) continua a ser a base do serviço `cron`, que
# PRECISA de root (busybox crond escreve em /var/spool/cron/crontabs/root
# e arranca jobs com privilégios). Por isso o `USER app` NÃO fica aqui:
# fica apenas no target `api` abaixo. O runner em si corre como root.
#
# O user `app` é criado aqui (para que o target api o herde) e o /app é
# chowned para que a API (migrate deploy, tsx, caches do npx) possa
# escrever em runtime. HOME=/home/app é necessário porque o npx usa
# $HOME/.npm e sem home gravável falha de forma obscura.
# ──────────────────────────────────────────────────────────────────────
RUN addgroup -S app && adduser -S -G app -h /home/app app \
  && mkdir -p /home/app && chown app:app /home/app
RUN chown -R app:app /app
ENV HOME=/home/app

EXPOSE 3001
ENV NODE_ENV=production

# ──────────────────────────────────────────────────────────────────────
# Target `api`: imagem usada pelo serviço `api` no compose. Corre como
# non-root (app). O serviço `cron` usa o target `runner` (root).
# ──────────────────────────────────────────────────────────────────────
FROM runner AS api
USER app
ENTRYPOINT ["/app/entrypoint.sh"]
