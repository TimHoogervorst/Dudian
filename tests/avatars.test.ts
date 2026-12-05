import test from 'node:test';
import assert from 'node:assert/strict';
import {avatars,avatarCollection,earnedStep} from '../src/avatars.ts';
import {catalog} from '../src/catalog.ts';
import {testStore} from './postgres-fixture.ts';
import {createApp} from '../src/server.ts';
import {once} from 'node:events';

test('each threshold honors its milestone gate, including the first dumpling at 0.5',()=>{
  for(const {step} of avatars.filter(a=>a.step)){
    const passed=Math.floor(step/10);
    assert.equal(earnedStep(step/10,passed),step);
    if(step%10)assert(earnedStep(step/10-.001,passed)<step);
    if(passed)assert(earnedStep(6,passed-1)<passed*10);
  }
});

test('existing progress backfills silently and passing a gate groups newly earned characters permanently',async t=>{
  const store=await testStore(),{db}=store;
  for(const band of [1,2])for(const kind of ['character','word'] as const){
    const words=catalog.libraryItems(kind,band).map(item=>item.text);
    await db.prepare('INSERT INTO reading_strength(kind,text,score) SELECT $1,unnest($2::text[]),6 ON CONFLICT DO NOTHING').run(kind,words);
  }
  const original=await avatarCollection(db);
  assert.deepEqual(original.unlocked.map(a=>a.id),['baobao','tangyuan','jiaozi']);
  assert.deepEqual(original.pending,[]);
  await db.prepare('INSERT INTO milestone_passes(level) VALUES(1)').run();
  const advanced=await avatarCollection(db);
  assert.deepEqual(advanced.pending.map(a=>a.id),['youtiao','chayedan','jianbing']);
  await db.prepare('DELETE FROM reading_strength').run();
  assert.deepEqual(await avatarCollection(db),{...advanced,level:0});
  const app=await createApp(db.pool);
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>new Promise<void>(done=>app.close(()=>done())));
  const address=app.address();
  assert(address && typeof address==='object');
  const url='http://127.0.0.1:'+address.port+'/api/profile/unlocks';
  const choose=(avatar:string,through:number)=>store.fetch(url,{method:'POST',body:JSON.stringify({avatar,through})});
  assert.equal((await choose('huoguo',17)).status,400);
  assert.equal((await choose('jianbing',37)).status,400);
  assert.equal((await choose('jianbing',17)).status,200);
  assert.deepEqual(await (await store.fetch(url)).json(),{pending:[]});
  assert.equal((await avatarCollection(db)).avatar,'jianbing');
});
