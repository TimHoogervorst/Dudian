import test from 'node:test';
import assert from 'node:assert/strict';
import {testStore} from './postgres-fixture.ts';
import {resetProgress} from '../src/features/progress-reset.ts';
import {completionFor,finishChapter} from '../src/completion.ts';
import {history} from '../src/history.ts';
import {catalog} from '../src/catalog.ts';
import {chapterCheck,updateCheck} from '../src/chapter-check.ts';
import {createBackend} from '../src/backend.ts';
import {setStrength,recordedStrengths} from '../src/strength.ts';
import {storySummary} from '../src/story-summary.ts';

test('a scoped reset previews and atomically clears both types for one learner',async()=>{
  const store=await testStore(),other=await testStore(store.db.pool);
  const {db}=store;
  const story='tea-shop';
  const band=(await history(store)).stories.find(item=>item.id===story)!.hskLevel!;
  assert.ok(band);
  const char=catalog.libraryItems('character',band)[0].text;
  const word=catalog.libraryItems('word',band)[0].text;
  const retained=catalog.libraryItems('word',band===1?2:1)[0].text;
  await store.move(story,0,1);
  await finishChapter(store,story,0);
  await setStrength(db,'character',char,'gold');
  await setStrength(db,'word',word,'green');
  await setStrength(db,'word',retained,'yellow');
  await setStrength(other.db,'character',char,'green');
  const scope={level:band,type:'both'};
  const preview=await resetProgress(store,scope,false);
  assert.equal(preview.entries,2);
  assert.equal(preview.inProgress,1);
  assert.ok(preview.current>preview.projected);
  assert.deepEqual((await completionFor(store,story)).chapters,[0]);
  await assert.rejects(resetProgress(store,{...scope,revision:'old'},true),/changed/);
  await resetProgress(store,{...scope,revision:preview.revision},true);
  assert.deepEqual(await recordedStrengths(db),[{kind:'word',text:retained,score:1}]);
  assert.equal((await recordedStrengths(other.db))[0].score,6);
  assert.deepEqual(await completionFor(store,story),{chapters:[],finished:false});
  assert.deepEqual(await store.position(story),{chapter:0,paragraph:0});
  assert.equal((await history(store)).stories.find(item=>item.id===story)?.started,false);
});

test('resetting finished stories preserves original activity and awards through a reread',async()=>{
  const store=await testStore(),id='tea-shop',scope={level:'all',type:'library'};
  await finishChapter(store,id,0);
  await finishChapter(store,id,1);
  const scores=await recordedStrengths(store.db);
  const credits=()=>store.db.prepare('SELECT at,badges,local_day FROM story_completions').all();
  const original=await credits();
  const preview=await resetProgress(store,scope,false);
  assert.equal(preview.finished,1);
  await resetProgress(store,{...scope,revision:preview.revision},true);
  assert.deepEqual(await recordedStrengths(store.db),scores);
  assert.deepEqual(await credits(),original);
  assert.equal((await history(store)).stories.find(item=>item.id===id)?.finished,false);
  await finishChapter(store,id,0);
  assert.equal((await finishChapter(store,id,1)).finished,true);
  assert.deepEqual(await credits(),original);
  assert.deepEqual(await recordedStrengths(store.db),scores);
  const summary=await storySummary(store,id);
  assert.equal(summary.award,null);
  assert.deepEqual(summary.badges,[]);
});

test('confirmed resets through the API allow fresh answers and keep milestone passes',async t=>{
  const store=await testStore(),id='reread';
  const word='茶',option={zh:word,en:'Tea'};
  const question={prompt:option,choices:[option],correct:0,paragraph:0,token:0,word,sense:'1',characters:[]};
  await store.saveStory({id,title:'Tea',chapters:[{title:'Tea',questions:[question],
    paragraphs:[[{text:word,sentence:0}]]}]});
  const answer=()=>updateCheck(store,id,0,{action:'answer',choice:0,question:0});
  await answer();
  await store.db.prepare('INSERT INTO milestone_passes(level) VALUES(1)').run();
  await setStrength(store.db,'word','非課程詞','green');
  const app=await createBackend(store.db.pool);
  const base=await app.listen({host:'127.0.0.1',port:0});
  t.after(()=>app.close());
  const post=async(path:string,data:unknown)=>store.fetch(base+'/api/progress-reset/'+path,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  const scope={level:'all',type:'both'};
  assert.equal((await post('preview',{type:'both'})).status,400);
  const response=await post('preview',scope);
  assert.equal(response.status,200);
  const {revision}=await response.json();
  assert.equal((await post('confirm',{...scope,revision})).status,200);
  assert.equal((await recordedStrengths(store.db)).length,0);
  assert.equal((await chapterCheck(store,id,0)).questions[0].choice,null);
  assert.ok(await store.db.prepare('SELECT level FROM milestone_passes WHERE level=1').get());
  await answer();
  const freshScores=await recordedStrengths(store.db);
  assert.ok(freshScores.some(item=>item.text===word && item.score>0));
  await answer();
  assert.deepEqual(await recordedStrengths(store.db),freshScores);
  assert.equal((await storySummary(store,id)).award,null);
});
