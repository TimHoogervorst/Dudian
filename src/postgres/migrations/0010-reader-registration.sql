CREATE TABLE reader_registration (
  id integer PRIMARY KEY CHECK (id = 1),
  enabled boolean NOT NULL
);
INSERT INTO reader_registration VALUES (1, true);
ALTER TABLE accounts ALTER COLUMN password_hash DROP NOT NULL;
CREATE TABLE password_setup (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
