CREATE TABLE "inventory_movements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"lot_id" uuid,
	"kind" text NOT NULL,
	"physical_delta" integer DEFAULT 0 NOT NULL,
	"reserved_delta" integer DEFAULT 0 NOT NULL,
	"return_transit_delta" integer DEFAULT 0 NOT NULL,
	"quarantine_delta" integer DEFAULT 0 NOT NULL,
	"physical_after" integer NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid,
	"notes" text DEFAULT '' NOT NULL,
	"user_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_movements_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "inventory_movements_kind_ck" CHECK ("kind" in ('adjustment', 'purchase-receipt', 'reservation', 'reservation-release', 'dispatch', 'return-transit', 'return-confirmation')),
	CONSTRAINT "inventory_movements_source_ck" CHECK ("source_type" in ('stock-adjustment', 'order', 'delivery', 'purchase-receipt')),
	CONSTRAINT "inventory_movements_after_ck" CHECK ("inventory_movements"."physical_after" >= 0)
);
--> statement-breakpoint
CREATE TABLE "product_lots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"lot_number" text DEFAULT '' NOT NULL,
	"is_unlabeled" boolean DEFAULT false NOT NULL,
	"expiration_date" date,
	"quantity" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_lots_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "product_lots_number_uk" UNIQUE("empresa_id","branch_id","product_id","lot_number"),
	CONSTRAINT "product_lots_quantity_ck" CHECK ("product_lots"."quantity" >= 0),
	CONSTRAINT "product_lots_unlabeled_ck" CHECK ("product_lots"."is_unlabeled" = ("product_lots"."lot_number" = ''))
);
--> statement-breakpoint
CREATE TABLE "replenishment_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "replenishment_requests_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "replenishment_requests_status_ck" CHECK ("status" in ('requested', 'cancelled', 'fulfilled'))
);
--> statement-breakpoint
CREATE TABLE "stock_adjustment_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"adjustment_id" uuid NOT NULL,
	"line_no" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"quantity" integer NOT NULL,
	"delta" integer NOT NULL,
	"quantity_before" integer NOT NULL,
	"quantity_after" integer NOT NULL,
	CONSTRAINT "stock_adjustment_lines_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "stock_adjustment_lines_no_uk" UNIQUE("empresa_id","adjustment_id","line_no"),
	CONSTRAINT "stock_adjustment_lines_mode_ck" CHECK ("mode" in ('increase', 'decrease', 'set')),
	CONSTRAINT "stock_adjustment_lines_qty_ck" CHECK ("stock_adjustment_lines"."quantity" >= 0 and "stock_adjustment_lines"."quantity_before" >= 0 and "stock_adjustment_lines"."quantity_after" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_adjustments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_adjustments_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "stock_adjustments_reason_ck" CHECK ("reason" in ('count-correction', 'damage', 'expiry', 'loss', 'theft', 'found', 'other'))
);
--> statement-breakpoint
CREATE TABLE "stock_balances" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"physical" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"in_return_transit" integer DEFAULT 0 NOT NULL,
	"quarantine" integer DEFAULT 0 NOT NULL,
	"min_stock" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_balances_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "stock_balances_branch_product_uk" UNIQUE("empresa_id","branch_id","product_id"),
	CONSTRAINT "stock_balances_quantities_ck" CHECK ("stock_balances"."physical" >= 0 and "stock_balances"."reserved" >= 0 and "stock_balances"."in_return_transit" >= 0 and "stock_balances"."quarantine" >= 0 and "stock_balances"."min_stock" >= 0),
	CONSTRAINT "stock_balances_reserved_ck" CHECK ("stock_balances"."reserved" <= "stock_balances"."physical")
);
--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_product_fk" FOREIGN KEY ("empresa_id","product_id") REFERENCES "products"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_lot_fk" FOREIGN KEY ("empresa_id","lot_id") REFERENCES "product_lots"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_user_fk" FOREIGN KEY ("empresa_id","user_id") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_lots" ADD CONSTRAINT "product_lots_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_lots" ADD CONSTRAINT "product_lots_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_lots" ADD CONSTRAINT "product_lots_product_fk" FOREIGN KEY ("empresa_id","product_id") REFERENCES "products"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replenishment_requests" ADD CONSTRAINT "replenishment_requests_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replenishment_requests" ADD CONSTRAINT "replenishment_requests_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replenishment_requests" ADD CONSTRAINT "replenishment_requests_product_fk" FOREIGN KEY ("empresa_id","product_id") REFERENCES "products"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "replenishment_requests" ADD CONSTRAINT "replenishment_requests_user_fk" FOREIGN KEY ("empresa_id","requested_by") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_adjustment_fk" FOREIGN KEY ("empresa_id","adjustment_id") REFERENCES "stock_adjustments"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_product_fk" FOREIGN KEY ("empresa_id","product_id") REFERENCES "products"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_lot_fk" FOREIGN KEY ("empresa_id","lot_id") REFERENCES "product_lots"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_user_fk" FOREIGN KEY ("empresa_id","user_id") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_product_fk" FOREIGN KEY ("empresa_id","product_id") REFERENCES "products"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_movements_branch_at_idx" ON "inventory_movements" USING btree ("empresa_id","branch_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "inventory_movements_product_at_idx" ON "inventory_movements" USING btree ("empresa_id","branch_id","product_id","occurred_at");--> statement-breakpoint
CREATE INDEX "product_lots_product_idx" ON "product_lots" USING btree ("empresa_id","branch_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "replenishment_requests_open_uk" ON "replenishment_requests" USING btree ("empresa_id","branch_id","product_id") WHERE "status" = 'requested';--> statement-breakpoint
CREATE INDEX "replenishment_requests_branch_at_idx" ON "replenishment_requests" USING btree ("empresa_id","branch_id","requested_at");--> statement-breakpoint
CREATE INDEX "stock_adjustments_branch_at_idx" ON "stock_adjustments" USING btree ("empresa_id","branch_id","created_at","id");