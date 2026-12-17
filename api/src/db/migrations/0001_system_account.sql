-- The single system account. Top-ups move money from here into wallets,
-- so it is the only account allowed to go negative.
INSERT INTO accounts (id, kind, balance_kobo)
VALUES ('00000000-0000-0000-0000-000000000001', 'system', 0)
ON CONFLICT (id) DO NOTHING;
