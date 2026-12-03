ALTER TABLE accounts ADD COLUMN email text;
CREATE UNIQUE INDEX accounts_email ON accounts (lower(email));
