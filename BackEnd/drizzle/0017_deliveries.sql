CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"delivery_date" date NOT NULL,
	"estimated_window" text DEFAULT '' NOT NULL,
	"priority" text DEFAULT 'medium' NOT NULL,
	"status" text DEFAULT 'CREADO' NOT NULL,
	"created_by" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deliveries_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "deliveries_status_ck" CHECK ("status" in ('CREADO', 'EN_TRANSITO', 'FINALIZADO', 'REPROGRAMADO', 'CANCELADO')),
	CONSTRAINT "deliveries_priority_ck" CHECK ("priority" in ('high', 'medium', 'low'))
);
--> statement-breakpoint
CREATE TABLE "delivery_history" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"delivery_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"motivo_code" text,
	"motivo_text" text DEFAULT '' NOT NULL,
	"previous_date" date,
	"new_date" date,
	CONSTRAINT "delivery_history_empresa_id_id_uk" UNIQUE("empresa_id","id")
);
--> statement-breakpoint
CREATE TABLE "delivery_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"delivery_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"dispatched_quantity" integer NOT NULL,
	CONSTRAINT "delivery_lines_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "delivery_lines_order_line_uk" UNIQUE("empresa_id","delivery_id","order_line_id"),
	CONSTRAINT "delivery_lines_quantity_ck" CHECK ("delivery_lines"."dispatched_quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "delivery_note_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"offered_quantity" integer NOT NULL,
	"delivered_quantity" integer NOT NULL,
	"rejected_quantity" integer NOT NULL,
	"motivo_code" text,
	"motivo_text" text DEFAULT '' NOT NULL,
	"in_return_transit_quantity" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "delivery_note_lines_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "delivery_note_lines_order_line_uk" UNIQUE("empresa_id","note_id","order_line_id"),
	CONSTRAINT "delivery_note_lines_quantities_ck" CHECK ("delivery_note_lines"."delivered_quantity" >= 0 and "delivery_note_lines"."rejected_quantity" >= 0 and "delivery_note_lines"."offered_quantity" = "delivery_note_lines"."delivered_quantity" + "delivery_note_lines"."rejected_quantity" and "delivery_note_lines"."in_return_transit_quantity" >= 0 and "delivery_note_lines"."in_return_transit_quantity" <= "delivery_note_lines"."rejected_quantity")
);
--> statement-breakpoint
CREATE TABLE "delivery_notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"note_number" text NOT NULL,
	"delivery_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"evidence_ids" uuid[] NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_notes_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "delivery_notes_number_uk" UNIQUE("empresa_id","note_number"),
	CONSTRAINT "delivery_notes_delivery_uk" UNIQUE("empresa_id","delivery_id")
);
--> statement-breakpoint
CREATE TABLE "return_receipt_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"receipt_id" uuid NOT NULL,
	"note_line_id" uuid NOT NULL,
	"received_quantity" integer NOT NULL,
	"missing_quantity" integer DEFAULT 0 NOT NULL,
	"destination" text NOT NULL,
	"lot_id" uuid,
	CONSTRAINT "return_receipt_lines_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "return_receipt_lines_destination_ck" CHECK ("destination" in ('stock', 'quarantine')),
	CONSTRAINT "return_receipt_lines_quantity_ck" CHECK ("return_receipt_lines"."received_quantity" >= 0 and "return_receipt_lines"."missing_quantity" >= 0 and "return_receipt_lines"."received_quantity" + "return_receipt_lines"."missing_quantity" >= 1)
);
--> statement-breakpoint
CREATE TABLE "return_receipts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"note_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "return_receipts_empresa_id_id_uk" UNIQUE("empresa_id","id")
);
--> statement-breakpoint
CREATE TABLE "stock_reservations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "stock_reservations_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "stock_reservations_line_branch_uk" UNIQUE("empresa_id","order_line_id","branch_id"),
	CONSTRAINT "stock_reservations_quantity_ck" CHECK ("stock_reservations"."quantity" >= 0)
);
--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_order_fk" FOREIGN KEY ("empresa_id","order_id") REFERENCES "orders"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_created_by_fk" FOREIGN KEY ("empresa_id","created_by") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_history" ADD CONSTRAINT "delivery_history_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_history" ADD CONSTRAINT "delivery_history_delivery_fk" FOREIGN KEY ("empresa_id","delivery_id") REFERENCES "deliveries"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_history" ADD CONSTRAINT "delivery_history_user_fk" FOREIGN KEY ("empresa_id","user_id") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_lines" ADD CONSTRAINT "delivery_lines_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_lines" ADD CONSTRAINT "delivery_lines_delivery_fk" FOREIGN KEY ("empresa_id","delivery_id") REFERENCES "deliveries"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_lines" ADD CONSTRAINT "delivery_lines_order_line_fk" FOREIGN KEY ("empresa_id","order_line_id") REFERENCES "order_lines"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_note_lines" ADD CONSTRAINT "delivery_note_lines_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_note_lines" ADD CONSTRAINT "delivery_note_lines_note_fk" FOREIGN KEY ("empresa_id","note_id") REFERENCES "delivery_notes"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_note_lines" ADD CONSTRAINT "delivery_note_lines_order_line_fk" FOREIGN KEY ("empresa_id","order_line_id") REFERENCES "order_lines"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_delivery_fk" FOREIGN KEY ("empresa_id","delivery_id") REFERENCES "deliveries"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_order_fk" FOREIGN KEY ("empresa_id","order_id") REFERENCES "orders"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_notes" ADD CONSTRAINT "delivery_notes_created_by_fk" FOREIGN KEY ("empresa_id","created_by") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipt_lines" ADD CONSTRAINT "return_receipt_lines_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipt_lines" ADD CONSTRAINT "return_receipt_lines_receipt_fk" FOREIGN KEY ("empresa_id","receipt_id") REFERENCES "return_receipts"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipt_lines" ADD CONSTRAINT "return_receipt_lines_note_line_fk" FOREIGN KEY ("empresa_id","note_line_id") REFERENCES "delivery_note_lines"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipt_lines" ADD CONSTRAINT "return_receipt_lines_lot_fk" FOREIGN KEY ("empresa_id","lot_id") REFERENCES "product_lots"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_note_fk" FOREIGN KEY ("empresa_id","note_id") REFERENCES "delivery_notes"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_receipts" ADD CONSTRAINT "return_receipts_created_by_fk" FOREIGN KEY ("empresa_id","created_by") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_order_line_fk" FOREIGN KEY ("empresa_id","order_line_id") REFERENCES "order_lines"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deliveries_order_idx" ON "deliveries" USING btree ("empresa_id","order_id");--> statement-breakpoint
CREATE INDEX "deliveries_branch_date_idx" ON "deliveries" USING btree ("empresa_id","branch_id","delivery_date");--> statement-breakpoint
CREATE INDEX "deliveries_created_by_idx" ON "deliveries" USING btree ("empresa_id","created_by");--> statement-breakpoint
CREATE INDEX "delivery_history_delivery_idx" ON "delivery_history" USING btree ("empresa_id","delivery_id","at");--> statement-breakpoint
CREATE INDEX "delivery_history_user_idx" ON "delivery_history" USING btree ("empresa_id","user_id");--> statement-breakpoint
CREATE INDEX "delivery_lines_order_line_idx" ON "delivery_lines" USING btree ("empresa_id","order_line_id");--> statement-breakpoint
CREATE INDEX "delivery_note_lines_order_line_idx" ON "delivery_note_lines" USING btree ("empresa_id","order_line_id");--> statement-breakpoint
CREATE INDEX "delivery_notes_order_idx" ON "delivery_notes" USING btree ("empresa_id","order_id");--> statement-breakpoint
CREATE INDEX "delivery_notes_created_idx" ON "delivery_notes" USING btree ("empresa_id","created_at","id");--> statement-breakpoint
CREATE INDEX "delivery_notes_created_by_idx" ON "delivery_notes" USING btree ("empresa_id","created_by");--> statement-breakpoint
CREATE INDEX "return_receipt_lines_note_line_idx" ON "return_receipt_lines" USING btree ("empresa_id","note_line_id");--> statement-breakpoint
CREATE INDEX "return_receipt_lines_receipt_idx" ON "return_receipt_lines" USING btree ("empresa_id","receipt_id");--> statement-breakpoint
CREATE INDEX "return_receipt_lines_lot_idx" ON "return_receipt_lines" USING btree ("empresa_id","lot_id");--> statement-breakpoint
CREATE INDEX "return_receipts_note_idx" ON "return_receipts" USING btree ("empresa_id","note_id");--> statement-breakpoint
CREATE INDEX "return_receipts_branch_idx" ON "return_receipts" USING btree ("empresa_id","branch_id");--> statement-breakpoint
CREATE INDEX "return_receipts_created_by_idx" ON "return_receipts" USING btree ("empresa_id","created_by");--> statement-breakpoint
CREATE INDEX "stock_reservations_branch_idx" ON "stock_reservations" USING btree ("empresa_id","branch_id");