import type {Pool,PoolClient} from 'pg';

// Use the catalog's existing decimal-level index and require a recorded number.
export async function catalogReadiness(db:Pool|PoolClient){
  const result=await db.query<{level:number}>(`SELECT (step / 2.0)::float8 AS level
    FROM generate_series(1,12) AS step
    WHERE NOT EXISTS (SELECT FROM stories WHERE NOT archived AND (content->>'storyLevel')::numeric=step / 2.0
      AND jsonb_typeof(content->'storyLevel')='number')
    ORDER BY step`);
  const missing=result.rows.map(row=>row.level);
  return {ready:missing.length===0,total:12,missing};
}
