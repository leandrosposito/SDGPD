CREATE TABLE "files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"file_name" text NOT NULL,
	"storage_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"uploaded_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "files_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "files_kind_ck" CHECK ("kind" in ('evidence', 'pod-signature', 'pod-image')),
	CONSTRAINT "files_content_type_ck" CHECK ("content_type" in ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "files_status_ck" CHECK ("status" in ('pending', 'uploaded')),
	CONSTRAINT "files_size_ck" CHECK ("files"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "pods" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"delivery_id" uuid NOT NULL,
	"stop_id" uuid NOT NULL,
	"receiver_name" text NOT NULL,
	"receiver_document" text DEFAULT '' NOT NULL,
	"signature_file_id" uuid,
	"image_file_ids" uuid[] NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"accuracy" double precision,
	"notes" text DEFAULT '' NOT NULL,
	"device_at" timestamp with time zone NOT NULL,
	"server_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "pods_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "pods_delivery_uk" UNIQUE("empresa_id","delivery_id")
);
--> statement-breakpoint
CREATE TABLE "trip_overrides" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text NOT NULL,
	"delta_bultos" integer NOT NULL,
	CONSTRAINT "trip_overrides_empresa_id_id_uk" UNIQUE("empresa_id","id")
);
--> statement-breakpoint
CREATE TABLE "trip_positions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"accuracy" double precision,
	"device_at" timestamp with time zone NOT NULL,
	"server_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trip_positions_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "trip_positions_coords_ck" CHECK ("trip_positions"."lat" between -90 and 90 and "trip_positions"."lng" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "trip_stop_deliveries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"stop_id" uuid NOT NULL,
	"delivery_id" uuid NOT NULL,
	CONSTRAINT "trip_stop_deliveries_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "trip_stop_deliveries_delivery_uk" UNIQUE("empresa_id","delivery_id")
);
--> statement-breakpoint
CREATE TABLE "trip_stops" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"trip_id" uuid NOT NULL,
	"stop_order" integer NOT NULL,
	"client_name" text NOT NULL,
	"address" text NOT NULL,
	"status" text DEFAULT 'Pendiente' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "trip_stops_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "trip_stops_status_ck" CHECK ("status" in ('Pendiente', 'Visitada', 'NoVisitada', 'Reprogramada')),
	CONSTRAINT "trip_stops_order_ck" CHECK ("trip_stops"."stop_order" > 0)
);
--> statement-breakpoint
CREATE TABLE "trips" (
	"id" uuid PRIMARY KEY NOT NULL,
	"empresa_id" uuid NOT NULL,
	"trip_number" text NOT NULL,
	"branch_id" uuid NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"driver_id" uuid NOT NULL,
	"trip_date" date NOT NULL,
	"status" text DEFAULT 'Planificado' NOT NULL,
	"overloaded" boolean DEFAULT false NOT NULL,
	"created_by" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trips_empresa_id_id_uk" UNIQUE("empresa_id","id"),
	CONSTRAINT "trips_number_uk" UNIQUE("empresa_id","trip_number"),
	CONSTRAINT "trips_status_ck" CHECK ("status" in ('Planificado', 'Despachado', 'EnTransito', 'Rendido', 'Cancelado'))
);
--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_created_by_fk" FOREIGN KEY ("empresa_id","created_by") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pods" ADD CONSTRAINT "pods_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pods" ADD CONSTRAINT "pods_delivery_fk" FOREIGN KEY ("empresa_id","delivery_id") REFERENCES "deliveries"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pods" ADD CONSTRAINT "pods_stop_fk" FOREIGN KEY ("empresa_id","stop_id") REFERENCES "trip_stops"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pods" ADD CONSTRAINT "pods_signature_fk" FOREIGN KEY ("empresa_id","signature_file_id") REFERENCES "files"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pods" ADD CONSTRAINT "pods_created_by_fk" FOREIGN KEY ("empresa_id","created_by") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_overrides" ADD CONSTRAINT "trip_overrides_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_overrides" ADD CONSTRAINT "trip_overrides_trip_fk" FOREIGN KEY ("empresa_id","trip_id") REFERENCES "trips"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_overrides" ADD CONSTRAINT "trip_overrides_user_fk" FOREIGN KEY ("empresa_id","user_id") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_positions" ADD CONSTRAINT "trip_positions_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_positions" ADD CONSTRAINT "trip_positions_trip_fk" FOREIGN KEY ("empresa_id","trip_id") REFERENCES "trips"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_stop_deliveries" ADD CONSTRAINT "trip_stop_deliveries_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_stop_deliveries" ADD CONSTRAINT "trip_stop_deliveries_stop_fk" FOREIGN KEY ("empresa_id","stop_id") REFERENCES "trip_stops"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_stop_deliveries" ADD CONSTRAINT "trip_stop_deliveries_trip_fk" FOREIGN KEY ("empresa_id","trip_id") REFERENCES "trips"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_stop_deliveries" ADD CONSTRAINT "trip_stop_deliveries_delivery_fk" FOREIGN KEY ("empresa_id","delivery_id") REFERENCES "deliveries"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_stops" ADD CONSTRAINT "trip_stops_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_stops" ADD CONSTRAINT "trip_stops_trip_fk" FOREIGN KEY ("empresa_id","trip_id") REFERENCES "trips"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_empresa_id_companies_id_fk" FOREIGN KEY ("empresa_id") REFERENCES "companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_branch_fk" FOREIGN KEY ("empresa_id","branch_id") REFERENCES "branches"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicle_fk" FOREIGN KEY ("empresa_id","vehicle_id") REFERENCES "vehicles"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_driver_fk" FOREIGN KEY ("empresa_id","driver_id") REFERENCES "drivers"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_created_by_fk" FOREIGN KEY ("empresa_id","created_by") REFERENCES "users"("empresa_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_created_by_idx" ON "files" USING btree ("empresa_id","created_by");--> statement-breakpoint
CREATE INDEX "pods_stop_idx" ON "pods" USING btree ("empresa_id","stop_id");--> statement-breakpoint
CREATE INDEX "pods_signature_idx" ON "pods" USING btree ("empresa_id","signature_file_id");--> statement-breakpoint
CREATE INDEX "pods_created_by_idx" ON "pods" USING btree ("empresa_id","created_by");--> statement-breakpoint
CREATE INDEX "trip_overrides_trip_idx" ON "trip_overrides" USING btree ("empresa_id","trip_id","at");--> statement-breakpoint
CREATE INDEX "trip_overrides_user_idx" ON "trip_overrides" USING btree ("empresa_id","user_id");--> statement-breakpoint
CREATE INDEX "trip_positions_trip_idx" ON "trip_positions" USING btree ("empresa_id","trip_id","device_at","id");--> statement-breakpoint
CREATE INDEX "trip_stop_deliveries_stop_idx" ON "trip_stop_deliveries" USING btree ("empresa_id","stop_id");--> statement-breakpoint
CREATE INDEX "trip_stop_deliveries_trip_idx" ON "trip_stop_deliveries" USING btree ("empresa_id","trip_id");--> statement-breakpoint
CREATE INDEX "trip_stops_trip_idx" ON "trip_stops" USING btree ("empresa_id","trip_id","stop_order");--> statement-breakpoint
CREATE INDEX "trips_branch_date_idx" ON "trips" USING btree ("empresa_id","branch_id","trip_date");--> statement-breakpoint
CREATE INDEX "trips_vehicle_idx" ON "trips" USING btree ("empresa_id","vehicle_id");--> statement-breakpoint
CREATE INDEX "trips_driver_idx" ON "trips" USING btree ("empresa_id","driver_id");--> statement-breakpoint
CREATE INDEX "trips_created_by_idx" ON "trips" USING btree ("empresa_id","created_by");