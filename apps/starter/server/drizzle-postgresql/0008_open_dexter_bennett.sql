ALTER TABLE "app"."ai_usage" ADD COLUMN "operation_id" text;--> statement-breakpoint
ALTER TABLE "app"."ai_usage" ADD COLUMN "execution_id" text;--> statement-breakpoint
ALTER TABLE "app"."ai_usage" ADD COLUMN "scope" text;--> statement-breakpoint
ALTER TABLE "app"."ai_usage" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "app"."ai_usage" ADD COLUMN "generation_id" text;--> statement-breakpoint
ALTER TABLE "app"."ai_usage" ADD COLUMN "reported_model" text;--> statement-breakpoint
ALTER TABLE "app"."ai_usage" ADD COLUMN "reported_provider" text;