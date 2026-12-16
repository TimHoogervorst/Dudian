import {loadVersion} from '../src/admin/versions.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {testStore} from './postgres-fixture.ts';
import {createAdmin} from '../src/admin/server.ts';
import {createApp} from '../src/server.ts';
import {insights} from '../src/admin/insights.ts';
import {initializeDatabase} from '../src/postgres/database.ts';
import {catalogPlan,catalogWorker} from '../src/admin/jobs.ts';
import {regenerateQuestions} from '../src/admin/stories.ts';
import {enqueueBatch,enqueueAction,jobHistory} from '../src/admin/job-history.ts';

test('admin deletion removes one learner, their sessions and dependent practice data',async t=>{
  const learner=await testStore(),pool=learner.db.pool,other=await testStore(pool);
  const reader=await createApp(pool),admin=await createAdmin(pool,'operator','test-password');
  for(const server of [reader,admin]){
    server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  }
  const base=(server:typeof reader)=>'http://127.0.0.1:'+(server.address() as {port:number}).port;
  const post=(path:string,input:unknown,token='')=>fetch(base(admin)+path,{method:'POST',
    headers:{Authorization:'Bearer '+token},body:JSON.stringify(input)});
  const {token}=await (await post('/api/login',{username:'operator',password:'test-password'})).json();
  const users=await (await fetch(base(admin)+'/api/users',{headers:{Authorization:'Bearer '+token}})).json();
  const target=users.find((u:{id:string})=>u.id===learner.db.accountId);
  for(const {db} of [learner,other]){
    await db.prepare("INSERT INTO reading_strength(kind,text,score) VALUES('character','水',6)").run();
    await db.prepare("INSERT INTO flashcard_sessions(id,kind,deck) VALUES('one','word','[]')").run();
    await db.prepare("INSERT INTO practice_sets(id,request,exercises,excluded) VALUES('one','{}','[]','[]')").run();
    await db.prepare("INSERT INTO practice_showings(set_id,text,local_day) VALUES('one','水',current_date)").run();
    await db.prepare("INSERT INTO flashcard_reviews(session_id,card_index,kind,text,grade,graded_at,points) VALUES('one',0,'character','水','good',0,1)").run();
  }
  const remove='/api/users/delete';
  assert.equal((await post(remove,target)).status,401);
  assert.equal((await post(remove,{...target,id:other.db.accountId},token)).status,404);
  assert.equal((await post(remove,target,token)).status,200);
  const tables=await pool.query(`SELECT table_name FROM information_schema.columns
    WHERE table_schema=current_schema() AND column_name='account_id'`);
  for(const {table_name} of tables.rows){
    assert.equal((await pool.query('SELECT FROM '+table_name+' WHERE account_id=$1',[target.id])).rowCount,0,table_name);
  }
  assert.equal((await learner.fetch(base(reader)+'/api/reading-progress')).status,401);
  assert.equal((await other.fetch(base(reader)+'/api/reading-progress')).status,200);
  assert.equal((await other.db.prepare('SELECT count(*) AS n FROM practice_showings').get())!.n,1);
  assert.ok(await other.story('tea-shop'));
  const replacement=randomUUID();
  await pool.query('INSERT INTO accounts(id,username) VALUES($1,$2)',[replacement,target.username]);
  await pool.query("INSERT INTO password_setup VALUES($1,'unused',now()+interval '1 day')",[replacement]);
  assert.equal((await post(remove,target,token)).status,404);
  assert.equal((await post(remove,{id:replacement,username:target.username},token)).status,200);
  assert.equal((await pool.query('SELECT FROM password_setup WHERE account_id=$1',[replacement])).rowCount,0);
});

