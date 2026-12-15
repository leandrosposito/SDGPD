-- RLS de viajes, paradas, posiciones, POD y archivos de BE-7 (ADR-BE-002 §Decisión 2). Escrita a mano, sin nombre de schema ni de rol (ver 0001); con (select ...) como 0014.
ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "files" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "files" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "trips" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "trips" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "trips" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "trip_stops" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "trip_stops" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "trip_stops" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "trip_stop_deliveries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "trip_stop_deliveries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "trip_stop_deliveries" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "trip_overrides" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "trip_overrides" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "trip_overrides" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "trip_positions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "trip_positions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "trip_positions" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "pods" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "pods" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "pods" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
