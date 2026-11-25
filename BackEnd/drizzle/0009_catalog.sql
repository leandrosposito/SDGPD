CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"client_name" text NOT NULL,
	"trade_name" text DEFAULT '' NOT NULL,
	"cuit" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"zone" text DEFAULT '' NOT NULL,
	"seller_name" text DEFAULT '' NOT NULL,
	"credit_limit_cents" bigint DEFAULT 0 NOT NULL,
	"currency" char(3) DEFAULT 'ARS' NOT NULL,
	"price_list_id" uuid NOT NULL,
	"sale_condition" text DEFAULT '' NOT NULL,
	"iva_condition" text DEFAULT '' NOT NULL,
	"google_maps_link" text DEFAULT '' NOT NULL,
	"delivery_address_same_as_fiscal" boolean DEFAULT true NOT NULL,
	"delivery_address" text DEFAULT '' NOT NULL,
	"delivery_references" text DEFAULT '' NOT NULL,
	"business_category" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clients_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "clients_credit_limit_ck" CHECK ("clients"."credit_limit_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "price_lists" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"name" text NOT NULL,
	"percent_bp" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_lists_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "price_lists_percent_ck" CHECK ("price_lists"."percent_bp" between 1 and 100000)
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"barcode" text DEFAULT '' NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" text NOT NULL,
	"unit_of_measure" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"supplier_id" uuid NOT NULL,
	"cost_cents" bigint NOT NULL,
	"price_cents" bigint NOT NULL,
	"currency" char(3) DEFAULT 'ARS' NOT NULL,
	"tax_rate_bp" integer DEFAULT 2100 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "products_sku_uk" UNIQUE("empresa_id","sku"),
	CONSTRAINT "products_status_ck" CHECK ("status" in ('active', 'inactive')),
	CONSTRAINT "products_money_ck" CHECK ("products"."cost_cents" >= 0 and "products"."price_cents" >= 0),
	CONSTRAINT "products_tax_rate_ck" CHECK ("products"."tax_rate_bp" between 0 and 10000)
);
--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_price_list_fk" FOREIGN KEY ("empresa_id","price_list_id") REFERENCES "price_lists"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_lists" ADD CONSTRAINT "price_lists_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_supplier_fk" FOREIGN KEY ("empresa_id","supplier_id") REFERENCES "suppliers"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clients_empresa_name_idx" ON "clients" USING btree ("empresa_id","client_name");--> statement-breakpoint
CREATE INDEX "clients_empresa_active_idx" ON "clients" USING btree ("empresa_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "price_lists_name_uk" ON "price_lists" USING btree ("empresa_id",lower("name"));--> statement-breakpoint
CREATE INDEX "products_empresa_name_idx" ON "products" USING btree ("empresa_id","name");--> statement-breakpoint
CREATE INDEX "products_empresa_status_idx" ON "products" USING btree ("empresa_id","status");