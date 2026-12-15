-- Nome informado para identificar quem solicitou a demanda.
-- Campo opcional para preservar os registros já existentes.
ALTER TABLE "demands" ADD COLUMN "clientName" TEXT;