test('population counts, score denominators and personal catalog coverage',async()=>{
  const first=await testStore(),pool=first.db.pool,second=await testStore(pool);
  const now=Date.now();
  for(const s of [first,second]){
    await s.db.prepare("INSERT INTO reading_advances(story_id,chapter,at) VALUES('tea-shop',0,$1)").run(now);
    await s.db.prepare("INSERT INTO reading_strength(kind,text,score) VALUES('character','你',$1)").run(s===first?2:4);
  }
  await testStore(pool);
  await first.saveStory({id:'sample',title:'You',difficulty:'easy',targetBand:1,preview:{characters:[{text:'你'}],review:[]},chapters:[]});
  await first.db.prepare("INSERT INTO story_completions(story_id,at) VALUES('sample',0)").run();
  const result=await insights(pool,now);
  assert.equal(result.all.count,3);assert.equal(result.active.count,2);assert.equal(result.active.levels[0],2);
  const char=result.characters.find(c=>c.text==='你')!;
  assert.equal(char.scored,2);assert.equal(char.average,3);assert.equal(char.stories,1);
  const suggested=result.suggestions.find(s=>s.character==='你')!;
  assert.deepEqual([suggested.total,suggested.review,suggested.first],[1,1,0]);
  assert.equal((await insights(pool,now+31*86400000)).active.count,0);
});

