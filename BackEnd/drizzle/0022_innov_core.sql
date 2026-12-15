CREATE TABLE "innov_company_profiles" (
  "empresa_id" uuid PRIMARY KEY NOT NULL REFERENCES "companies"("id"),
  "trade_name" text NOT NULL,
  "legal_name" text NOT NULL,
  "cuit" text DEFAULT '' NOT NULL,
  "fiscal_address" text DEFAULT '' NOT NULL,
  "email" text DEFAULT '' NOT NULL,
  "phone" text DEFAULT '' NOT NULL,
  "whatsapp" text DEFAULT '' NOT NULL,
  "website" text DEFAULT '' NOT NULL,
  "iva_condition" text DEFAULT 'MT' NOT NULL,
  "payment_details" text DEFAULT '' NOT NULL,
  "logo_data_url" text DEFAULT '' NOT NULL,
  "commercial_settings" jsonb,
  "system_preferences" jsonb,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "innov_client_crm_profiles" (
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "client_id" text NOT NULL,
  "whatsapp" text DEFAULT '' NOT NULL,
  "website" text DEFAULT '' NOT NULL,
  "city" text DEFAULT '' NOT NULL,
  "province" text DEFAULT '' NOT NULL,
  "next_follow_up_date" text DEFAULT '' NOT NULL,
  "next_follow_up_note" text DEFAULT '' NOT NULL,
  "contacts" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "interactions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "innov_client_crm_pk" UNIQUE("empresa_id","client_id")
);
--> statement-breakpoint
CREATE TABLE "innov_opportunities" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "code" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "client_id" text DEFAULT '' NOT NULL,
  "client_name" text NOT NULL,
  "service_type" text DEFAULT '' NOT NULL,
  "estimated_amount" double precision DEFAULT 0 NOT NULL,
  "currency" text DEFAULT 'USD' NOT NULL,
  "probability" integer DEFAULT 20 NOT NULL,
  "owner" text DEFAULT 'INNOV' NOT NULL,
  "stage" text DEFAULT 'nuevo_contacto' NOT NULL,
  "next_action" text DEFAULT '' NOT NULL,
  "follow_up_date" text DEFAULT '' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "linked_quote_id" text,
  "history" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "innov_opp_empresa_code_uk" UNIQUE("empresa_id","code")
);
--> statement-breakpoint
CREATE INDEX "innov_opp_empresa_stage_idx" ON "innov_opportunities" ("empresa_id","stage");
--> statement-breakpoint
CREATE TABLE "innov_quotes" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "quote_number" text NOT NULL,
  "title" text NOT NULL,
  "client_id" text DEFAULT '' NOT NULL,
  "client_name" text NOT NULL,
  "opportunity_id" text,
  "opportunity_code" text,
  "issue_date" text NOT NULL,
  "valid_until" text DEFAULT '' NOT NULL,
  "currency" text DEFAULT 'USD' NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "commercial_conditions" text DEFAULT '' NOT NULL,
  "payment_terms" text DEFAULT '' NOT NULL,
  "observations" text DEFAULT '' NOT NULL,
  "tax_rate_percent" double precision DEFAULT 0 NOT NULL,
  "subtotal" double precision DEFAULT 0 NOT NULL,
  "discount_total" double precision DEFAULT 0 NOT NULL,
  "tax_amount" double precision DEFAULT 0 NOT NULL,
  "total" double precision DEFAULT 0 NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "versions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "converted_contract_id" text,
  "converted_project_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "innov_quote_empresa_num_uk" UNIQUE("empresa_id","quote_number")
);
--> statement-breakpoint
CREATE INDEX "innov_quote_empresa_status_idx" ON "innov_quotes" ("empresa_id","status");
--> statement-breakpoint
CREATE TABLE "innov_contracts" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "contract_number" text NOT NULL,
  "title" text NOT NULL,
  "client_id" text DEFAULT '' NOT NULL,
  "client_name" text NOT NULL,
  "project_id" text,
  "project_name" text,
  "quote_id" text,
  "quote_number" text,
  "type" text DEFAULT 'development' NOT NULL,
  "template_name" text,
  "license" text DEFAULT 'MIT' NOT NULL,
  "amount" double precision DEFAULT 0 NOT NULL,
  "currency" text DEFAULT 'USD' NOT NULL,
  "billing_cycle" text DEFAULT 'milestone' NOT NULL,
  "start_date" text DEFAULT '' NOT NULL,
  "end_date" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "terms_summary" text DEFAULT '' NOT NULL,
  "commercial_conditions" text,
  "cancellation_terms" text,
  "version" integer DEFAULT 1 NOT NULL,
  "versions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "acceptance_record" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "innov_ctr_empresa_num_uk" UNIQUE("empresa_id","contract_number")
);
--> statement-breakpoint
CREATE INDEX "innov_ctr_empresa_status_idx" ON "innov_contracts" ("empresa_id","status");
--> statement-breakpoint
CREATE TABLE "innov_projects" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "code" text NOT NULL,
  "name" text NOT NULL,
  "client_id" text DEFAULT '' NOT NULL,
  "client_name" text NOT NULL,
  "contract_id" text,
  "quote_id" text,
  "description" text DEFAULT '' NOT NULL,
  "scope" text,
  "stack" text DEFAULT '' NOT NULL,
  "repo_url" text DEFAULT '' NOT NULL,
  "docs_url" text,
  "demo_url" text,
  "license" text DEFAULT 'MIT' NOT NULL,
  "owner" text,
  "status" text DEFAULT 'discovery' NOT NULL,
  "budget" double precision DEFAULT 0 NOT NULL,
  "currency" text DEFAULT 'USD' NOT NULL,
  "estimated_hours" double precision,
  "start_date" text DEFAULT '' NOT NULL,
  "target_date" text DEFAULT '' NOT NULL,
  "progress" integer DEFAULT 0 NOT NULL,
  "milestones" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "time_entries" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "costs" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "comments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "activity_log" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "innov_prj_empresa_code_uk" UNIQUE("empresa_id","code")
);
--> statement-breakpoint
CREATE INDEX "innov_prj_empresa_status_idx" ON "innov_projects" ("empresa_id","status");
--> statement-breakpoint
CREATE TABLE "innov_tasks" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "code" text NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "category" text DEFAULT 'internal' NOT NULL,
  "priority" text DEFAULT 'medium' NOT NULL,
  "status" text DEFAULT 'todo' NOT NULL,
  "due_date" text DEFAULT '' NOT NULL,
  "assignee" text DEFAULT 'INNOV' NOT NULL,
  "is_my_day" boolean DEFAULT false NOT NULL,
  "client_id" text,
  "client_name" text,
  "opportunity_id" text,
  "project_id" text,
  "contract_id" text,
  "subtasks" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "comments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "innov_task_empresa_status_idx" ON "innov_tasks" ("empresa_id","status");
