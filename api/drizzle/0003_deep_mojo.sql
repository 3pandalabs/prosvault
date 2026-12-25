ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "refunded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "refund_reason" text;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "leads" ADD CONSTRAINT "leads_refund_reason" CHECK ("leads"."refund_reason" is null or "leads"."refund_reason" in ('ghosted','invalid_contact','duplicate','withdrawn','other'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "leads" ADD CONSTRAINT "leads_refund_consistent" CHECK (("leads"."refunded_at" is null) = ("leads"."refund_reason" is null));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
