-- RGPD: prova de consentimento do formulário «Pedir um serviço».
-- Migração puramente aditiva: tabela nova 1:1 com `service_requests`
-- (`service_request_id` UNIQUE). ON DELETE CASCADE: o registo de consentimento
-- não sobrevive ao pedido a que diz respeito. Guarda tipo + versão do texto
-- aceite, timestamp e proveniência (IP/UA) para auditoria.

-- CreateTable
CREATE TABLE "service_request_consents" (
    "id" SERIAL NOT NULL,
    "service_request_id" INTEGER NOT NULL,
    "consent_type" VARCHAR(50) NOT NULL,
    "consent_version" VARCHAR(20) NOT NULL,
    "granted" BOOLEAN NOT NULL DEFAULT true,
    "ip_address" VARCHAR(45),
    "user_agent" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_request_consents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_request_consents_service_request_id_key" ON "service_request_consents"("service_request_id");

-- CreateIndex
CREATE INDEX "service_request_consents_consent_type_created_at_idx" ON "service_request_consents"("consent_type", "created_at");

-- AddForeignKey
ALTER TABLE "service_request_consents" ADD CONSTRAINT "service_request_consents_service_request_id_fkey" FOREIGN KEY ("service_request_id") REFERENCES "service_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
