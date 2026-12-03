CREATE TABLE story_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL DEFAULT current_setting('dudian.account_id')::uuid REFERENCES accounts(id) ON DELETE CASCADE,
  level_step smallint NOT NULL CHECK (level_step BETWEEN 0 AND 60),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id,level_step)
);
ALTER TABLE story_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_requests ON story_requests TO dudian_learner USING (account_id=current_setting('dudian.account_id')::uuid);
GRANT SELECT, INSERT(level_step) ON story_requests TO dudian_learner;
