CREATE TABLE "innov_finance_conversions" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "date" text NOT NULL,
  "original_amount" double precision NOT NULL,
  "original_currency" text NOT NULL,
  "exchange_rate" double precision NOT NULL,
  "converted_amount" double precision NOT NULL,
  "target_currency" text NOT NULL,
  "source_account_id" text NOT NULL,
  "target_account_id" text NOT NULL,
  "out_tx_id" text NOT NULL,
  "in_tx_id" text NOT NULL,
  "created_by" text DEFAULT 'INNOV' NOT NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "innov_fconv_empresa_idx" ON "innov_finance_conversions" ("empresa_id","date");
