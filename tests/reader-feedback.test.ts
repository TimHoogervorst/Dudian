import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {testStore} from './postgres-fixture.ts';
import {createBackend} from '../src/backend.ts';
import {createAdmin} from '../src/admin/server.ts';

test('story activity deduplicates guests, keeps account votes and preserves resolved feedback',async t=>{
  const learner=await testStore(),pool=learner.db.pool,storyId='tea-shop';
  const reader=await createBackend(pool),admin=await createAdmin(pool,'operator','test');
  const base=await reader.listen({port:0,host:'127.0.0.1'});
  admin.listen(0,'127.0.0.1');await once(admin,'listening');
  t.after(async()=>{admin.close();await reader.close();});
  const address=admin.address();assert.ok(address&&typeof address==='object');
  const adminBase='http://127.0.0.1:'+address.port+'/api/';
  const activity=(event:string,ip:string,rating?:string)=>reader.inject({method:'POST',url:'/api/story-activity',
    headers:{'x-reader-client-ip':ip},payload:{storyId,event,rating}});
  assert.equal((await activity('rating','192.0.2.1','up')).statusCode,409);
  for(const event of ['open','start','start','finish','finish'])assert.equal((await activity(event,'192.0.2.1')).statusCode,200);
  await activity('rating','192.0.2.1','up');await activity('rating','192.0.2.1','down');
  await activity('open','192.0.2.2');
  const signed=await learner.fetch(base+'/api/story-activity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({storyId,event:'start'})});
  assert.equal(signed.status,200);
  await learner.db.prepare('INSERT INTO quiz_attempts(story_id,chapter,question) VALUES($1,0,0)').run(storyId);
  await learner.db.prepare('UPDATE quiz_attempts SET choice=0 WHERE story_id=$1').run(storyId);
  await learner.db.prepare('INSERT INTO story_completions(story_id,at) VALUES($1,$2)').run(storyId,Date.now());
  await learner.db.prepare("INSERT INTO story_ratings(story_id,rating) VALUES($1,'up')").run(storyId);

  for(const kind of ['story','feature']){
    const payload={requestId:randomUUID().replaceAll('-',''),kind,message:'Look at this reading',context:{storyId,quote:'行',sentence:'银行',pinyin:'háng',page:'Reader'}};
    for(let i=0;i<2;i++)assert.equal((await reader.inject({method:'POST',url:'/api/feedback',payload})).statusCode,201);
  }
  assert.equal((await fetch(adminBase+'inbox')).status,401);
  const post=(path:string,data:unknown,token='')=>fetch(adminBase+path,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)});
  const {token}=await (await post('login',{username:'operator',password:'test'})).json();
  const get=async(path:string)=>(await fetch(adminBase+path,{headers:{Authorization:'Bearer '+token}})).json();
  assert.equal((await get('inbox/count')).count,2);
  const rows=await get('inbox');
  const item=rows.find((r:{kind:string})=>r.kind==='story');
  assert.equal(item.context.pinyin,'háng');
  const stats=(await get('story-statistics')).stories[storyId];
  assert.deepEqual(stats.guest,{opened:2,started:1,answered:0,finished:1,up:0,down:1});
  assert.deepEqual(stats.account,{opened:1,started:1,answered:1,finished:1,up:1,down:0});
  assert.equal(stats.total,1);
  await post('inbox/'+item.id,{resolved:true},token);
  assert.equal((await get('inbox/count')).count,1);
  assert.equal((await get('story-statistics')).stories[storyId].open,0);
  await post('inbox/'+item.id,{resolved:false},token);
  assert.equal((await get('inbox/count')).count,2);
});
