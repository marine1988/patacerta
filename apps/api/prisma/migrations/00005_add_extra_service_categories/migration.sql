-- Categorias de serviço extra pedidas pelo Rogério: activar `tosquia` e
-- adicionar `pet-hotel` e `visitas-diarias`.
--
-- Data migration idempotente (sem alteração de schema): correr 2x não duplica
-- nem falha. O upsert por `name_slug` cobre os dois casos de uma só vez:
--   - `tosquia` já existe na tabela (criada inactiva pelo seed) e passa a
--     activa com o mesmo `name_pt`;
--   - `pet-hotel` e `visitas-diarias` não existem e são inseridas activas.
-- As restantes categorias inactivas (`veterinario`, `transporte`,
-- `fotografia`, `outro`) NÃO são tocadas — continuam fora da UI pública.
INSERT INTO "service_categories" ("name_slug", "name_pt", "is_active") VALUES
    ('tosquia', 'Tosquia / Grooming', true),
    ('pet-hotel', 'Pet Hotel / Hospedagem', true),
    ('visitas-diarias', 'Visitas Diárias', true)
ON CONFLICT ("name_slug") DO UPDATE
SET "name_pt" = EXCLUDED."name_pt",
    "is_active" = true;
