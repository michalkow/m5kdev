CREATE TABLE "app"."billing_test_plan_assignments" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone,
	"organization_id" text NOT NULL,
	"environment" text NOT NULL,
	"test_plan_name" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."billing_test_plan_assignments" ADD CONSTRAINT "billing_test_plan_assignments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "billing_test_plan_organization_environment_unique" ON "app"."billing_test_plan_assignments" USING btree ("organization_id","environment");