import { testStore } from './postgres-fixture.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/server.ts';

test('browsers share resume state through the reader API', async () => {
  const store = await testStore();
  const server = await createApp(store.db.pool);
  server.listen(0,'127.0.0.1');
  try {
    await once(server,'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const read = () => store.fetch(base + '/api/stories/tea-shop').then(r=>r.json());
    const first = await read();
    assert.equal(first.story.chapters[0].title,'A cup of tea');
    const moved = await store.fetch(base+'/api/stories/tea-shop/position',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chapter:0,paragraph:1})});
    assert.equal(moved.status,200);
    assert.deepEqual((await read()).position,{chapter:0,paragraph:1});
    const home = await store.fetch(base).then(r=>r.text());
    assert.match(home,/Dudian/);
    await store.saveStory({id:'advanced',title:'Advanced',storyLevel:2,chapters:[{title:'One',paragraphs:[[{text:'我'}]]}]});
    const gallery=await store.fetch(base+'/api/history?focus').then(r=>r.json());
    const card=gallery.stories.find((story:{id:string})=>story.id==='advanced');
    assert.equal(card.fit,'Locked');
    assert.equal(card.score,undefined);
    assert.equal((await store.fetch(base+'/api/stories/advanced?focus')).status,403);
    assert.equal((await store.fetch(base+'/api/stories/advanced/opened',{method:'POST'})).status,403);
  } finally { server.close();  }
});
