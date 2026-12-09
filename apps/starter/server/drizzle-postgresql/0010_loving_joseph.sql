CREATE TABLE "app"."support_guests" (
	"id" text PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"product" text NOT NULL,
	"experience_id" text NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"external_id" text,
	"locale" text DEFAULT 'en' NOT NULL,
	"client_hash" text NOT NULL,
	"request_window_at" timestamp with time zone NOT NULL,
	"request_count" integer DEFAULT 0 NOT NULL,
	"lifecycle_version" integer DEFAULT 0 NOT NULL,
	"revoked_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."support_cases" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."support_feedback" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."support_reads" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."support_work" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."support_attachments" ADD COLUMN "guest_id" text;--> statement-breakpoint
ALTER TABLE "app"."support_cases" ADD COLUMN "guest_id" text;--> statement-breakpoint
ALTER TABLE "app"."support_cases" ADD COLUMN "requester_name" text;--> statement-breakpoint
ALTER TABLE "app"."support_cases" ADD COLUMN "requester_email" text;--> statement-breakpoint
ALTER TABLE "app"."support_cases" ADD COLUMN "initiator_guest_id" text;--> statement-breakpoint
ALTER TABLE "app"."support_events" ADD COLUMN "actor_guest_id" text;--> statement-breakpoint
ALTER TABLE "app"."support_feedback" ADD COLUMN "guest_id" text;--> statement-breakpoint
ALTER TABLE "app"."support_messages" ADD COLUMN "author_guest_id" text;--> statement-breakpoint
ALTER TABLE "app"."support_reads" ADD COLUMN "guest_id" text;--> statement-breakpoint
ALTER TABLE "app"."support_usage" ADD COLUMN "guest_id" text;--> statement-breakpoint
ALTER TABLE "app"."support_work" ADD COLUMN "guest_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "support_guests_token" ON "app"."support_guests" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "support_guests_intake" ON "app"."support_guests" USING btree ("created_at","client_hash");--> statement-breakpoint
CREATE INDEX "support_guests_expiry" ON "app"."support_guests" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "app"."support_attachments" ADD CONSTRAINT "support_attachments_guest_id_support_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "app"."support_guests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_cases" ADD CONSTRAINT "support_cases_guest_id_support_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "app"."support_guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_cases" ADD CONSTRAINT "support_cases_initiator_guest_id_support_guests_id_fk" FOREIGN KEY ("initiator_guest_id") REFERENCES "app"."support_guests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_events" ADD CONSTRAINT "support_events_actor_guest_id_support_guests_id_fk" FOREIGN KEY ("actor_guest_id") REFERENCES "app"."support_guests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_feedback" ADD CONSTRAINT "support_feedback_guest_id_support_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "app"."support_guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_messages" ADD CONSTRAINT "support_messages_author_guest_id_support_guests_id_fk" FOREIGN KEY ("author_guest_id") REFERENCES "app"."support_guests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_reads" ADD CONSTRAINT "support_reads_guest_id_support_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "app"."support_guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_usage" ADD CONSTRAINT "support_usage_guest_id_support_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "app"."support_guests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."support_work" ADD CONSTRAINT "support_work_guest_id_support_guests_id_fk" FOREIGN KEY ("guest_id") REFERENCES "app"."support_guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "support_cases_guest_request" ON "app"."support_cases" USING btree ("initiator_guest_id","client_id");--> statement-breakpoint
CREATE INDEX "support_cases_guest" ON "app"."support_cases" USING btree ("guest_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "support_messages_guest_request" ON "app"."support_messages" USING btree ("case_id","author_guest_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "support_reads_guest" ON "app"."support_reads" USING btree ("case_id","guest_id");--> statement-breakpoint
ALTER TABLE "app"."support_cases" ADD CONSTRAINT "support_cases_one_requester" CHECK (("app"."support_cases"."user_id" is null) <> ("app"."support_cases"."guest_id" is null));