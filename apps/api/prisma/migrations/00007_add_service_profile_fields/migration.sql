-- Perfil enriquecido do serviço (paridade Dogggo): idiomas falados,
-- ambiente/comodidades, serviços oferecidos e máximo de cães em simultâneo.
--
-- Migração puramente aditiva: 4 colunas novas com DEFAULT vazio/NULL, por
-- isso os anúncios existentes ficam com listas vazias e as secções não
-- aparecem no detalhe (sem backfill obrigatório).
-- `languages`/`amenities`/`services_offered` são TEXT[] (mapa Prisma de
-- String[]); os valores são códigos das allowlists de @patacerta/shared.
ALTER TABLE "services"
    ADD COLUMN "languages" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "amenities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "services_offered" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "max_dogs" INTEGER;
