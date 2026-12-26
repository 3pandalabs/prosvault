ALTER TABLE "pro_profiles" ADD COLUMN IF NOT EXISTS "responded_leads_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "pro_profiles" ADD COLUMN IF NOT EXISTS "fast_response_count" integer DEFAULT 0 NOT NULL;
