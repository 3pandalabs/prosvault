CREATE TABLE IF NOT EXISTS "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pro_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"country" text NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"price_minor" bigint,
	"note" text DEFAULT '' NOT NULL,
	"contact_name" text NOT NULL,
	"contact_phone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_status" CHECK ("bookings"."status" in ('requested','confirmed','declined','cancelled','completed')),
	CONSTRAINT "bookings_time_order" CHECK ("bookings"."end_at" > "bookings"."start_at"),
	CONSTRAINT "bookings_price_nonneg" CHECK ("bookings"."price_minor" is null or "bookings"."price_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pro_availability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pro_id" uuid NOT NULL,
	"weekday" smallint NOT NULL,
	"start_minute" integer NOT NULL,
	"end_minute" integer NOT NULL,
	CONSTRAINT "pro_availability_weekday" CHECK ("pro_availability"."weekday" between 0 and 6),
	CONSTRAINT "pro_availability_range" CHECK ("pro_availability"."start_minute" >= 0 and "pro_availability"."end_minute" <= 1440 and "pro_availability"."end_minute" > "pro_availability"."start_minute")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "pro_booking_settings" (
	"pro_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"slot_minutes" integer DEFAULT 60 NOT NULL,
	"price_minor" bigint,
	"lead_time_hours" integer DEFAULT 2 NOT NULL,
	"horizon_days" integer DEFAULT 14 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pro_booking_slot_pos" CHECK ("pro_booking_settings"."slot_minutes" between 15 and 480),
	CONSTRAINT "pro_booking_price_nonneg" CHECK ("pro_booking_settings"."price_minor" is null or "pro_booking_settings"."price_minor" >= 0),
	CONSTRAINT "pro_booking_lead_nonneg" CHECK ("pro_booking_settings"."lead_time_hours" >= 0),
	CONSTRAINT "pro_booking_horizon_pos" CHECK ("pro_booking_settings"."horizon_days" between 1 and 90)
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bookings" ADD CONSTRAINT "bookings_pro_id_pro_profiles_id_fk" FOREIGN KEY ("pro_id") REFERENCES "public"."pro_profiles"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bookings" ADD CONSTRAINT "bookings_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pro_availability" ADD CONSTRAINT "pro_availability_pro_id_pro_profiles_id_fk" FOREIGN KEY ("pro_id") REFERENCES "public"."pro_profiles"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "pro_booking_settings" ADD CONSTRAINT "pro_booking_settings_pro_id_pro_profiles_id_fk" FOREIGN KEY ("pro_id") REFERENCES "public"."pro_profiles"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bookings_pro" ON "bookings" USING btree ("pro_id","start_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bookings_customer" ON "bookings" USING btree ("customer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bookings_pro_slot_active" ON "bookings" USING btree ("pro_id","start_at") WHERE status in ('requested','confirmed');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "pro_availability_pro" ON "pro_availability" USING btree ("pro_id");