CREATE TABLE "order_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text NOT NULL,
	"description" text NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "order_history_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "order_history_status_ck" CHECK ("status" in ('pending', 'preparing', 'dispatched', 'delivered', 'invoiced', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "order_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_cents" bigint NOT NULL,
	"unit_discount_cents" bigint DEFAULT 0 NOT NULL,
	"tax_rate_bp" integer NOT NULL,
	"gross_cents" bigint NOT NULL,
	"discount_cents" bigint NOT NULL,
	"net_cents" bigint NOT NULL,
	"tax_cents" bigint NOT NULL,
	"total_cents" bigint NOT NULL,
	"delivered_quantity" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "order_lines_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "order_lines_no_uk" UNIQUE("empresa_id","order_id","line_no"),
	CONSTRAINT "order_lines_product_uk" UNIQUE("empresa_id","order_id","product_id"),
	CONSTRAINT "order_lines_quantity_ck" CHECK ("order_lines"."quantity" > 0 and "order_lines"."delivered_quantity" >= 0 and "order_lines"."delivered_quantity" <= "order_lines"."quantity"),
	CONSTRAINT "order_lines_money_ck" CHECK ("order_lines"."unit_price_cents" >= 0 and "order_lines"."unit_discount_cents" >= 0 and "order_lines"."unit_discount_cents" <= "order_lines"."unit_price_cents")
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"order_number" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"price_list_id" uuid NOT NULL,
	"price_list_name" text NOT NULL,
	"client_name" text NOT NULL,
	"client_cuit" text NOT NULL,
	"client_iva_condition" text DEFAULT '' NOT NULL,
	"client_zone" text DEFAULT '' NOT NULL,
	"seller_name" text DEFAULT '' NOT NULL,
	"delivery_address" text DEFAULT '' NOT NULL,
	"delivery_references" text DEFAULT '' NOT NULL,
	"payment_method" text NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"currency" char(3) NOT NULL,
	"subtotal_cents" bigint NOT NULL,
	"discount_cents" bigint NOT NULL,
	"tax_cents" bigint NOT NULL,
	"total_cents" bigint NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"commercial_status" text DEFAULT 'confirmed' NOT NULL,
	"created_by" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "orders_number_uk" UNIQUE("empresa_id","order_number"),
	CONSTRAINT "orders_status_ck" CHECK ("commercial_status" in ('draft', 'confirmed', 'cancelled')),
	CONSTRAINT "orders_payment_ck" CHECK ("payment_method" in ('cuenta-corriente', 'efectivo', 'transferencia')),
	CONSTRAINT "orders_source_ck" CHECK ("source" in ('mobile', 'manual')),
	CONSTRAINT "orders_money_ck" CHECK ("orders"."subtotal_cents" >= 0 and "orders"."discount_cents" >= 0 and "orders"."tax_cents" >= 0 and "orders"."total_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "order_history_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "order_history_order_fk" FOREIGN KEY ("empresa_id","order_id") REFERENCES "orders"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_history" ADD CONSTRAINT "order_history_user_fk" FOREIGN KEY ("empresa_id","user_id") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_order_fk" FOREIGN KEY ("empresa_id","order_id") REFERENCES "orders"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_lines" ADD CONSTRAINT "order_lines_product_fk" FOREIGN KEY ("empresa_id","product_id") REFERENCES "products"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_client_fk" FOREIGN KEY ("empresa_id","client_id") REFERENCES "clients"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_price_list_fk" FOREIGN KEY ("empresa_id","price_list_id") REFERENCES "price_lists"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_fk" FOREIGN KEY ("empresa_id","created_by") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_history_order_idx" ON "order_history" USING btree ("empresa_id","order_id","at");--> statement-breakpoint
CREATE INDEX "order_history_user_idx" ON "order_history" USING btree ("empresa_id","user_id");--> statement-breakpoint
CREATE INDEX "order_lines_product_idx" ON "order_lines" USING btree ("empresa_id","product_id");--> statement-breakpoint
CREATE INDEX "orders_empresa_created_idx" ON "orders" USING btree ("empresa_id","created_at","id");--> statement-breakpoint
CREATE INDEX "orders_branch_idx" ON "orders" USING btree ("empresa_id","branch_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_client_idx" ON "orders" USING btree ("empresa_id","client_id");--> statement-breakpoint
CREATE INDEX "orders_price_list_idx" ON "orders" USING btree ("empresa_id","price_list_id");--> statement-breakpoint
CREATE INDEX "orders_created_by_idx" ON "orders" USING btree ("empresa_id","created_by");