test('private manual generation waits for publication and preserves reader isolation',async t=>{
  const store=await testStore(),pool=store.db.pool;
  await pool.query('UPDATE art_settings SET enabled=0');
  const reader=await createApp(pool);
  const sentence=['你:1','。'];
  const draft={title:'People',teaser:sentence,chapters:[{title:'People',paragraphs:Array.from({length:4},()=>[sentence]),translations:Array(4).fill('It is you.')}]};
  const bilingual=(word:string,en:string)=>({zh:[word],en});
  const question={prompt:bilingual('你','You?'),choices:[bilingual('你','You'),bilingual('我','Me'),bilingual('是','Yes')],correct:0,paragraph:0,token:0,word:'你',characters:['你']};
  let failWriting=false;
  const admin=await createAdmin(pool,'operator','test-password',async prompt=>{
    if(prompt.startsWith('Plan the requested')&&!failWriting)return JSON.stringify({plan:'People'});
    if(prompt.includes('Assess publication readiness'))return JSON.stringify({findings:[]});
    if(failWriting)throw Error('Writer unavailable');
    return JSON.stringify(prompt.startsWith('Write a chapter comprehension')?{questions:[question]}:draft);
  });
  for(const server of [reader,admin]){server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());}
  const base=(server:typeof reader)=>'http://127.0.0.1:'+(server.address() as {port:number}).port;
  assert.equal((await store.fetch(base(reader)+'/api/generate-story',{method:'POST',body:'{}'})).status,404);
  assert.equal((await store.fetch(base(reader)+'/api/insights')).status,404);
  assert.equal((await store.fetch(base(admin)+'/api/users')).status,401);
  const post=(path:string,input:unknown,token='')=>fetch(base(admin)+path,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(input)});
  const {token}=await (await post('/api/login',{username:'operator',password:'test-password'})).json();
  const request={id:randomUUID(),character:'好',band:1,difficulty:'easy',chapterCount:1,type:'book'};
  assert.equal((await post('/api/jobs',request,token)).status,202);
  assert.equal((await post('/api/jobs',request,token)).status,202);
  assert.equal((await post('/api/jobs',{...request,character:'你'},token)).status,409);
  let job;
  for(let i=0;i<100;i++){
    [job]=(await pool.query('SELECT * FROM catalog_jobs')).rows;
    if(['completed','failed'].includes(job.stage))break;
    await delay(100);
  }
  assert.equal(job.stage,'completed',job.error);
  await assert.rejects(store.story(job.story_id),/not found/);
  const draftRow=await loadVersion(pool,job.story_id);
  const publishedResult=await post('/api/stories/'+job.story_id+'/publish',{version:1,revision:draftRow.revision},token);
  assert.equal(publishedResult.status,200,JSON.stringify(draftRow.checks));
  const results=await fetch(base(admin)+'/api/jobs',{headers:{Authorization:'Bearer '+token}});
  assert.equal(results.status,200);
  const [published]=await results.json();
  assert.equal(published.request.character,'好');
  assert.deepEqual(published.focus.map(item=>item.text),['你']);
  const story=await store.story(job.story_id);
  assert.deepEqual(story.preview?.characters.map(c=>c.text),['你']);
  assert.deepEqual(story.preview?.wordReview?.map(item=>item.text),['你']);
  assert.equal(story.chapters[0].questions?.find(q=>q.reviewRound===1)?.word,'你');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM catalog_jobs')).rows[0].n,1);
  failWriting=true;
  const failedId=randomUUID();
  await post('/api/jobs',{...request,id:failedId},token);
  for(let i=0;i<100;i++){
    const {rows}=await pool.query('SELECT stage FROM catalog_jobs WHERE id=$1',[failedId]);
    if(rows[0]?.stage==='failed')break;
    await delay(100);
  }
  assert.deepEqual((await pool.query('SELECT stage,story_id FROM catalog_jobs WHERE id=$1',[failedId])).rows[0],{stage:'failed',story_id:null});
  assert.equal((await store.stories()).length,2);
  assert.throws(()=>catalogPlan({...request,band:0}));
  const list=await fetch(base(admin)+'/api/stories',{headers:{Authorization:'Bearer '+token}});
  assert.ok((await list.json()).some((item:any)=>item.id===story.id && item.format.type==='book'));
  const manage='/api/stories/'+story.id;
  assert.equal((await post(manage+'/delete',{})).status,401);
  await store.db.prepare('INSERT INTO quiz_attempts(story_id,chapter,question,choice) VALUES($1,0,0,1)').run(story.id);
  async function completed(response:Response){
    assert.equal(response.status,202);
    const {id}=await response.json();
    for(let i=0;i<100;i++){
      const {rows:[job]}=await pool.query('SELECT stage,error,timeline FROM catalog_jobs WHERE id=$1',[id]);
      assert.notEqual(job.stage,'failed',job.error);
      if(job.stage==='completed'){assert.ok(job.timeline.length>=3);return;}
      await delay(100);
    }
    assert.fail('Job did not complete');
  }
  const practice=await post(manage+'/regenerate-practice',{},token);
  await completed(practice);
  const refreshed=await store.story(story.id);
  assert.deepEqual(refreshed.chapters[0].paragraphs,story.chapters[0].paragraphs);
  assert.deepEqual(refreshed.chapters[0].questions![0],story.chapters[0].questions![0]);
  assert.equal((await store.db.prepare('SELECT choice FROM quiz_attempts WHERE story_id=$1').get(story.id))?.choice,1);
  failWriting=false;
  assert.equal((await post(manage+'/regenerate-questions',{})).status,401);
  const regenerated=await post(manage+'/regenerate-questions',{},token);
  await completed(regenerated);
  const preview=await fetch(base(admin)+'/api/story?id='+story.id,{headers:{Authorization:'Bearer '+token}});
  assert.deepEqual((await preview.json()).chapters[0].checks,[{prompt:'You?',choices:['You','Me','Yes'],correct:0}]);
  assert.equal((await post(manage+'/delete',{},token)).status,409);
  assert.equal((await post(manage+'/archive',{},token)).status,200);
  assert.equal((await pool.query('SELECT stage FROM catalog_jobs WHERE id=$1',[request.id])).rows[0].stage,'completed');
  assert.equal((await store.stories()).length,1);
  await post('/api/logout',{},token);
  assert.equal((await fetch(base(admin)+'/api/users',{headers:{Authorization:'Bearer '+token}})).status,401);
});

