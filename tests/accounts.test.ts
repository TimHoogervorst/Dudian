import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { testPool } from './postgres-fixture.ts';
import { createApp } from '../src/server.ts';

test('accounts keep separate bookmarks and can resume on a second browser',async t=>{
  const pool=await testPool();
  const server=await createApp(pool);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
  const address=server.address();
  assert(address && typeof address==='object');
  const base='http://127.0.0.1:'+address.port;
  const post=(path:string,value:unknown,cookie='')=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(value)});
  const signin=async(path:string,username:string,password:string)=>{
    const response=await post(path,{username,password});
    assert.equal(response.status,200);
    return response.headers.get('set-cookie')!.split(';')[0];
  };
  const page=(path:string,cookie='')=>fetch(base+path,{redirect:'manual',headers:{Cookie:cookie}});
  const count=()=>fetch(base+'/api/reader-count').then(response=>response.json());
  assert.equal((await page('/')).headers.get('location'),'/login');
  const login=await (await page('/login')).text();
  assert.match(login,/aria-label="Log in"/);
  assert.doesNotMatch(login,/class="masthead"/);
  assert.deepEqual(await count(),{count:0});
  const tim=await signin('/api/register','Tim','first-password');
  assert.equal((await page('/login',tim)).headers.get('location'),'/');
  assert.equal((await page('/',tim)).status,200);
  assert.equal((await post('/api/stories/tea-shop/position',{chapter:0,paragraph:1},tim)).status,200);
  const another=await signin('/api/register','Other','other-password');
  const profile=await (await page('/api/profile',tim)).json();
  assert.equal(profile.avatar,'baobao');
  assert.equal(profile.stats.strongEntries,0);
  assert.equal(profile.stats.storiesFinished,0);
  assert.equal(profile.stats.level,0);
  for(const [kind,text] of [['character','女'],['word','女'],['word','学习']]){
    assert.equal((await post('/api/library?kind='+kind+'&text='+encodeURIComponent(text),{color:'green'},tim)).status,200);
  }
  assert.equal((await (await page('/api/profile',tim)).json()).stats.strongEntries,2);
  assert.ok(Math.abs(Date.now()-profile.stats.joinedAt)<60000);
  assert.equal(profile.badges.length,6);
  assert.ok(profile.badges.every((badge:{tier:number,count:number,next:number})=>
    badge.tier===0 && badge.count===0 && badge.next>0));
  assert.deepEqual(profile.unlocked.map((item:{id:string})=>item.id),['baobao','tangyuan']);
  assert.equal((await post('/api/profile',{avatar:'jiaozi'},tim)).status,400);
  assert.equal((await post('/api/profile',{avatar:'tangyuan'},tim)).status,200);
  assert.equal((await post('/api/profile',{avatar:'unknown'},tim)).status,400);
  assert.equal((await (await page('/api/session',tim)).json()).avatar,'tangyuan');
  assert.equal((await (await page('/api/profile',another)).json()).avatar,'baobao');
  const position=async(cookie:string)=>(await (await fetch(base+'/api/stories/tea-shop',{headers:{Cookie:cookie}})).json()).position;
  assert.deepEqual(await position(tim),{chapter:0,paragraph:1});
  assert.deepEqual(await position(another),{chapter:0,paragraph:0});
  assert.equal((await post('/api/stories/tea-shop/position',{chapter:1,paragraph:0},another)).status,200);
  assert.deepEqual(await position(await signin('/api/login','tim','first-password')),{chapter:0,paragraph:1});
  assert.equal((await post('/api/register',{username:'TIM',password:'other-password'})).status,409);
  assert.equal((await post('/api/login',{username:'Tim',password:'incorrect-password'})).status,401);
  assert.equal((await post('/api/logout',{},tim)).status,200);
  assert.deepEqual(await count(),{count:2});
  assert.equal((await page('/',tim)).headers.get('location'),'/login');
  assert.equal((await fetch(base+'/api/stories',{headers:{Cookie:tim}})).status,401);
});
