CREATE TABLE IF NOT EXISTS "saved_pros" (
	"user_id" uuid NOT NULL,
	"pro_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "saved_pros" ADD CONSTRAINT "saved_pros_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "saved_pros" ADD CONSTRAINT "saved_pros_pro_id_pro_profiles_id_fk" FOREIGN KEY ("pro_id") REFERENCES "public"."pro_profiles"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "saved_pros_pk" ON "saved_pros" USING btree ("user_id","pro_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_pros_user" ON "saved_pros" USING btree ("user_id","created_at");