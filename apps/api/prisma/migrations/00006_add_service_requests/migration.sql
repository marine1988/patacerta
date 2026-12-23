-- "Pedir um serviço" (lead/concierge): pedidos públicos recolhidos pelo
-- wizard de /pedir-servico, geridos no painel admin.
--
-- Migração aditiva: cria o enum `ServiceRequestStatus` e a tabela
-- `service_requests`. `user_id` é nullable (pedido anónimo permitido) com
-- ON DELETE SET NULL (a conta pode ser eliminada sem apagar o pedido).
-- As FKs para catálogos (categoria/distrito/município) são RESTRICT (o
-- Prisma default): uma categoria/distrito referenciado não desaparece
-- debaixo de um pedido.

-- CreateEnum
CREATE TYPE "ServiceRequestStatus" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');

-- CreateTable
CREATE TABLE "service_requests" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER,
    "category_id" INTEGER NOT NULL,
    "district_id" INTEGER NOT NULL,
    "municipality_id" INTEGER NOT NULL,
    "desired_date" TIMESTAMP(3),
    "frequency" VARCHAR(30),
    "pet_details" VARCHAR(500),
    "message" TEXT NOT NULL,
    "contact_name" VARCHAR(120) NOT NULL,
    "contact_email" VARCHAR(255) NOT NULL,
    "contact_phone" VARCHAR(30),
    "status" "ServiceRequestStatus" NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_requests_status_created_at_idx" ON "service_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "service_requests_category_id_district_id_idx" ON "service_requests"("category_id", "district_id");

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "service_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_municipality_id_fkey" FOREIGN KEY ("municipality_id") REFERENCES "municipalities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
