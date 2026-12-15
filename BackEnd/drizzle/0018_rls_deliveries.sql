-- RLS de entregas, remitos y reservas de BE-6 (ADR-BE-002 §Decisión 2, ADR-BE-008). Escrita a mano, sin nombre de schema ni de rol (ver 0001); con (select ...) como 0014.
ALTER TABLE "deliveries" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "deliveries" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "deliveries" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "delivery_lines" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "delivery_lines" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "delivery_lines" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "delivery_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "delivery_history" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "delivery_history" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "delivery_notes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "delivery_notes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "delivery_notes" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "delivery_note_lines" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "delivery_note_lines" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "delivery_note_lines" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "return_receipts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "return_receipts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "return_receipts" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "return_receipt_lines" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "return_receipt_lines" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "return_receipt_lines" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));

--> statement-breakpoint
ALTER TABLE "stock_reservations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "stock_reservations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "stock_reservations" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
