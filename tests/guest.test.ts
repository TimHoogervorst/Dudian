import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackend} from '../src/backend.ts';
import {visitReport} from '../src/visits.ts';
import {testPool,publishRequiredLevels} from './postgres-fixture.ts';

test('guest catalog and dictionary work without learner state; account writes stay protected',async t=>{
  const pool=await testPool();
  const backend=await createBackend(pool);
  t.after(()=>backend.close());
  const get=(url:string)=>backend.inject({method:'GET',url});
  assert.equal((await get('/api/guest/catalog')).statusCode,409);
  await publishRequiredLevels(pool);
  const catalog=await get('/api/guest/catalog');
  assert.equal(catalog.statusCode,200);
  assert.deepEqual(new Set(catalog.json().stories.map((s:{hskLevel:number})=>s.hskLevel)),new Set([1,2,3,4,5,6]));
  await pool.query(`UPDATE stories SET content=jsonb_set(content,'{chapters,0,questions}',$1::jsonb) WHERE id='fixture-12'`,[JSON.stringify([{
    template:'event-detail',prompt:{en:'Which drink?',zh:'什么饮料？'},choices:[{en:'tea',zh:'茶'},{en:'milk',zh:'牛奶'}],correct:0
  }])]);
  const story=(await get('/api/guest/stories/fixture-12')).json();
  assert.equal(story.story.chapters[0].questions[0].correct,undefined);
  const check=await backend.inject({method:'POST',url:'/api/guest/check',payload:{id:'fixture-12',chapter:0,question:0,choice:1}});
  assert.deepEqual(check.json(),{correct:0});
  assert.equal((await pool.query('SELECT count(*)::int n FROM quiz_attempts')).rows[0].n,0);
  assert.ok(story.story.chapters.length);
  assert.equal(story.position,undefined);
  const list=(await get('/api/guest/dictionary?kind=character&level=1')).json();
  assert.ok(list.items.length);
  assert.equal(list.items[0].color,undefined);
  const detail=(await get('/api/guest/dictionary?kind=character&text='+encodeURIComponent(list.items[0].text))).json();
  assert.ok(detail.senses.length);
  assert.equal(detail.lastSeen,undefined);
  assert.equal((await get('/api/profile')).statusCode,401);
  assert.equal((await backend.inject({method:'POST',url:'/api/stories/fixture-12/position',payload:{chapter:0,paragraph:1}})).statusCode,401);
  assert.equal((await pool.query('SELECT count(*)::int n FROM accounts')).rows[0].n,0);
});

test('identity changes split visit history while independent browsers at one IP remain live',async t=>{
  const pool=await testPool();
  const backend=await createBackend(pool,'test-admin-secret');
  t.after(()=>backend.close());
  const ping=(cookie='',event='')=>backend.inject({method:'POST',url:'/api/visit',headers:{cookie,'user-agent':'Firefox','x-reader-client-ip':'192.0.2.5'},payload:{screen:'phone',event}});
  const first=await ping();
  assert.equal(first.statusCode,200);
  const visit=first.cookies[0];
  const cookie=visit.name+'='+visit.value;
  await ping(cookie,'explore');
  const account=await backend.inject({method:'POST',url:'/api/register',payload:{username:'Reader',email:'reader@example.com',password:'reader-password'}});
  const auth=account.cookies[0];
  await ping(cookie+'; '+auth.name+'='+auth.value,'register');
  const signed=await visitReport(pool,0);
  assert.deepEqual(signed.current.map(v=>v.username),['Reader']);
  assert.deepEqual(signed.history.map(v=>[v.username,v.ip,v.explored,v.registered]),[
    ['Reader','192.0.2.5',false,true],[null,'192.0.2.5',true,false]
  ]);
  const second=await backend.inject({method:'POST',url:'/api/register',payload:{username:'Other',email:'other@example.com',password:'other-password'}});
  const other=cookie+'; '+second.cookies[0].name+'='+second.cookies[0].value;
  await Promise.all([ping(other,'signin'),ping(other)]);
  await ping(); // Another browser on the same connection.
  const switched=await visitReport(pool,0);
  assert.deepEqual(switched.current.map(v=>v.username),[null,'Other']);
  assert.deepEqual(switched.history.map(v=>v.username),[null,'Other','Reader',null]);
  await ping(cookie); // Sign out in the original browser.
  assert.deepEqual((await visitReport(pool,0)).history.map(v=>v.username),[null,null,'Other','Reader',null]);
  await pool.query("UPDATE reader_visits SET last_seen=now()-interval '31 minutes'");
  assert.equal((await visitReport(pool,0)).current.length,0);
  assert.notEqual((await ping(cookie)).cookies[0].value,visit.value);
});

test('visit history retains older visits and paginates at 50 rows',async()=>{
  const pool=await testPool();
  await pool.query(`INSERT INTO reader_visits(id,first_seen,last_seen,browser,screen,account)
    SELECT gen_random_uuid(),now()-n*interval '1 day',now()-n*interval '1 day','Chrome','desktop',false
    FROM generate_series(1,53) n`);
  const first=await visitReport(pool,0),second=await visitReport(pool,1);
  assert.equal(first.history.length,50);
  assert.equal(first.more,true);
  assert.equal(second.history.length,3);
  assert.equal(second.more,false);
  assert.ok(first.history.at(-1).first_seen>second.history[0].first_seen);
  assert.deepEqual(first.current,[]);
});
