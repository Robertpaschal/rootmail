-- Clients inside a platform's own sending account. Additive only: every column is
-- nullable or has a default, so the previous release keeps working on this schema.
-- A null identity_account means the domain is set up in Rootmail's account, which
-- is where every existing client is.
ALTER TABLE "org_sending_providers" ADD COLUMN IF NOT EXISTS "account_key" text;
--> statement-breakpoint
ALTER TABLE "org_sending_providers" ADD COLUMN IF NOT EXISTS "provider_sandbox" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "org_sending_providers" ADD COLUMN IF NOT EXISTS "missing_permissions" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "sub_tenants" ADD COLUMN IF NOT EXISTS "identity_account" text;
--> statement-breakpoint
ALTER TABLE "sub_tenants" ADD COLUMN IF NOT EXISTS "provider_dns" jsonb;
--> statement-breakpoint
ALTER TABLE "sub_tenants" ADD COLUMN IF NOT EXISTS "ses_tenant_name" text;
--> statement-breakpoint
ALTER TABLE "sub_tenants" ADD COLUMN IF NOT EXISTS "ses_tenant_arn" text;
--> statement-breakpoint
ALTER TABLE "sub_tenants" ADD COLUMN IF NOT EXISTS "ses_tenant_identities" jsonb;
--> statement-breakpoint
ALTER TABLE "sub_tenants" ADD COLUMN IF NOT EXISTS "reputation_source" text;
