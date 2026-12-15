-- Código operacional único para cada demanda. A sequência é global e segura para concorrência.
CREATE SEQUENCE IF NOT EXISTS demand_codigo_seq START WITH 1 INCREMENT BY 1;

ALTER TABLE "demands" ADD COLUMN "codigo" TEXT;

-- Backfill determinístico por ordem de criação; nenhuma demanda antiga fica sem código.
WITH numbered AS (
  SELECT "id", row_number() OVER (ORDER BY "createdAt" ASC, "id" ASC) AS n
  FROM "demands"
)
UPDATE "demands" d
SET "codigo" = 'DEM-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(numbered.n::text, 6, '0')
FROM numbered
WHERE d."id" = numbered."id";

SELECT setval('demand_codigo_seq', GREATEST((SELECT COUNT(*) FROM "demands"), 1), (SELECT COUNT(*) FROM "demands") > 0);

ALTER TABLE "demands" ALTER COLUMN "codigo" SET NOT NULL;
ALTER TABLE "demands" ALTER COLUMN "codigo" SET DEFAULT ('DEM-' || to_char(CURRENT_DATE, 'YYYY') || '-' || lpad(nextval('demand_codigo_seq'::regclass)::text, 6, '0'));
CREATE UNIQUE INDEX "demands_codigo_key" ON "demands"("codigo");
