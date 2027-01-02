-- What every held account sent through Rootmail's setup, by hour, for the limit
-- they share over any 24 hours.
CREATE TABLE IF NOT EXISTS "rootmail_route_hours" (
  "hour" timestamp with time zone PRIMARY KEY NOT NULL,
  "sent" integer DEFAULT 0 NOT NULL
);
