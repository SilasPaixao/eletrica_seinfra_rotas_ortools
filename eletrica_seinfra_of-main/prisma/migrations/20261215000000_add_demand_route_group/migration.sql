ALTER TABLE "demands" ADD COLUMN "routeGroup" TEXT;
ALTER TABLE "demands" ADD COLUMN "routeGroupManual" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "demands" ADD COLUMN "routeOrder" INTEGER;
CREATE INDEX "demands_routeGroup_status_idx" ON "demands"("routeGroup", "status");
