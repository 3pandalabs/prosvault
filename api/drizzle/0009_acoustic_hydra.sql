CREATE TABLE IF NOT EXISTS "auto_quote_rules" (
	"pro_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"price_min_minor" bigint NOT NULL,
	"price_max_minor" bigint,
	"message" text DEFAULT '' NOT NULL,
	"category_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auto_quote_price_nonneg" CHECK ("auto_quote_rules"."price_min_minor" >= 0),
	CONSTRAINT "auto_quote_price_order" CHECK ("auto_quote_rules"."price_max_minor" is null or "auto_quote_rules"."price_max_minor" >= "auto_quote_rules"."price_min_minor"),
	CONSTRAINT "auto_quote_category_ids_shape" CHECK (jsonb_typeof("auto_quote_rules"."category_ids") = 'array')
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "auto_quote_rules" ADD CONSTRAINT "auto_quote_rules_pro_id_pro_profiles_id_fk" FOREIGN KEY ("pro_id") REFERENCES "public"."pro_profiles"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
