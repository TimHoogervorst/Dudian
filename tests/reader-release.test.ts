import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {testPool} from './postgres-fixture.ts';
import {createBackend} from '../src/backend.ts';
import {createApp} from '../src/server.ts';
import {initializeDatabase} from '../src/postgres/database.ts';

test('release dismissals follow accounts across IPs and guests across browsers for one version',async t=>{
  const pool=await testPool();
  const backend=await createBackend(pool);
  t.after(()=>backend.close());
  const url='/api/release-dismissal';
  const firstIp='192.0.2.1',secondIp='192.0.2.2';
  const headers=(ip:string,cookie='')=>({'x-reader-client-ip':ip,cookie});
  const status=async(ip:string,cookie='')=>{
    const response=await backend.inject({url,headers:headers(ip,cookie)});
    assert.equal(response.statusCode,200);
    return response.json();
  };
  const {version,dismissed}=await status(firstIp);
  assert.equal(dismissed,false);
  const close=(ip:string,cookie='',shown=version)=>backend.inject({method:'POST',url,
    headers:headers(ip,cookie),payload:{version:shown}});
  await pool.query('INSERT INTO release_dismissals(version,guest_ip) VALUES($1,$2)',['0.1.0',firstIp]);
  assert.equal((await close(firstIp,'','0.1.0')).statusCode,409);
  assert.equal((await status(firstIp)).dismissed,false);
  for(const response of await Promise.all([close(firstIp),close(firstIp)]))assert.equal(response.statusCode,200);
  assert.equal((await status(firstIp,'another=browser')).dismissed,true);
  assert.equal((await status(secondIp)).dismissed,false);
  for(const username of ['Alice','Bo']){
    const registration=await backend.inject({method:'POST',url:'/api/register',
      payload:{username,email:username+'@example.com',password:'example-password'}});
    const {name,value}=registration.cookies[0];
    const cookie=name+'='+value;
    assert.equal((await status(firstIp,cookie)).dismissed,false);
    assert.equal((await close(firstIp,cookie)).statusCode,200);
    assert.equal((await status(secondIp,cookie)).dismissed,true);
    assert.equal((await status(secondIp)).dismissed,false);
  }
});

test('version-nine bookmarks and sessions survive a failed migration and concurrent retry',async t=>{
  const pool=await testPool();
  const web=await createApp(pool);
  web.listen(0,'127.0.0.1');await once(web,'listening');
  t.after(()=>web.close());
  const address=web.address();assert(address&&typeof address==='object');
  const base='http://127.0.0.1:'+address.port;
  const post=(path:string,data:unknown,cookie='')=>fetch(base+path,{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(data)});
  const story='/api/stories/tea-shop';
  const cookies=[];
  for(const [username,paragraph] of [['Alice',1],['Bo',0]] as const){
    const response=await post('/api/register',{username,email:username+'@example.com',password:'example-password'});
    assert.equal(response.status,200);
    const cookie=response.headers.get('set-cookie')!.split(';')[0];cookies.push(cookie);
    assert.equal((await post(story+'/position',{chapter:0,paragraph},cookie)).status,200);
  }
  await pool.query(`DROP TABLE story_exceptions, reading_versions,story_plans,story_versions,story_drafts; DROP FUNCTION bump_draft_revision();
    ALTER TABLE stories DROP COLUMN publication,DROP COLUMN archived;
    ALTER TABLE catalog_jobs ADD FOREIGN KEY (story_id) REFERENCES stories(id);
    DROP FUNCTION catalog_job_event() CASCADE; ALTER TABLE catalog_jobs DROP COLUMN batch_id, DROP COLUMN timeline, DROP COLUMN detail, DROP COLUMN pending_light;
    DROP FUNCTION mark_story_participation() CASCADE; DROP TABLE feedback_settings,reader_feedback,story_activity;
    DROP VIEW pending_accounts; DROP TABLE artwork_credentials,backup_settings,backup_runtime;
    DROP FUNCTION next_backup(text[],text,timestamptz); ALTER TABLE art_settings ADD COLUMN key text;
    DROP TABLE release_dismissals,reader_visits,reader_registration,password_setup,catalog_generation_settings,story_requests;
    ALTER TABLE accounts DROP COLUMN email, ALTER COLUMN password_hash SET NOT NULL;
    ALTER TABLE reading_intervals DROP COLUMN action_key;
    ALTER TABLE reader_preferences DROP COLUMN tutorial;
    ALTER TABLE reader_preferences DROP COLUMN sync_owner, DROP COLUMN sync_revision, DROP COLUMN sync_resets, DROP COLUMN appearance, DROP COLUMN placement, DROP COLUMN placement_milestone, DROP COLUMN scoring, DROP COLUMN pinyin_scope, DROP COLUMN library_guide_seen, DROP COLUMN dictionary_guide_seen, DROP COLUMN progression_guide_seen;
    ALTER TABLE opened_stories DROP COLUMN scoring;
    ALTER TABLE practice_sets DROP COLUMN scoring;
    ALTER TABLE story_art DROP COLUMN dark_image, DROP COLUMN dark_job, DROP COLUMN dark_error, DROP COLUMN light_job;
    ALTER TABLE story_completions DROP COLUMN quiz_result, DROP COLUMN current_reading CASCADE, DROP COLUMN reset_at;
    ALTER TABLE chapter_completions DROP COLUMN current_reading CASCADE;
    ALTER TABLE word_actions DROP COLUMN current_reading;
    DROP TRIGGER chapter_progress_changed ON chapter_completions;
    DROP TRIGGER answer_recorded ON quiz_attempts;
    DROP TRIGGER answer_removed ON quiz_attempts;
    CREATE TRIGGER opened_changed AFTER INSERT OR DELETE ON opened_stories FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
    CREATE TRIGGER position_created AFTER INSERT OR DELETE ON positions FOR EACH ROW EXECUTE FUNCTION learner_fit_changed();
    ALTER TABLE reading_strength DROP COLUMN estimated;
    DELETE FROM dudian_schema_versions WHERE version>=10;
    CREATE TABLE password_setup(conflict integer)`);
  const sessions=()=>pool.query('SELECT token_hash,expires_at FROM sessions ORDER BY token_hash').then(r=>r.rows);
  const original=await sessions();
  await assert.rejects(initializeDatabase(pool),/already exists/);
  assert.equal((await pool.query("SELECT to_regclass('reader_registration') AS settings")).rows[0].settings,null);
  assert.equal((await pool.query('SELECT max(version) AS v FROM dudian_schema_versions')).rows[0].v,9);
  await pool.query('DROP TABLE password_setup');
  await Promise.all([initializeDatabase(pool),initializeDatabase(pool)]);
  assert.deepEqual(await sessions(),original);
  const position=async(cookie:string)=>(await (await fetch(base+story,{headers:{cookie}})).json()).position;
  assert.deepEqual(await position(cookies[0]),{chapter:0,paragraph:1});
  assert.deepEqual(await position(cookies[1]),{chapter:0,paragraph:0});
  assert.equal((await post(story+'/position',{chapter:1,paragraph:0},cookies[1])).status,200);
  assert.deepEqual(await position(cookies[0]),{chapter:0,paragraph:1});
  assert.deepEqual((await pool.query('SELECT DISTINCT appearance FROM reader_preferences')).rows,[{appearance:'light'}]);
  const legacy=await post('/api/login',{username:'Alice',password:'example-password'});
  assert.equal(legacy.status,200);
  await pool.query('INSERT INTO dudian_schema_versions VALUES(39)');
  await assert.rejects(initializeDatabase(pool),/39 exceeds supported version 38/);
});