test('the version-one upgrade preserves existing accounts, catalog and learning progress',async()=>{
  const store=await testStore(),pool=store.db.pool;
  await store.db.prepare("INSERT INTO reading_strength(kind,text,score) VALUES('character','你',4)").run();
  await pool.query('DROP TABLE story_exceptions, reading_versions, story_plans, story_versions, story_drafts; DROP FUNCTION bump_draft_revision(); ALTER TABLE stories DROP COLUMN publication,DROP COLUMN archived');
  // Restore the earlier schema shape inside this test's disposable schema.
  await pool.query('ALTER TABLE reader_preferences DROP COLUMN tutorial');
  await pool.query('ALTER TABLE reading_intervals DROP COLUMN action_key; ALTER TABLE reader_preferences DROP COLUMN sync_owner, DROP COLUMN sync_revision, DROP COLUMN sync_resets, DROP COLUMN scoring, DROP COLUMN pinyin_scope, DROP COLUMN library_guide_seen, DROP COLUMN dictionary_guide_seen, DROP COLUMN progression_guide_seen; ALTER TABLE opened_stories DROP COLUMN scoring; ALTER TABLE practice_sets DROP COLUMN scoring');
  await pool.query('DROP FUNCTION mark_story_participation() CASCADE; DROP TABLE feedback_settings,reader_feedback,story_activity');
  await pool.query('DROP VIEW pending_accounts; DROP TABLE artwork_credentials,backup_settings,backup_runtime; DROP FUNCTION next_backup(text[],text,timestamptz); ALTER TABLE art_settings ADD COLUMN key text');
  await pool.query('DROP TABLE release_dismissals, reader_registration, password_setup, practice_showings, catalog_generation_settings');
  await pool.query('ALTER TABLE reader_preferences DROP COLUMN avatar_earned, DROP COLUMN avatar_seen, DROP COLUMN avatar_cursor');
  await pool.query('ALTER TABLE reader_preferences DROP COLUMN avatar, DROP COLUMN appearance, DROP COLUMN placement, DROP COLUMN placement_milestone');
  await pool.query('ALTER TABLE story_art DROP COLUMN dark_image, DROP COLUMN dark_job, DROP COLUMN dark_error, DROP COLUMN light_job');
  await pool.query('ALTER TABLE story_completions DROP COLUMN local_day, DROP COLUMN morning, DROP COLUMN badges, DROP COLUMN quiz_result');
  await pool.query('ALTER TABLE practice_sets DROP COLUMN badges');
  await pool.query('DROP FUNCTION catalog_focus(jsonb) CASCADE');
  await pool.query('DROP FUNCTION catalog_changed() CASCADE');
  await pool.query('DROP TABLE catalog_revision');
  await pool.query('DROP FUNCTION learner_fit_changed() CASCADE');
  await pool.query('ALTER TABLE score_tracking DROP COLUMN fit_revision');
  await pool.query('DROP INDEX stories_level_idx');
  await pool.query("UPDATE stories SET content=content-'storyLevel' WHERE id='tea-shop'");
  await pool.query('DROP TABLE reader_visits,story_requests,catalog_jobs; DROP FUNCTION catalog_job_event(); ALTER TABLE accounts DROP COLUMN email');
  await pool.query('ALTER TABLE score_tracking DROP COLUMN last_milestone_practice');
  await pool.query('ALTER TABLE reading_strength DROP COLUMN estimated');
  await pool.query('ALTER TABLE story_completions DROP COLUMN current_reading, DROP COLUMN reset_at; ALTER TABLE chapter_completions DROP COLUMN current_reading; ALTER TABLE word_actions DROP COLUMN current_reading');
  await pool.query('DELETE FROM dudian_schema_versions WHERE version>=2');
  await Promise.all([initializeDatabase(pool),initializeDatabase(pool)]);
  assert.equal((await pool.query('SELECT max(version) AS version FROM dudian_schema_versions')).rows[0].version,38);
  assert.equal((await store.db.prepare('SELECT tutorial FROM reader_preferences').get()).tutorial,null);
  assert.equal((await store.story('tea-shop')).storyLevel,0.8);
  const result=await insights(pool);
  assert.equal(result.all.count,1);
  assert.equal(result.characters.find(c=>c.text==='你')?.average,4);
  assert.ok(result.stories.some(s=>s.id==='tea-shop'));
  assert.equal((await pool.query('SELECT id FROM catalog_jobs')).rowCount,0);
});

