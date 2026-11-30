import {assignStoryLevel,prepareCover,vocabularyCounts} from '../catalog-metadata.ts';
import {readFileSync} from 'node:fs';
import {seedStory} from '../seed.ts';
import { readFile, readdir } from 'node:fs/promises';
import { Pool, type PoolClient } from 'pg';

export function database() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString && !process.env.PGHOST) throw Error('Set DATABASE_URL or PGHOST to the Dudian PostgreSQL database.');
  return new Pool({connectionString,...(process.env.READER_PASSWORD_FILE?{password:readFileSync(process.env.READER_PASSWORD_FILE,'utf8').trim()}:{})});
}

export async function transaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function initializeDatabase(pool: Pool) {
  const directory = new URL('./migrations/',import.meta.url);
  const migrations = (await readdir(directory)).sort();
  migrations.forEach((name,index)=>{
    if (!name.startsWith(String(index+10).padStart(4,'0')+'-') || !name.endsWith('.sql'))
      throw Error('Invalid migration sequence at '+name);
  });
  const latest=9+migrations.length;
  const client=await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock(128014,1)');
    await client.query('BEGIN');
    await client.query('CREATE TABLE IF NOT EXISTS dudian_schema_versions (version integer PRIMARY KEY)');
    const version = await client.query('SELECT max(version) AS version FROM dudian_schema_versions');
    const current=version.rows[0].version;
    if(current>latest)throw Error('Installed schema version '+current+' exceeds supported version '+latest);
    if(current===null || current<9){
      await upgradeToNine(client,current);
    }
    await client.query('COMMIT');
    for(let version=Math.max(current??0,9)+1;version<=latest;version++){
      const sql=await readFile(new URL(migrations[version-10],directory),'utf8');
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO dudian_schema_versions VALUES ($1)',[version]);
      await client.query('COMMIT');
    }
  } catch(error){
    await client.query('ROLLBACK');
    throw error;
  } finally {
    try { await client.query('SELECT pg_advisory_unlock(128014,1)'); }
    finally { client.release(); }
  }
}

async function upgradeToNine(client:PoolClient,current:number|null){
    const sql=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
    if(current!==8){
      if(current!==7)await upgradeToSeven(client,current,sql);
      await client.query(`ALTER TABLE reader_preferences DROP CONSTRAINT reader_preferences_avatar_check,
      ADD COLUMN avatar_earned integer NOT NULL DEFAULT 0, ADD COLUMN avatar_seen integer,
      ADD COLUMN avatar_cursor bigint NOT NULL DEFAULT 0;
      UPDATE reader_preferences p SET avatar_cursor=coalesce((SELECT max(rowid) FROM score_changes s WHERE s.account_id=p.account_id),0);
      INSERT INTO dudian_schema_versions VALUES (8)`);
    }
    await client.query(`CREATE TABLE practice_showings (
      account_id uuid NOT NULL DEFAULT current_setting('dudian.account_id')::uuid,
      set_id text NOT NULL, text text NOT NULL, local_day date NOT NULL,
      PRIMARY KEY (account_id,set_id,text),
      FOREIGN KEY (account_id,set_id) REFERENCES practice_sets(account_id,id) ON DELETE CASCADE
    );
    CREATE INDEX practice_showings_day ON practice_showings(account_id,local_day,text);
    ALTER TABLE practice_showings ENABLE ROW LEVEL SECURITY;
    CREATE POLICY own_rows ON practice_showings TO dudian_learner USING (account_id=current_setting('dudian.account_id')::uuid);
    GRANT SELECT,INSERT ON practice_showings TO dudian_learner;
    INSERT INTO dudian_schema_versions VALUES (9)`);
}

