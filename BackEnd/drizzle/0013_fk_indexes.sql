CREATE INDEX "audit_log_user_idx" ON "audit_log" USING btree ("empresa_id","user_id");--> statement-breakpoint
CREATE INDEX "user_branches_branch_idx" ON "user_branches" USING btree ("empresa_id","branch_id");--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("empresa_id","role_id");--> statement-breakpoint
CREATE INDEX "drivers_usuario_idx" ON "drivers" USING btree ("empresa_id","usuario_id");--> statement-breakpoint
CREATE INDEX "clients_price_list_idx" ON "clients" USING btree ("empresa_id","price_list_id");--> statement-breakpoint
CREATE INDEX "products_supplier_idx" ON "products" USING btree ("empresa_id","supplier_id");