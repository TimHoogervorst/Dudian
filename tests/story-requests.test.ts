import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createAdmin} from '../src/admin/server.ts';
import {createApp} from '../src/server.ts';
import {advancePlacement} from '../src/placement.ts';
import {testStore} from './postgres-fixture.ts';

test('story requests are unique per learner and rounded level, including after resolution',async t=>{
  const first=await testStore(),pool=first.db.pool,second=await testStore(pool);
  const reader=await createApp(pool),admin=await createAdmin(pool,'operator','test-password');
  for(const server of [reader,admin]){
    server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  }
  const base=(server:typeof reader)=>'http://127.0.0.1:'+(server.address() as {port:number}).port;
  const requests=base(admin)+'/api/requests';
  const submit=(user:typeof first)=>user.fetch(base(reader)+'/api/story-requests',{method:'POST'});
  const dashboard=(user:typeof first)=>user.fetch(base(reader)+'/api/reading-progress?dashboard').then(r=>r.json());
  for(const {db} of [first,second]){
    await advancePlacement(db,{action:'quick',revision:0});
    await advancePlacement(db,{action:'experience',revision:1,value:1});
    await advancePlacement(db,{action:'continue',revision:2,value:0});
    await advancePlacement(db,{action:'continue',revision:3,value:0});
    await advancePlacement(db,{action:'confirm',revision:4,value:15});
  }
  assert.equal((await dashboard(first)).requestStatus,null);
  for(const res of await Promise.all([submit(first),submit(first)]))assert.equal(res.status,200);
  assert.equal((await dashboard(first)).requestStatus,'requested');
  assert.equal((await dashboard(second)).requestStatus,null);
  assert.equal((await submit(second)).status,200);
  assert.equal((await fetch(requests)).status,401);
  const {token}=await (await fetch(base(admin)+'/api/login',{method:'POST',
    body:JSON.stringify({username:'operator',password:'test-password'})})).json();
  const headers={Authorization:'Bearer '+token};
  const list=()=>fetch(requests,{headers}).then(r=>r.json());
  const rows=await list();
  assert.equal(rows.length,2);
  assert.notEqual(rows[0].username,rows[1].username);
  for(const [index,row] of rows.entries()){
    assert.equal(row.level_step,15);
    const resolve=(status:string)=>fetch(requests+'/'+row.id,{method:'POST',headers,body:JSON.stringify({status})});
    assert.equal((await resolve(index?'completed':'cancelled')).status,200);
    assert.equal((await resolve('completed')).status,409);
  }
  // A small score change remains in the same tenth.
  await first.db.prepare('UPDATE reading_strength SET score=score-0.01 WHERE score>=1').run();
  assert.ok((await dashboard(first)).level<1.5);
  assert.equal((await submit(first)).status,200);
  assert.deepEqual((await list()).map((r:{status:string})=>r.status).sort(),['cancelled','completed']);
  await first.db.prepare('DELETE FROM reading_strength').run();
  assert.equal((await dashboard(first)).requestStatus,null);
  assert.equal((await submit(first)).status,200);
  const updated=await list();
  assert.equal(updated.length,3);
  assert.equal(updated[0].level_step,0);
  assert.equal(updated[0].status,'requested');
});
