CREATE TABLE "app"."ai_allowance_overrides" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"organization_id" text,
	"monthly_usd" double precision,
	CONSTRAINT "ai_allowance_overrides_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "ai_allowance_overrides_organization_id_unique" UNIQUE("organization_id"),
	CONSTRAINT "ai_allowance_one_subject" CHECK (num_nonnulls("app"."ai_allowance_overrides"."user_id","app"."ai_allowance_overrides"."organization_id")=1),
	CONSTRAINT "ai_allowance_nonnegative" CHECK ("app"."ai_allowance_overrides"."monthly_usd" >= 0)
);
--> statement-breakpoint
ALTER TABLE "app"."ai_allowance_overrides" ADD CONSTRAINT "ai_allowance_overrides_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_allowance_overrides" ADD CONSTRAINT "ai_allowance_overrides_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_user_month" ON "app"."ai_usage" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_org_month" ON "app"."ai_usage" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_scope_month" ON "app"."ai_usage" USING btree ("scope","created_at");