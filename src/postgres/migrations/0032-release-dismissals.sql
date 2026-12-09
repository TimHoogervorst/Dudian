CREATE TABLE release_dismissals (
  version text NOT NULL,
  account_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
  guest_ip inet,
  CHECK (num_nonnulls(account_id, guest_ip) = 1),
  UNIQUE NULLS NOT DISTINCT (version, account_id, guest_ip)
);