--> statement-breakpoint
CREATE TABLE "innov_documents" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "code" text NOT NULL,
  "title" text NOT NULL,
  "category" text DEFAULT 'other' NOT NULL,
  "entity_type" text DEFAULT 'company' NOT NULL,
  "entity_id" text,
  "entity_label" text,
  "file_name" text NOT NULL,
  "mime_type" text DEFAULT 'application/octet-stream' NOT NULL,
  "size_bytes" integer DEFAULT 0 NOT NULL,
  "data_url" text,
  "external_url" text,
  "current_version" integer DEFAULT 1 NOT NULL,
  "versions" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_by" text DEFAULT 'INNOV' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "innov_doc_empresa_cat_idx" ON "innov_documents" ("empresa_id","category");
--> statement-breakpoint
CREATE TABLE "innov_finance_accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "name" text NOT NULL,
  "kind" text DEFAULT 'cash' NOT NULL,
  "currency" text DEFAULT 'ARS' NOT NULL,
  "initial_balance" double precision DEFAULT 0 NOT NULL,
  "is_default" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX "innov_facc_empresa_cur_idx" ON "innov_finance_accounts" ("empresa_id","currency");
--> statement-breakpoint
CREATE TABLE "innov_finance_transactions" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "date" text NOT NULL,
  "time" text DEFAULT '00:00' NOT NULL,
  "type" text NOT NULL,
  "category" text NOT NULL,
  "currency" text DEFAULT 'ARS' NOT NULL,
  "account_id" text,
  "entity" text,
  "linked_voucher" text,
  "description" text DEFAULT '' NOT NULL,
  "amount" double precision NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "void_reason" text,
  "voided_at" text,
  "created_by" text,
  "client_id" text,
  "project_id" text,
  "contract_id" text,
  "quote_id" text,
  "receivable_id" text,
  "transfer_group_id" text,
  "conversion_id" text
);
--> statement-breakpoint
CREATE INDEX "innov_ftx_empresa_date_idx" ON "innov_finance_transactions" ("empresa_id","date","currency");
--> statement-breakpoint
CREATE TABLE "innov_finance_receivables" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "kind" text NOT NULL,
  "entity_name" text NOT NULL,
  "client_id" text,
  "contract_id" text,
  "quote_id" text,
  "project_id" text,
  "concept" text DEFAULT '' NOT NULL,
  "currency" text DEFAULT 'USD' NOT NULL,
  "total_amount" double precision NOT NULL,
  "paid_amount" double precision DEFAULT 0 NOT NULL,
  "due_date" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "innov_frec_empresa_status_idx" ON "innov_finance_receivables" ("empresa_id","status");
--> statement-breakpoint
CREATE TABLE "innov_finance_closings" (
  "id" text PRIMARY KEY NOT NULL,
  "empresa_id" uuid NOT NULL REFERENCES "companies"("id"),
  "currency" text DEFAULT 'ARS' NOT NULL,
  "closed_at" text NOT NULL,
  "system_balance" double precision NOT NULL,
  "counted_amount" double precision NOT NULL,
  "difference" double precision NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "adjustment_id" text
);
--> statement-breakpoint
CREATE INDEX "innov_fcls_empresa_idx" ON "innov_finance_closings" ("empresa_id","closed_at");
