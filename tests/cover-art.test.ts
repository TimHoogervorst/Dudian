import { testStore } from './postgres-fixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { ReadingStore } from '../src/store.ts';
import { createAdmin } from '../src/admin/server.ts';
import { artSettings,generateDarkArtwork,queueArtwork,setArtSettings } from '../src/cover-art.ts';
import { recordAction } from '../src/word-actions.ts';
import { finishChapter } from '../src/completion.ts';
import { strengthFor } from '../src/strength.ts';

async function waitForArt(store:ReadingStore,id:string,status:string) {
  const deadline=Date.now()+5000;
  while(Date.now()<deadline){
    const row=await store.db.prepare('SELECT status,dark_job FROM story_art WHERE id=$1').get(id);
    if(row?.status===status && !row.dark_job)return;
    await delay(10);
  }
  assert.fail('Cover did not reach '+status);
}
async function fixture(){
  const store=await testStore();
  const cast={text:'包包',cast:'baobao' as const,pinyin:'Bāobāo',meaning:'Our steamed-bun friend'};
  await store.saveStory({id:'rain',title:'First rain',cover:{teaser:'包包来了。',prompt:'Draw 包包 in the rain.'},
    chapters:[{title:'Rain',paragraphs:[[cast,{text:'来'},{text:'了'},{text:'。'}]]}]});
  return store;
}
test('subscription retries never invoke the paid provider, including with a saved API key',async()=>{
  const store=await fixture();
  await setArtSettings(store,{provider:'subscription',enabled:true,key:'old-paid-key'});
  let images=0;
  let light:Buffer;
  const paid=async()=>{throw Error('Paid provider was invoked');};
  await queueArtwork(store,'rain',paid,async()=>{throw Error('Subscription limit reached');});
  await waitForArt(store,'rain','failed');
  assert.equal((await store.db.prepare('SELECT error FROM story_art').get())?.error,'Subscription limit reached');
  const draw=async(prompt:string,reference:Buffer|undefined)=>{
    assert.ok(reference);
    if(++images===1){
      assert.match(prompt,/^Draw 包包 in the rain\./);
      assert.match(prompt,/Chinese brush ink and colored pencil on textured midnight-indigo paper/);
      light=Buffer.concat([reference,Buffer.from('day')]);
      return light;
    }
    assert.match(prompt,/moonlight/);
    assert.deepEqual(reference,light);
    return Buffer.concat([reference,Buffer.from('night')]);
  };
  await queueArtwork(store,'rain',paid,draw);
  await queueArtwork(store,'rain',paid,draw);
  await waitForArt(store,'rain','ready');
  assert.equal(images,2);
  const row=await store.db.prepare('SELECT image,dark_image FROM story_art').get();
  assert.deepEqual(row?.image,light!);
  assert.deepEqual(row?.dark_image,Buffer.concat([light!,Buffer.from('night')]));

});
test('a cast lookup or difficulty mark and chapter completion give no vocabulary credit for the name',async ()=>{
  const store=await fixture();
  for(const kind of ['lookup','difficulty'] as const){
    const result=await recordAction(store,{storyId:'rain',chapter:0,paragraph:0,token:0,id:kind,kind});
    assert.equal(result.pinyin,'Bāobāo');
  }
  await finishChapter(store,'rain',0);
  assert.equal((await strengthFor(store.db,'word','包包')).score,null);
  assert.equal((await strengthFor(store.db,'character','包')).score,null);
  assert.equal((await strengthFor(store.db,'word','来')).score,0.25);

});

test('regenerating a cover replaces the pair even if its previous dark edit finishes later',async()=>{
  const store=await fixture();
  const image=(label:string)=>Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000100','hex'),Buffer.from(label)]);
  const original=image('day one'),replacement=image('day two'),night=image('night two');
  await store.db.prepare("INSERT INTO story_art(id,status,image) VALUES('rain','imported',$1)").run(original);
  let finish!:(bytes:Buffer)=>void,started!:()=>void;
  const active=new Promise<void>(resolve=>{started=resolve;});
  const previous=generateDarkArtwork(store,'rain',undefined,async(_prompt,reference)=>{
    assert.deepEqual(reference,original);
    started();
    return new Promise(resolve=>{finish=resolve;});
  });
  await active;
  await queueArtwork(store,'rain',undefined,async(prompt,reference)=>{
    if(prompt.startsWith('Draw 包包 in the rain.'))return replacement;
    assert.deepEqual(reference,replacement);
    return night;
  },true);
  await waitForArt(store,'rain','ready');
  finish(image('night one'));
  await previous;
  const pair=await store.db.prepare("SELECT image,dark_image FROM story_art WHERE id='rain'").get();
  assert.deepEqual(pair,{image:replacement,dark_image:night});
});

