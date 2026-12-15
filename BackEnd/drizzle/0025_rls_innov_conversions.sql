ALTER TABLE "innov_finance_conversions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "innov_finance_conversions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "innov_finance_conversions" AS PERMISSIVE FOR ALL
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
