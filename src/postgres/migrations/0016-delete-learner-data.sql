-- Account-owned rows share the lifetime of the learner. Keep the existing
-- foreign keys between practice sets, reviews, sessions and showings.
DO $$
DECLARE
  fk record;
BEGIN
  FOR fk IN
    SELECT conrelid::regclass AS relation, conname
    FROM pg_constraint
    WHERE contype='f' AND confrelid='accounts'::regclass
      AND connamespace=current_schema()::regnamespace AND confdeltype='a'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I,
      ADD CONSTRAINT %I FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE',
      fk.relation,fk.conname,fk.conname);
  END LOOP;
END $$;
