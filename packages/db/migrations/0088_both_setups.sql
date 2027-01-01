-- One account can send through its own provider and through Rootmail's setup at
-- once. 'own' keeps what every row does today.
ALTER TABLE "sub_tenants" ADD COLUMN IF NOT EXISTS "sends_through" text DEFAULT 'own' NOT NULL;--> statement-breakpoint
ALTER TABLE "sender_identities" ADD COLUMN IF NOT EXISTS "sends_through" text DEFAULT 'own' NOT NULL;--> statement-breakpoint
ALTER TABLE "transactional_daily_usage" ADD COLUMN IF NOT EXISTS "sent_rootmail" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "marketing_daily_usage" ADD COLUMN IF NOT EXISTS "sent_rootmail" integer DEFAULT 0 NOT NULL;
