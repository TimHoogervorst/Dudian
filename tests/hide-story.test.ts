import { testStore } from './postgres-fixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/server.ts';
import { finishChapter,completionFor } from '../src/completion.ts';
import { history,openStory } from '../src/history.ts';
import { recordedStrengths } from '../src/strength.ts';
import { latestGeneration } from '../src/generation-job.ts';

test('previously hidden stories reappear with progress and the reader cannot hide or translate them',async t=>{
  const store=await testStore();
  const server=await createApp(store.db.pool);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));});
  const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  await store.saveStory({...await store.story('tea-shop'),id:'reading'});
  await openStory(store,'reading');await store.move('reading',1,1);
  await finishChapter(store,'tea-shop',0);await finishChapter(store,'tea-shop',1);
  const before=await recordedStrengths(store.db);
  await store.db.prepare("INSERT INTO generation_job(id,stage,\"storyId\") VALUES(1,'ready','reading')").run();
  await store.db.prepare("INSERT INTO hidden_stories(story_id) VALUES ('reading'),('tea-shop')").run();
  for(const action of ['hide','delete','translation']){
    assert.equal((await store.fetch(base+'/api/stories/reading/'+action,{method:'POST'})).status,404);
  }
  assert.equal((await history(store)).stories.length,2);
  assert.equal((await latestGeneration(store)).storyId,'reading');
  assert.equal((await store.stories()).length,2);
  assert.deepEqual(await recordedStrengths(store.db),before);
  assert.equal((await completionFor(store,'tea-shop')).finished,true);
  assert.deepEqual(await store.position('reading'),{chapter:1,paragraph:1});
});
