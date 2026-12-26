ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "line_items" jsonb;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "quotes" ADD CONSTRAINT "quotes_line_items_shape" CHECK ("quotes"."line_items" is null or jsonb_typeof("quotes"."line_items") = 'array');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
