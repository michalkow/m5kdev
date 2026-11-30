ALTER TABLE "app"."support_usage" DROP CONSTRAINT "support_usage_work_id_support_work_id_fk";
--> statement-breakpoint
ALTER TABLE "app"."support_usage" DROP CONSTRAINT "support_usage_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "app"."support_usage" ALTER COLUMN "work_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."support_usage" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."support_usage" ADD CONSTRAINT "support_usage_work_id_support_work_id_fk" FOREIGN KEY ("work_id") REFERENCES "app"."support_work"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_usage" ADD CONSTRAINT "support_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."users"("id") ON DELETE set null ON UPDATE no action;