test('cover defaults, API key privacy, edits, failures, retries and manual import survive competing work',async t=>{
  const store=await fixture();
  const server=await createAdmin(store.db.pool,'admin','test-password');
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{server.close();});
  const address=server.address();
  assert.ok(address && typeof address==='object');
  const base='http://127.0.0.1:'+address.port;
  const {token}=await (await fetch(base+'/api/login',{method:'POST',body:JSON.stringify({username:'admin',password:'test-password'})})).json();
  const adminFetch=(url:string,options:RequestInit={})=>fetch(url,{...options,headers:{Authorization:'Bearer '+token}});
  const path=base+'/api/stories/rain/art/';
  assert.deepEqual(await artSettings(store),{enabled:true,configured:false,provider:'subscription',apiModel:'gpt-image-2.5-sunburst',codexModel:''});
  const fallback=Buffer.from(await (await adminFetch(path+'image')).arrayBuffer());
  assert.ok(fallback.length>100);
  await setArtSettings(store,{provider:'api',enabled:false});
  assert.equal((await adminFetch(path+'retry',{method:'POST'})).status,409);
  await setArtSettings(store,{provider:'api',enabled:true,key:'test-only',apiModel:'gpt-image-2.6-flare'});
  const settings=await (await adminFetch(base+'/api/art-settings')).json();
  assert.equal(settings.provider,'api');
  assert.equal(settings.configured,true);
  assert.ok(!('key' in settings));
  await queueArtwork(store,'rain',async()=>new Response(null,{status:403}));
  await waitForArt(store,'rain','failed');
  assert.equal((await (await adminFetch(path+'status')).json()).status,'failed');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1sAAAAASUVORK5CYII=','base64');
  let finish!:(value:Response)=>void;
  const waiting=new Promise<Response>(resolve=>{finish=resolve;});
  await queueArtwork(store,'rain',async(url,options)=>{
    assert.equal(url,'https://api.openai.com/v1/images/edits');
    const form=options?.body;
    assert.ok(form instanceof FormData);
    assert.equal(form.get('model'),'gpt-image-2.6-flare');
    assert.match(String(form.get('prompt')),/^Draw 包包 in the rain\.[\s\S]*midnight-indigo paper/);
    assert.ok(form.get('image[]') instanceof Blob);
    return waiting;
  });
  await waitForArt(store,'rain','drawing');
  assert.equal((await (await adminFetch(path+'status')).json()).status,'drawing');
  await setArtSettings(store,{provider:'api',enabled:false});
  assert.equal((await adminFetch(path+'image',{method:'POST',body:png})).status,200);
  finish(Response.json({data:[{b64_json:fallback.toString('base64')}]}));
  await waitForArt(store,'rain','imported');
  assert.equal((await (await adminFetch(path+'status')).json()).status,'imported');
  assert.deepEqual(Buffer.from(await (await adminFetch(path+'image')).arrayBuffer()),png);
  const darkUrl=path+'image?appearance=dark';
  assert.deepEqual(Buffer.from(await (await adminFetch(darkUrl)).arrayBuffer()),png);
  await setArtSettings(store,{provider:'subscription',enabled:true});
  await assert.rejects(generateDarkArtwork(store,'rain',undefined,async()=>{throw Error('Interrupted edit');}),/Interrupted edit/);
  const night=Buffer.concat([png,Buffer.from('night')]);
  await generateDarkArtwork(store,'rain',undefined,async(_prompt,reference)=>{
    assert.deepEqual(reference,png);
    return night;
  });
  assert.deepEqual(Buffer.from(await (await adminFetch(darkUrl)).arrayBuffer()),night);
  assert.deepEqual(Buffer.from(await (await adminFetch(path+'image')).arrayBuffer()),png);
});

test('artwork for a document uses its prompt without a character portrait',async t=>{
  const store=await fixture();

  const story=await store.story('rain');
  await store.saveStory({...story,id:'notice',cover:{teaser:'下雨了。',prompt:'A station notice',reference:false}});
  await setArtSettings(store,{provider:'api',enabled:true,key:'test'});
  await queueArtwork(store,'notice',async(url,options)=>{
    if(options?.body instanceof FormData){
      assert.equal(url,'https://api.openai.com/v1/images/edits');
      assert.ok(options.body.get('image[]') instanceof Blob);
    }else{
      assert.equal(url,'https://api.openai.com/v1/images/generations');
      assert.match(JSON.parse(String(options?.body)).prompt,/^A station notice[\s\S]*midnight-indigo paper/);
    }
    const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV1sAAAAASUVORK5CYII=';
    return Response.json({data:[{b64_json:png}]});
  });
  await waitForArt(store,'notice','ready');
  assert.ok((await store.db.prepare("SELECT dark_image FROM story_art WHERE id='notice'").get())?.dark_image);
});

test('saved baby books featuring Bāobāo use the standalone template on retry',async t=>{
  const store=await fixture();

  const old=await store.story('rain');
  await store.saveStory({...old,id:'baby',format:{type:'book',stage:'Baby book'},
    cover:{...old.cover!,reference:true,prompt:'Match 包包 in the supplied reference.'}});
  await setArtSettings(store,{provider:'subscription',enabled:true});
  let called=false;
  await queueArtwork(store,'baby',undefined,async(prompt,reference)=>{
    called=true;
    assert.ok(reference===undefined,'expected a portrait-free job');
    assert.doesNotMatch(prompt,/supplied reference/);
    assert.match(prompt,/midnight-indigo paper/);
    assert.match(prompt,/one clear action/);
    throw Error('fixture complete');
  });
  await waitForArt(store,'baby','failed');
  assert.ok(called);
  assert.equal((await store.db.prepare("SELECT error FROM story_art WHERE id='baby'").get())?.error,'fixture complete');
});
