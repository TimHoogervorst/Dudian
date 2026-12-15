import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {testStore,testPool,publishRequiredLevels} from './postgres-fixture.ts';
import {catalogReadiness} from '../src/catalog-readiness.ts';
import {catalogPlan,enqueue,fillCatalog,startupBook} from '../src/admin/jobs.ts';
import {versionAction} from '../src/admin/versions.ts';
import {createApp} from '../src/server.ts';

test('startup queues only uncovered exact levels and resumes failed jobs once',async()=>{
  const pool=await testPool();
  await pool.query(`INSERT INTO stories SELECT 'sample-'||n,title,content||jsonb_build_object('storyLevel',level),created_at
    FROM stories CROSS JOIN (VALUES (1,0.5),(2,1.1),(3,NULL)) AS samples(n,level) WHERE id='tea-shop'`);
  const manual=startupBook(6);
  await enqueue(pool,manual);
  await Promise.all([fillCatalog(pool),fillCatalog(pool)]);
  const jobs=(await pool.query('SELECT id,request FROM catalog_jobs')).rows;
  assert.equal(jobs.length,11);
  assert.equal(new Set(jobs.map(job=>job.request.storyLevel)).size,11);
  assert.ok(jobs.every(job=>job.request.storyLevel!==0.5));
  for(const {request} of jobs){
    assert.deepEqual([request.type,request.difficulty,request.chapterCount],['book','medium',2]);
    assert.ok([2,3].includes(request.characters.length));
    assert.ok(catalogPlan(request).catalogTargets!.length<=5);
  }
  const retry=jobs.find(job=>job.request.storyLevel===1)!;
  await pool.query("UPDATE catalog_jobs SET stage='failed' WHERE id=$1",[retry.id]);
  const status=await fillCatalog(pool);
  assert.equal(status.pending.find(job=>job.id===retry.id)?.stage,'queued');
  assert.equal(status.missing.length,11);
});

test('reader entry waits before login, opens on publication and blocks archiving the last required level',async t=>{
  const store=await testStore(),pool=store.db.pool;
  const server=await createApp(pool);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const address=server.address();assert(address && typeof address==='object');
  const base='http://127.0.0.1:'+address.port;
  const waiting=/The story catalog is being prepared/;
  for(const path of ['/','/login','/index.html','/login.html']){
    assert.match(await (await fetch(base+path)).text(),waiting);
  }
  await publishRequiredLevels(pool);
  assert.equal((await fetch(base,{redirect:'manual'})).headers.get('location'),'/login');
  assert.doesNotMatch(await (await store.fetch(base)).text(),waiting);
  assert.deepEqual(await (await fetch(base+'/api/catalog-readiness')).json(),{ready:true});
  await pool.query("INSERT INTO stories SELECT 'substitute',title,content,created_at FROM stories WHERE id='fixture-12'");
  await versionAction(pool,'fixture-12','archive',{});
  assert.equal((await catalogReadiness(pool)).ready,true);
  await assert.rejects(versionAction(pool,'substitute','archive',{}),/level 6/);
  assert.equal((await catalogReadiness(pool)).ready,true);
  await pool.query("UPDATE stories SET archived=true WHERE id='substitute'");
  assert.deepEqual((await catalogReadiness(pool)).missing,[6]);
  assert.match(await (await store.fetch(base)).text(),waiting);
});