test('the backend limits a client before account, page and admin checks',async t=>{
  const pool=await testPool();
  const backend=await createBackend(pool);
  t.after(()=>backend.close());
  for(let n=0;n<1200;n++){
    assert.equal((await backend.inject('/unknown')).statusCode,404);
  }
  for(const path of ['/api/account','/login','/internal/admin/account']){
    const denied=await backend.inject(path);
    assert.equal(denied.statusCode,429);
    assert.ok(Number(denied.headers['retry-after'])>0);
  }
  const other=await backend.inject({url:'/api/account',headers:{'x-reader-client-ip':'192.0.2.2'}});
  assert.equal(other.statusCode,401);
});

test('all signed-out operations have independent per-IP windows and logout clears an expired cookie',async t=>{
  const pool=await testPool();
  let now=1000;
  const backend=await createBackend(pool,undefined,()=>now);
  t.after(()=>backend.close());
  const hit=(method:'GET'|'POST',url:string,ip='127.0.0.1')=>backend.inject({
    method,url,headers:{'x-reader-client-ip':ip},...(method==='POST'?{payload:{}}:{})
  });
  for(const [method,path,count] of [
    ['GET','session',120],['GET','registration',120],['GET','reader-count',120],
    ['POST','login',20],['POST','register',10],['POST','logout',60],
    ['POST','setup',10],['POST','setup-info',20]
  ] as const){
    const url='/api/'+path;
    for(let n=0;n<count;n++)assert.notEqual((await hit(method,url)).statusCode,429);
    const denied=await hit(method,url);
    assert.equal(denied.statusCode,429);
    assert.equal(Number(denied.headers['retry-after']),60);
    assert.notEqual((await hit(method,url,'127.0.0.2')).statusCode,429);
  }
  now+=60000;
  assert.equal((await hit('GET','/api/session')).statusCode,200);
  const login=await backend.inject({method:'POST',url:'/api/register',payload:{username:'Grace',email:'grace@example.com',password:'test-password'}});
  const cookie=String(login.headers['set-cookie']).split(';')[0];
  await pool.query("UPDATE sessions SET expires_at=now()-interval '1 second'");
  for(const [method,url] of [['GET','/api/stories/tea-shop'],['POST','/api/stories/tea-shop/position']] as const){
    const denied=await backend.inject({method,url,headers:{cookie}});
    assert.equal(denied.statusCode,401);
  }
  const logout=await backend.inject({method:'POST',url:'/api/logout',headers:{cookie}});
  assert.equal(logout.statusCode,200);
  assert.match(String(logout.headers['set-cookie']),/Max-Age=0/);
});
