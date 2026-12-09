ALTER TABLE reading_strength ADD COLUMN estimated boolean NOT NULL DEFAULT false
  CHECK (NOT estimated OR kind='word');
