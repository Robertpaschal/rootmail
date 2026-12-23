-- Data fix, 23 Dec 2026: give back the beta seat held by the founder's own
-- test account.
--
-- The automatic beta code bti_c7rnxm4fpkumxmmu43r8hnj1 (minted 30 Oct 2026)
-- was redeemed by an account the founder confirmed is his own. Revoking the
-- code stops it counting against the 8 automatic seats (see
-- autoAdmitRemaining); it does not touch the account, which keeps its beta
-- access through organizations.is_beta. The code row stays for history.
--
-- A no-op on every database that does not hold that row.
UPDATE "beta_invites"
SET "revoked_at" = now()
WHERE "id" = 'bti_c7rnxm4fpkumxmmu43r8hnj1'
  AND "revoked_at" IS NULL;
