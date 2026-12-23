-- Preferência de idioma do utilizador (PT/EN) para emails transaccionais e
-- UI. Migração puramente aditiva: a coluna tem DEFAULT 'pt', pelo que todas
-- as contas existentes ficam em português sem backfill.
ALTER TABLE "users"
    ADD COLUMN "locale" VARCHAR(5) NOT NULL DEFAULT 'pt';