test('admin concurrency changes take effect while catalog stories are running',async t=>{
  const {db:{pool}}=await testStore();
  const releases:Array<()=>void>=[];
  let closing=false;
  const admin=await createAdmin(pool,'operator','test-password',async()=>{
    if(!closing)await new Promise<void>(resolve=>releases.push(resolve));
    throw Error('Test writer finished');
  });
  admin.listen(0,'127.0.0.1');await once(admin,'listening');
  t.after(async()=>{
    closing=true;
    for(const release of releases)release();
    await new Promise<void>(resolve=>admin.close(()=>resolve()));
  });
  const base='http://127.0.0.1:'+(admin.address() as {port:number}).port;
  const post=(path:string,input:unknown,token='')=>fetch(base+path,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(input)});
  const settings='/api/generation-settings';
  assert.equal((await post(settings,{concurrency:2})).status,401);
  const {token}=await (await post('/api/login',{username:'operator',password:'test-password'})).json();
  const getLimit=async()=>(await (await fetch(base+settings,{headers:{Authorization:'Bearer '+token}})).json()).concurrency;
  assert.equal(await getLimit(),1);
  for(const concurrency of [0,13,1.5,'2'])assert.equal((await post(settings,{concurrency},token)).status,400);
  for(let i=0;i<4;i++){
    const result=await post('/api/jobs',{id:randomUUID(),character:'好',band:1,difficulty:'easy',chapterCount:1,type:'book'},token);
    assert.equal(result.status,202);
  }
  async function waitForStarts(count:number){
    for(let i=0;i<150 && releases.length<count;i++)await delay(100);
    assert.equal(releases.length,count);
  }
  await waitForStarts(1);
  assert.equal((await post(settings,{concurrency:3},token)).status,200);
  assert.equal(await getLimit(),3);
  await waitForStarts(3);
  assert.equal((await post(settings,{concurrency:1},token)).status,200);
  releases[0]();releases[1]();
  await delay(1200);
  assert.equal(releases.length,3);
  releases[2]();
  await waitForStarts(4);
  releases[3]();
  for(let i=0;i<100;i++){
    if((await pool.query("SELECT id FROM catalog_jobs WHERE stage='failed'")).rowCount===4)return;
    await delay(100);
  }
  assert.fail('Every claimed job should finish independently.');
});

