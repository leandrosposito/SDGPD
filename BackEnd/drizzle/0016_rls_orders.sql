-- RLS de pedidos de BE-5 (ADR-BE-002 §Decisión 2, ADR-BE-007). Escrita a mano, sin nombre de schema ni de rol (ver 0001); con (select ...) como 0014.
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "orders" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "orders" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "order_lines" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_lines" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "order_lines" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "order_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "order_history" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "order_history" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