async function upgradeToSeven(client:PoolClient,current:number|null,sql:string) {
    if(current!==6)await upgradeToSix(client,current,sql);
    await client.query(`ALTER TABLE reader_preferences ADD COLUMN avatar text NOT NULL DEFAULT 'baobao' CHECK (avatar IN ('baobao','tangyuan'));
      ALTER TABLE story_completions ADD COLUMN local_day date, ADD COLUMN morning boolean, ADD COLUMN badges jsonb;
      ALTER TABLE practice_sets ADD COLUMN badges jsonb;`);
    await client.query('INSERT INTO dudian_schema_versions VALUES (7)');
}

async function upgradeToSix(client:PoolClient,current:number|null,sql:string) {
    if(current!==5)await upgradeToFive(client,current,sql);
    await client.query('LOCK TABLE stories IN SHARE ROW EXCLUSIVE MODE');
    const missing=await client.query("SELECT id,content FROM stories WHERE content->>'storyLevel' IS NULL FOR UPDATE");
    for(const {id,content} of missing.rows){
      assignStoryLevel(content);
      await client.query("UPDATE stories SET content=jsonb_set(content,'{storyLevel}',$2::jsonb) WHERE id=$1",[id,content.storyLevel]);
    }
    await client.query(await readFile(new URL('./story-fit.sql',import.meta.url),'utf8'));
    await client.query('INSERT INTO dudian_schema_versions VALUES (6)');
}

async function upgradeToFive(client:PoolClient,current:number|null,sql:string){
    if(current!==4){
      if(current!==null && ![1,2,3].includes(current))throw Error('Unsupported Dudian schema version.');
      if(current===null){
        await client.query(sql);
        await client.query('INSERT INTO dudian_schema_versions VALUES (1)');
      }
      if(current===null||current===1)await addCatalogJobs(client);
      if(current!==3){
        await client.query('ALTER TABLE catalog_jobs ADD COLUMN checkpoint jsonb, ADD COLUMN fallbacks jsonb');
        await client.query('INSERT INTO dudian_schema_versions VALUES (3)');
      }
      await client.query('INSERT INTO stories VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [seedStory.id,seedStory.title,JSON.stringify(seedStory),Date.now()]);
      await client.query('INSERT INTO dudian_schema_versions VALUES (4)');
    }
    await client.query(await readFile(new URL('./reader-access.sql',import.meta.url),'utf8'));
    const legacy=await client.query(`SELECT s.content,l.counts FROM stories s LEFT JOIN story_levels l ON l.id=s.id
      WHERE (s.content ? 'cover' AND s.content#>'{cover,tokens}' IS NULL)
         OR (s.content->>'targetBand' IS NULL AND l.counts IS NULL) FOR UPDATE OF s`);
    for(const {content:story,counts} of legacy.rows){
      if(story.cover && !story.cover.tokens){
        prepareCover(story);
        await client.query("UPDATE stories SET content=jsonb_set(content,'{cover,tokens}',$1) WHERE id=$2",[JSON.stringify(story.cover.tokens),story.id]);
      }
      if(story.targetBand==null && counts==null)
        await client.query('INSERT INTO story_levels(id,counts) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET counts=excluded.counts',
          [story.id,JSON.stringify(vocabularyCounts(story))]);
    }
    await client.query('INSERT INTO dudian_schema_versions VALUES (5)');
}

async function addCatalogJobs(client:PoolClient) {
  await client.query('ALTER TABLE score_tracking ADD COLUMN last_milestone_practice bigint');
  await client.query(`CREATE TABLE catalog_jobs (
    id uuid PRIMARY KEY, request jsonb NOT NULL, stage text NOT NULL DEFAULT 'queued',
    created_at timestamptz NOT NULL DEFAULT now(), story_id text REFERENCES stories(id), error text
  )`);
  await client.query("INSERT INTO art_settings(id,enabled,key) VALUES(1,1,'') ON CONFLICT DO NOTHING");
  await client.query("INSERT INTO art_provider VALUES(1,'subscription') ON CONFLICT DO NOTHING");
  await client.query("INSERT INTO cover_models VALUES(1,'gpt-image-2.5-sunburst','') ON CONFLICT DO NOTHING");
  await client.query('INSERT INTO dudian_schema_versions VALUES (2)');
}