test('missing questions leave an editable draft and can be regenerated independently',async t=>{
  const store=await testStore(),pool=store.db.pool;
  await pool.query('UPDATE art_settings SET enabled=0');
  let failQuestions=true,drafts=0;
  const sentence=['我:1','是:1','包包:1','。'];
  const chapter={title:'Hello',paragraphs:[[sentence]],translations:['I am Baobao.']};
  const bilingual=(zh:string,en:string)=>({zh:[zh],en});
  const admin=await createAdmin(pool,'operator','test-password',async prompt=>{
    if(prompt.startsWith('Plan the requested'))return JSON.stringify({plan:'Hello'});
    if(prompt.includes('Assess publication readiness'))return JSON.stringify({findings:[]});
    if(prompt.startsWith('Write a chapter comprehension')){
      if(failQuestions)throw Error('Provider interruption');
      return JSON.stringify({questions:[{prompt:bilingual('我','Who?'),choices:[
        bilingual('我','Me'),bilingual('你','You'),bilingual('是','Yes')],correct:0,paragraph:0,token:0,word:'我',characters:prompt.includes('Eligible target characters: 我')?['我']:[]}]});
    }
    drafts++;
    return JSON.stringify({title:'Hello',teaser:sentence,chapters:[chapter]});
  });
  admin.listen(0,'127.0.0.1');await once(admin,'listening');t.after(()=>admin.close());
  const base='http://127.0.0.1:'+(admin.address() as {port:number}).port;
  const post=(path:string,input:unknown,token='')=>fetch(base+path,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(input)});
  const {token}=await (await post('/api/login',{username:'operator',password:'test-password'})).json();
  const id=randomUUID();
  async function waitFor(stage:string,jobId=id){
    for(let i=0;i<100;i++){
      const {rows}=await pool.query('SELECT stage,checkpoint,story_id FROM catalog_jobs WHERE id=$1',[jobId]);
      if(rows[0]?.stage===stage)return rows[0];
      await delay(100);
    }
    assert.fail('Job did not reach '+stage);
  }
  assert.equal((await post('/api/jobs',{id,characters:['我'],storyLevel:0,type:'book',difficulty:'easy',chapterCount:1},token)).status,202);
  const partial=await waitFor('completed');
  const draft=await loadVersion(pool,partial.story_id);
  assert.ok(draft.checks.some(c=>c.key==='questions'&&c.status==='Failed'));
  assert.equal((await post('/api/stories/'+partial.story_id+'/publish',{version:1,revision:draft.revision},token)).status,409);
  failQuestions=false;
  const job=await (await post('/api/stories/'+partial.story_id+'/regenerate-questions',{},token)).json();
  await waitFor('completed',job.id);
  assert.equal(drafts,1);
  assert.equal((await store.stories()).length,1);
  const reinforcement=randomUUID();
  assert.equal((await post('/api/jobs',{id:reinforcement,characters:[],focusCount:0,storyLevel:0,type:'book',difficulty:'easy',chapterCount:1},token)).status,202);
  const plain=await waitFor('completed',reinforcement);
  assert.deepEqual((await loadVersion(pool,plain.story_id)).story.preview?.characters,[]);
});

test('batch submissions keep exact level selections, share settings and deduplicate concurrent retries',async()=>{
  const store=await testStore(),pool=store.db.pool;
  const request={id:randomUUID(),start:2,end:2.5,difficulty:'medium',type:'book',chapterCount:4,focusCount:4};
  await Promise.all([enqueueBatch(pool,request),enqueueBatch(pool,request)]);
  const rows=await jobHistory(pool,1,request.id);
  assert.deepEqual(rows.map(row=>row.request.storyLevel),[2,2.1,2.2,2.3,2.4,2.5]);
  assert.equal(new Set(rows.map(row=>row.request.subject)).size,6);
  for(const {request:r,timeline} of rows){
    assert.deepEqual([r.type,r.chapterCount,r.difficulty],['book',4,'medium']);
    assert.ok(r.plannedCharacters.length>0&&r.plannedCharacters.length<=4);
    assert.deepEqual(catalogPlan(r).catalogTargets,r.plannedCharacters);
    assert.equal(timeline[0].stage,'queued');
  }
  await assert.rejects(enqueueBatch(pool,{...request,end:2.4}),/another batch/);
  const zero={...request,id:randomUUID(),focusCount:0};
  await enqueueBatch(pool,zero);
  for(const row of await jobHistory(pool,1,zero.id)){
    assert.deepEqual(row.request.characters,[]);
    assert.equal(catalogPlan(row.request).ceiling,0);
  }
  assert.equal((await jobHistory(pool,1)).length,12);
});

test('a Scenario batch draws unused subjects eligible at each tenth and persists the draw',async()=>{
  const {db:{pool}}=await testStore();
  const request={id:randomUUID(),start:2.5,end:2.9,difficulty:'medium',type:'scenario',chapterCount:3,focusCount:0};
  await assert.rejects(enqueueBatch(pool,{...request,start:2.4}),/2.5/);
  const saved=async()=>(await pool.query('SELECT request,checkpoint FROM catalog_jobs WHERE batch_id=$1 ORDER BY request->>\'storyLevel\'',[request.id])).rows;
  assert.equal((await saved()).length,0);
  await enqueueBatch(pool,request);
  const rows=await saved();
  assert.deepEqual(rows.map(r=>r.checkpoint.plan.format.subject.level),[2.5,2.5,2.5,2.5,2.9]);
  assert.equal(new Set(rows.map(r=>r.request.subject)).size,5);
  await enqueueBatch(pool,request);
  assert.deepEqual(await saved(),rows);
});

