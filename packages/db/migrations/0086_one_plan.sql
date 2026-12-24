-- One plan with one price list (packages/core/src/pricing.ts). Additive only:
-- new columns, nullable or with a default, so the code already running keeps
-- working and every existing row reads as Free, exactly as before.
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "billing_route" text DEFAULT 'rootmail' NOT NULL;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "spending_limit_cents" integer;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "paid_since" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "past_due_since" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "past_due_notices" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "current_period_end" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "pending_order" jsonb;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "price_version" text;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "billing_provider" text;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "billing_customer_id" text;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "billing_subscription_id" text;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "billed_clients" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "usage_records" ADD COLUMN IF NOT EXISTS "emails_included" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "usage_records" ADD COLUMN IF NOT EXISTS "extra_billed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "limit_overrides" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "sub_tenants" ADD COLUMN IF NOT EXISTS "plan_paused_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN IF NOT EXISTS "plan_paused_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "custom_plans" ADD COLUMN IF NOT EXISTS "people" integer DEFAULT -1 NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "organizations_billing_subscription_idx" ON "organizations" ("billing_subscription_id");
