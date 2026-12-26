ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "price_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "charged_at" timestamp with time zone;
