-- Rendimiento de RLS: `current_setting()` se evaluaba por fila. Envuelto en `(select ...)` es un InitPlan: se evalúa una vez por consulta.
-- Mismas políticas, misma semántica (ALTER POLICY, sin nombrar schema ni rol). Generada de las migraciones 0001, 0003, 0005, 0008, 0010 y 0012.
ALTER POLICY "tenant_isolation" ON "companies"
  USING ("id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "branches"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "idempotency_keys"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_read" ON "audit_log"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_append" ON "audit_log"
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "document_counters"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "roles"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "role_permissions"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "users"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "user_branches"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "refresh_tokens"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "login_attempts"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "suppliers"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "vehicles"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "drivers"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "motivos"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "price_lists"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "products"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "clients"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "stock_balances"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "product_lots"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_read" ON "inventory_movements"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_append" ON "inventory_movements"
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "stock_adjustments"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "stock_adjustment_lines"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
--> statement-breakpoint
ALTER POLICY "tenant_isolation" ON "replenishment_requests"
  USING ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid))
  WITH CHECK ("empresa_id" = (select nullif(current_setting('app.empresa_id', true), '')::uuid));
