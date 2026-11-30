import test from 'node:test';
import assert from 'node:assert/strict';
import {testStore} from './postgres-fixture.ts';
import {homePicks,storyFit} from '../src/story-fit.ts';
import {history,openStory} from '../src/history.ts';
import {setStrength} from '../src/strength.ts';
import {ReadingStore} from '../src/store.ts';
import {LearnerDatabase} from '../src/postgres/learner-database.ts';
import {assignStoryLevel} from '../src/catalog-metadata.ts';
import {sublevels} from '../src/story-levels.ts';

async function answer(store:ReadingStore,id:string,at=Date.now()){
  await openStory(store,id,at);
  await store.db.prepare('INSERT INTO quiz_attempts(story_id,chapter,question,choice) VALUES($1,0,0,0)').run(id);
}

test('Home keeps eight recommendations when a cached pick is started during a refresh',async t=>{
  const writer=await testStore();
  const reader=new ReadingStore(new LearnerDatabase(writer.db.pool,writer.db.accountId));
  for(const id of ['a','b','c','d','e','f','g','h','i']){
    await writer.saveStory({id,title:id,storyLevel:0,chapters:[{title:id,focus:['我'],paragraphs:[[{text:'我'}]]}]});
  }
  const home=()=>history(reader,false,true);
  assert.deepEqual((await home()).stories.map(s=>s.id),['a','b','c','d','e','f','g','h']);

  // A second request opens the story after Home checks its cached shortlist.
  const prepare=reader.db.prepare.bind(reader.db);
  const hook=t.mock.method(reader.db,'prepare',(sql:string)=>{
    const statement=prepare(sql);
    if(!sql.includes('catalog_revision'))return statement;
    return {...statement,get:async(...values:unknown[])=>{
      const revision=await statement.get(...values);
      await answer(writer,'b');
      return revision;
    }};
  });
  const refreshing=await home();
  hook.mock.restore();
  assert.equal(refreshing.stories.length,8);
  const next=await home();
  assert.equal(next.current?.id,'b');
  assert.deepEqual(next.stories.map(s=>s.id),['a','c','d','e','f','g','h','i']);
  await answer(writer,'c');
  assert.deepEqual((await home()).stories.map(s=>s.id),['a','d','e','f','g','h','i','b']);
  for(const id of ['d','e','f','g','h','i','a'])await answer(writer,id);
  const resumed=await home();
  assert.equal(resumed.current?.id,'a');
  assert.deepEqual(resumed.stories.map(s=>s.id),['b','c','d','e','f','g','h','i']);
  assert.ok(resumed.stories.every(s=>s.started));
});

test('the initial window, reinforcement, upper band lock and top two matches use decimal steps',()=>{
  const profile={step:11,needs:new Map([['水',3],['茶',2],['饭',1]])};
  const fit=(level:number,chars:string)=>storyFit(profile,level,[...chars]);
  assert.equal(fit(0.9,'饭').label,'Recommended');
  assert.equal(fit(1.3,'茶').label,'Recommended');
  assert.equal(fit(0.7,'水').label,'Recommended');
  assert.equal(fit(0.7,'饭').label,'Unrecommended');
  assert.equal(fit(1.4,'水').label,'Unrecommended');
  assert.equal(fit(2,'水').label,'Locked');
  assert.equal(fit(1.1,'我').label,'Unrecommended');
  assert.ok(fit(1.3,'饭').group>fit(0.7,'水').group);
  assert.deepEqual([fit(1.1,'饭茶水').first,fit(1.1,'饭茶水').second],[3,2]);
});

test('legacy estimates exclude advanced focus and cast and preserve editorial levels',()=>{
  const advanced=[...sublevels].find(([,level])=>level===4)![0];
  const story={id:'old',title:'Old',storyLevel:undefined as number|undefined,
    chapters:[{title:'One',focus:[advanced],paragraphs:[[{text:'我'},{text:advanced.repeat(20)},{text:'包包',cast:'baobao' as const}]]}]};
  assignStoryLevel(story);
  assert.equal(story.storyLevel,0);
  story.storyLevel=1.2;
  assignStoryLevel(story);
  assert.equal(story.storyLevel,1.2);
});

test('shortlists stay private, respond to catalog and learner changes, and skip completed stories',async()=>{
  const writer=await testStore(),other=await testStore(writer.db.pool);
  const db=new LearnerDatabase(writer.db.pool,writer.db.accountId);
  const reader=new ReadingStore(db);
  async function publish(id:string,level:number,focus:string){
    await writer.saveStory({id,title:id,storyLevel:level,chapters:[{title:'Intro',focus:[focus],paragraphs:[[{text:focus}]]}]});
  }
  await publish('a',0,'我');
  const before=await homePicks(db);
  assert.deepEqual(before.ids,['a']);
  assert.equal(await homePicks(db),before);
  await publish('b',0,'你');
  await publish('high',1,'我');
  assert.deepEqual((await homePicks(db)).ids,['a','b']);
  await setStrength(db,'character','我','green');
  assert.deepEqual((await homePicks(db)).ids,['b']);
  assert.deepEqual((await homePicks(other.db)).ids,['a','b']);
  await assert.rejects(reader.story('high'),{status:403});
  await openStory(reader,'b',100);
  await db.prepare("INSERT INTO quiz_attempts(story_id,chapter,question,english) VALUES('b',0,0,1)").run();
  assert.equal((await history(reader,false,true)).current,null);
  assert.deepEqual((await history(reader,false,true)).stories.map(s=>s.id),['b']);
  await db.prepare("UPDATE quiz_attempts SET choice=0 WHERE story_id='b'").run();
  await answer(reader,'a',200);
  await openStory(reader,'b',300);
  const home=await history(reader,false,true);
  assert.equal(home.current?.id,'b');
  assert.deepEqual(home.stories,[]);
  const gallery=await history(reader,true);
  assert.equal(gallery.stories[0].id,'b');
  assert.equal(gallery.stories[0].fit,'Recommended');
  assert.equal(gallery.stories[0].started,true);
  assert.equal(gallery.stories.find(s=>s.id==='high')?.fit,'Locked');
  assert.ok(!Object.hasOwn(gallery.stories[0],'score'));
  await db.prepare("INSERT INTO story_completions(story_id,at) VALUES('b',400)").run();
  const finished=await history(reader,true);
  assert.equal(finished.current?.id,'a');
  assert.deepEqual(finished.stories.slice(-2).map(card=>[card.id,card.fit]),[['b',undefined],['high','Locked']]);
  await db.prepare("INSERT INTO story_completions(story_id,at) VALUES('high',500)").run();
  assert.equal((await history(reader,true)).stories.at(-1)?.id,'high');
});
