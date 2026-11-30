CREATE TABLE catalog_generation_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  concurrency integer NOT NULL DEFAULT 1 CHECK (concurrency BETWEEN 1 AND 12)
);
INSERT INTO catalog_generation_settings (id) VALUES (1);
GRANT SELECT, UPDATE (concurrency) ON catalog_generation_settings TO dudian_catalog_writer;
