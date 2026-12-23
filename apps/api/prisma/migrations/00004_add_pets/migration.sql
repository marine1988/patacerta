-- A minha matilha (Fase 1): registo de cães do utilizador.
--
-- Tabela `pets` com FK obrigatória para `users` (Cascade: apagar a conta
-- elimina os cães) e para `breeds` (Restrict: uma raça referenciada não pode
-- desaparecer debaixo dos pés de um registo). O limite de 5 cães por
-- utilizador é imposto no controller (transacção Serializable), não na DB.

-- CreateEnum
CREATE TYPE "PetSex" AS ENUM ('MALE', 'FEMALE', 'UNKNOWN');

-- CreateTable
CREATE TABLE "pets" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "breed_id" INTEGER NOT NULL,
    "birth_date" DATE,
    "sex" "PetSex" NOT NULL DEFAULT 'UNKNOWN',
    "is_neutered" BOOLEAN,
    "photo_url" VARCHAR(512),
    "is_public" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pets_user_id_idx" ON "pets"("user_id");

-- CreateIndex
CREATE INDEX "pets_breed_id_idx" ON "pets"("breed_id");

-- AddForeignKey
ALTER TABLE "pets" ADD CONSTRAINT "pets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pets" ADD CONSTRAINT "pets_breed_id_fkey" FOREIGN KEY ("breed_id") REFERENCES "breeds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
