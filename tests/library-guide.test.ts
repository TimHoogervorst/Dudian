import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../src/server.ts';
import {testStore} from './postgres-fixture.ts';
import {parseHTML} from 'linkedom';
import {setupLibraryGuide,setupGuide,dictionaryPages,progressionPages} from '../public/library-guide.js';

test('guest guides omit personal controls and direct milestone links leave the guide pending',async t=>{
  const {document}=parseHTML('<html><body></body></html>');
  const prior=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:document});
  t.after(()=>prior?Object.defineProperty(globalThis,'document',prior):delete globalThis.document);
  const hooks=new Map();
  const calls:string[]=[];
  const app={guest:true,on:(name,fn)=>hooks.set(name,fn),api:async path=>{calls.push(path);return {seen:true};}};
  setupLibraryGuide(app);
  setupGuide(app,'library','Dictionary',dictionaryPages);
  setupGuide(app,'progression','Progression',progressionPages);
  function draw(route,parts=[]){
    const root=document.createElement('main');
    root.innerHTML='<button class="library-help"></button>';
    const controller=new AbortController();
    hooks.get(route)({root,parts,signal:controller.signal});
    return {root,controller};
  }
  for(const route of ['library','stories']){
    const {root,controller}=draw(route);
    controller.abort();
    assert.equal(root.querySelectorAll('.guide-dots button').length,2);
    assert.equal(root.querySelector('.growth-icon,.recommended'),null);
  }
  app.guest=false;
  const dictionary=draw('library');
  assert.equal(dictionary.root.querySelectorAll('.guide-dots button').length,3);
  assert.equal(dictionary.root.querySelectorAll('.guide-legend .growth-icon').length,5);
  dictionary.root.querySelector('.guide-dots button:last-child').click();
  const practice=dictionary.root.querySelector('section[aria-hidden=false]');
  assert.equal(practice.querySelectorAll('.guide-row').length,3);
  const example=practice.querySelector('p .guide-practice');
  assert.equal(example.textContent,'Practice (6)');
  assert.equal(example.parentElement.previousElementSibling.textContent,'Practice');
  assert.match(practice.textContent,/No reviews due/);
  dictionary.controller.abort();
  const progression=draw('progression',['3']).root;
  assert.equal(progression.querySelectorAll('.guide-pages section').length,1);
  assert.equal(progression.querySelector('.guide-dots'),null);
  assert.equal(progression.querySelector('.overline').textContent,'Progression guide');
  assert.equal(progression.querySelector('footer').textContent,'Got it');
  assert.deepEqual(Array.from(progression.querySelectorAll('.guide-row strong'),(label:HTMLElement)=>label.textContent),
    ['Track your progress','Keep reading','Test your skills']);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,[]);
  draw('progression');
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(calls,['/api/progression-guide']);
});

test('the guide waits for release notes, records display once and reopens on page one',async t=>{
  const {document,window}=parseHTML('<html><body><dialog id="beta-info"></dialog><main><button class="library-help"></button></main></body></html>');
  const prior=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:document});
  t.after(()=>prior?Object.defineProperty(globalThis,'document',prior):delete globalThis.document);
  const root=document.querySelector('main');
  const release=document.querySelector('#beta-info');
  release.open=true;
  const hooks=new Map();
  let visits=0;
  setupLibraryGuide({
    on:(name,fn)=>hooks.set(name,fn),
    api:async(path,data)=>{
      assert.equal(path,'/api/library-guide');
      if(data)visits++;
      return {seen:visits>0};
    }
  });
  const visit=async()=>{
    hooks.get('stories')({root,signal:new AbortController().signal});
    const guide=root.querySelector('.library-guide');
    guide.showModal=()=>guide.open=true;
    guide.close=()=>{guide.open=false;guide.onclose();};
    await new Promise(resolve=>setImmediate(resolve));
    return guide;
  };
  const first=await visit();
  assert.ok(!first.open);
  assert.equal(visits,0);
  release.open=false;
  release.dispatchEvent(new window.Event('close'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(first.open,true);
  assert.equal(visits,1);
  first.querySelector('.guide-dots button:nth-child(2)').click();
  assert.equal(first.querySelectorAll('[aria-hidden=false] .reading-icon').length,3);
  first.querySelector('.guide-close').click();
  first.remove();
  const returning=await visit();
  assert.ok(!returning.open);
  await root.querySelector('.library-help').onclick();
  assert.equal(returning.open,true);
  assert.equal(returning.querySelector('[aria-hidden=false] h2').textContent,'Choose your difficulty');
  assert.equal(visits,1);
});

test('Library guide visits persist per learner and require authentication',async t=>{
  const first=await testStore(),second=await testStore(first.db.pool);
  const server=await createApp(first.db.pool);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const address=server.address();
  assert.ok(address && typeof address==='object');
  const url='http://127.0.0.1:'+address.port+'/api/library-guide';
  assert.equal((await fetch(url)).status,401);
  const status=async(user:typeof first)=>(await user.fetch(url)).json();
  assert.deepEqual(await status(first),{seen:false});
  assert.equal((await first.fetch(url,{method:'POST'})).status,200);
  assert.deepEqual(await status(first),{seen:true});
  assert.deepEqual(await status(second),{seen:false});
  for(const name of ['dictionary','progression']){
    const guide=url.replace('library-guide',name+'-guide');
    assert.deepEqual(await (await first.fetch(guide)).json(),{seen:false});
    assert.equal((await first.fetch(guide,{method:'POST'})).status,200);
    assert.deepEqual(await (await first.fetch(guide)).json(),{seen:true});
    assert.deepEqual(await (await second.fetch(guide)).json(),{seen:false});
  }
});
