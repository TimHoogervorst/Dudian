import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../src/server.ts';
import {allowedOrigin,readerOrigin} from '../src/reader-origin.ts';
import {testStore,publishRequiredLevels} from './postgres-fixture.ts';
import {beginVisit,read,clearVisit} from '../public/visit-cache.js';

test('LAN opt-in only accepts a matching private reader address and port',()=>{
  const {port,protocol}=new URL(readerOrigin);
  const host='192.168.0.21'+(port?':'+port:'');
  assert.equal(allowedOrigin('http://'+host,host,false),false);
  assert.equal(allowedOrigin('http://'+host,host,true),protocol==='http:');
  assert.equal(allowedOrigin('http://'+host,'192.168.0.22',true),false);
  for(const other of ['192.168.0.21:1','172.32.0.1:3000','example.com:3000','203.0.113.1:3000'])
    assert.equal(allowedOrigin('http://'+other,other,true),false);
});

test('repeat catalog reads share a request, isolate changes and end at logout',async()=>{
  beginVisit();
  let count=0;
  const catalog=()=>read('/api/history?focus',undefined,async()=>({count:++count}));
  const [a,b]=await Promise.all([catalog(),catalog()]);
  a.count=99;
  assert.equal(b.count,1);
  assert.equal((await catalog()).count,1);
  clearVisit();
  assert.equal((await catalog()).count,2);
});

test('proxy keeps queued writes account-bound, deduplicates intervals and rejects stale progress',async t=>{
  const learner=await testStore(),pool=learner.db.pool,other=await testStore(pool);
  await publishRequiredLevels(pool);
  const app=await createApp(pool);
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>app.close());
  const address=app.address();
  assert.ok(address&&typeof address!=='string');
  const base='http://127.0.0.1:'+address.port+'/api/';
  const session=async()=>await (await learner.fetch(base+'session')).json();
  const {syncOwner,syncRevision}=await session();
  const post=(route:string,data:object,user=learner,revision=syncRevision)=>user.fetch(base+route,{
    method:'POST',headers:{'Content-Type':'application/json','X-Reader-Revision':syncOwner+':'+revision},
    body:JSON.stringify(data)
  });
  const path='stories/tea-shop/position',position={chapter:0,paragraph:1};
  assert.equal((await post(path,position,other)).status,412);
  assert.equal((await post(path,position)).status,200);
  const interval={storyId:'tea-shop',chapter:0,duration:100,actionKey:'a'.repeat(32)};
  for(let i=0;i<2;i++)assert.equal((await post('reading-interval',interval)).status,200);
  assert.equal((await learner.db.prepare('SELECT count(*) n FROM reading_intervals').get())?.n,1);
  const selection={type:'library',level:'all'};
  const {revision}=await (await post('progress-reset/preview',selection)).json();
  assert.equal((await post('progress-reset/confirm',{...selection,revision})).status,200);
  assert.equal((await post(path,position)).status,409);
  assert.equal((await post(path,position,learner,(await session()).syncRevision)).status,200);
});