test('retrying failed artwork keeps the visible pair and reuses the saved light cover',async t=>{
  const store=await testStore(),pool=store.db.pool;
  const jpeg=(n:number)=>Buffer.from([255,216,255,n]);
  await pool.query("INSERT INTO story_art(id,status,image,dark_image) VALUES('tea-shop','ready',$1,$2)",[jpeg(1),jpeg(2)]);
  await pool.query("UPDATE art_provider SET provider='api'");
  await pool.query("INSERT INTO artwork_credentials(id,key) VALUES(1,'test') ON CONFLICT(id) DO UPDATE SET key='test'");
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{
    calls++;
    if(calls===2)return new Response('unavailable',{status:503});
    return Response.json({data:[{b64_json:jpeg(calls===1?3:4).toString('base64')}]});
  });
  const {id}=await enqueueAction(pool,'tea-shop','regenerate-artwork');
  const stop=catalogWorker(pool,store);
  try{
    async function waitFor(stage:string){
      for(let i=0;i<100;i++){
        const [job]=await jobHistory(pool,1,id);
        if(job.stage===stage)return job;
        await delay(50);
      }
      assert.fail('Artwork job did not reach '+stage);
    }
    const pair=async()=>(await pool.query("SELECT image,dark_image FROM story_art WHERE id='tea-shop'")).rows[0];
    const failed=await waitFor('failed');
    assert.match(failed.error,/503/);
    assert.deepEqual(await pair(),{image:jpeg(1),dark_image:jpeg(2)});
    await pool.query("UPDATE catalog_jobs SET stage='queued',error=NULL WHERE id=$1",[id]);
    const finished=await waitFor('completed');
    assert.deepEqual(await pair(),{image:jpeg(1),dark_image:jpeg(2)});
    assert.deepEqual((await pool.query("SELECT image,dark_image FROM story_drafts WHERE id='tea-shop'")).rows[0],{image:jpeg(3),dark_image:jpeg(4)});
    assert.equal(calls,3);
    assert.ok(finished.timeline.some((event:{stage:string})=>event.stage==='failed'));
  }finally{await stop();}
});

test('question regeneration resumes at the failed chapter and saves all chapters to the draft together',async()=>{
  const store=await testStore(),pool=store.db.pool;
  const story=await store.story('tea-shop');
  const chapter={title:'Hello',paragraphs:[[{text:'我',entry:'我',sense:1}]]};
  await store.saveStory({...story,id:'two-chapters',storyLevel:0,difficulty:'easy',chapters:[chapter,{...chapter,title:'Again'}]});
  const {id}=await enqueueAction(pool,'two-chapters','regenerate-questions');
  let calls=0;
  const write=async()=>{
    calls++;
    if(calls===2)throw Error('Second chapter unavailable');
    return JSON.stringify({questions:[{prompt:{en:'Who speaks?'},choices:[{en:'Me'},{en:'You'},{en:'Him'}],
      correct:0,paragraph:0,token:0,word:'我',characters:[]}]});
  };
  await assert.rejects(regenerateQuestions(pool,'two-chapters',write,id),/Second chapter/);
  const original=await store.story('two-chapters');
  assert.ok(original.chapters.every(c=>!c.questions));
  await regenerateQuestions(pool,'two-chapters',write,id);
  assert.equal(calls,3);
  assert.ok((await loadVersion(pool,'two-chapters')).story.chapters.every(c=>c.questions?.length===1));
  assert.deepEqual(await store.story('two-chapters'),original);
});
