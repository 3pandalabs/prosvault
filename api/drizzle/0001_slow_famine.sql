CREATE TABLE IF NOT EXISTS "invoice_counters" (
	"fy" text PRIMARY KEY NOT NULL,
	"seq" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "wallet_topups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pro_id" uuid NOT NULL,
	"country" text NOT NULL,
	"provider" text NOT NULL,
	"provider_ref" text,
	"amount_minor" bigint NOT NULL,
	"gst_minor" bigint DEFAULT 0 NOT NULL,
	"total_minor" bigint NOT NULL,
	"gst_rate_bps" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"invoice_number" text,
	"invoice_fy" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_topups_country" CHECK ("wallet_topups"."country" in ('IN','US')),
	CONSTRAINT "wallet_topups_provider" CHECK ("wallet_topups"."provider" in ('razorpay','stripe')),
	CONSTRAINT "wallet_topups_status" CHECK ("wallet_topups"."status" in ('pending','paid','failed')),
	CONSTRAINT "wallet_topups_amount_nonneg" CHECK ("wallet_topups"."amount_minor" >= 0 and "wallet_topups"."gst_minor" >= 0 and "wallet_topups"."total_minor" >= 0)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "wallet_topups" ADD CONSTRAINT "wallet_topups_pro_id_pro_profiles_id_fk" FOREIGN KEY ("pro_id") REFERENCES "public"."pro_profiles"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wallet_topups_pro" ON "wallet_topups" USING btree ("pro_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "wallet_topups_provider_ref" ON "wallet_topups" USING btree ("provider","provider_ref");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "wallet_topups_invoice" ON "wallet_topups" USING btree ("invoice_number");