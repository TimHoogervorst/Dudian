import test from 'node:test';
import assert from 'node:assert/strict';
import {testStore} from './postgres-fixture.ts';
import {transaction} from '../src/postgres/database.ts';
import {installTutorial,core,dailyCharacters,extras} from '../src/tutorial-content.ts';
import {tutorial,finishTutorialSet} from '../src/tutorial.ts';
import {advancePlacement} from '../src/placement.ts';
import {chapterCheck,updateCheck} from '../src/chapter-check.ts';
import {showPractice,submitPractice} from '../src/library-practice.ts';
import {resetProgress} from '../src/features/progress-reset.ts';
import {hskReadingProgress} from '../src/strength.ts';
import {imageType} from '../src/cover-image.ts';
import {history} from '../src/history.ts';
import {LearnerDatabase} from '../src/postgres/learner-database.ts';

async function beginner(){
  const store=await testStore();
  await transaction(store.db.pool,installTutorial);
  await advancePlacement(store.db,{revision:0,action:'beginner'});
  return store;
}

test('every bundled story has a readable introduction, character cards and both cover themes',async()=>{
  const store=await beginner();
  const rows=await store.db.pool.query(`SELECT s.content,a.status,a.image,a.dark_image FROM stories s
    JOIN story_art a ON s.id=a.id WHERE s.id=ANY($1)`,[[...core,...extras].map(item=>item.id)]);
  assert.equal(rows.rowCount,core.length+extras.length);
  for(const {content, status,image,dark_image} of rows.rows){
    const story=typeof content==='string'?JSON.parse(content):content;
    assert.equal(status,'ready');
    assert.equal(imageType(image),'image/webp');
    assert.equal(imageType(dark_image),'image/webp');
    assert.ok(!image.equals(dark_image));
    assert.ok(story.cover.teaser);
    assert.equal(story.cover.tokens.map((t:{text:string})=>t.text).join(''),story.cover.teaser);
    assert.ok(story.preview.characters.length);
    for(const entry of story.preview.characters){
      assert.ok(entry.pinyin&&entry.meaning,story.id+' '+entry.text);
      assert.ok(story.chapters.some((c:{focus:string[]})=>c.focus.includes(entry.text)),story.id+' '+entry.text);
    }
  }
});

test('complete all five days through ordinary chapter checks and resumable Practice',async()=>{
  const store=await beginner(),db=store.db;
  const view=()=>tutorial(db,{home:true});
  const welcome=await view();
  assert.equal(welcome.status,'welcome');
  assert.deepEqual(welcome.dashboard.stories.map((s:{id:string})=>s.id),[core[0].id,extras[0].id]);
  const run=welcome.run;
  let state=await tutorial(db,{run,action:'start',home:true});
  async function practice(n:number){
    const command={run,action:'exercise' as const,step:state.step,day:state.day};
    const [a,b]=await Promise.all([tutorial(db,command),tutorial(db,command)]);
    assert.ok(a.set);
    assert.equal(a.set,b.set);
    let count=0;
    for(;;){
      const session=await showPractice(db,a.set);
      if(!session.exercise)break;
      const answers=session.answerKey.map((s:string)=>session.exercise.options.indexOf(s));
      count+=answers.length;
      await db.transaction(async()=>{
        const result=await submitPractice(db,a.set,session.index,answers);
        if(!result.next.exercise)await finishTutorialSet(db,a.set);
      });
    }
    assert.equal(count,n);
    state=await view();
  }
  for(const [i,story] of core.entries()){
    if(i){
      assert.equal(state.step,'complete');
      await db.prepare("UPDATE reader_preferences SET tutorial=jsonb_set(tutorial,'{start}',to_jsonb('2024-01-01'::text))").run();
      state=await view();
      assert.equal(state.step,'review');
      await practice(dailyCharacters[i-1].length);
    }
    assert.equal(state.day,i+1);
    assert.equal(state.step,'read');
    const [main,firstExtra]=state.dashboard.stories;
    assert.equal(main.id,story.id);
    assert.equal(main.artStatus,'ready');
    assert.equal(main.focus.length,dailyCharacters[i].length);
    assert.equal(firstExtra.id,extras.find(e=>e.day===i+1)!.id);
    for(const [chapter,c] of story.chapters.entries()){
      const check=await chapterCheck(store,story.id,chapter,true);
      assert.equal(check.questions.length,2);
      for(const [question,q] of c.questions.entries())
        await updateCheck(store,story.id,chapter,{question,choice:q.correct,action:'answer',questionVersion:check.questionVersion,zone:'UTC'});
    }
    state=await view();
    assert.equal(state.step,'practice');
    assert.equal(state.dashboard.stories[0].id,story.id);
    assert.equal(state.dashboard.stories[0].finished,true);
    assert.equal(state.extras[0].day,i+1);
    await practice([5,7,8,10,40][i]);
  }
  assert.equal(state.status,'graduated');
  assert.equal(state.results.filter((r:any)=>r.correct).length,40);
  assert.ok(await hskReadingProgress(db)>=0.2-1e-8);
  assert.ok(JSON.stringify(await history(store)).includes(extras.at(-1)!.id));
  assert.equal(await tutorial(db,{run,action:'dismiss'}),null);
  assert.equal(await view(),null);
});

test('skipping from zero gives exactly 735 points, even when confirmed on two devices',async()=>{
  const {db}=await beginner();
  const {run}=await tutorial(db,{});
  await Promise.all([tutorial(db,{run,action:'skip'}),tutorial(db,{run,action:'skip'})]);
  assert.equal((await db.prepare('SELECT sum(score) AS total FROM reading_strength').get()).total,735);
  assert.equal(await hskReadingProgress(db),0.5);
});

test('skip once, preserve existing credit, partial reset stays skipped, full reset restarts',async()=>{
  const store=await beginner(),db=store.db;
  await db.prepare("INSERT INTO reading_strength(kind,text,score) VALUES('character','我',15)").run();
  const {run}=await tutorial(db,{});
  await tutorial(db,{run,action:'skip'});
  assert.equal(await tutorial(db,{}),null);
  assert.ok(Math.abs((await hskReadingProgress(db))-0.5)<1e-6);
  assert.equal((await db.prepare("SELECT score FROM reading_strength WHERE text='我'").get()).score,15);
  for(const level of [1,'all']){
    const req={level,type:'both'};
    const preview=await resetProgress(store,req,false);
    await resetProgress(store,{...req,revision:preview.revision},true);
    assert.equal((await tutorial(db,{}))?.status,level===1?undefined:'welcome');
  }
  await assert.rejects(tutorial(db,{run,action:'skip'}),/Reopen/);
});

test('placement uses the confirmed level and bypasses accounts from before rollout',async()=>{
  const first=await testStore();
  for(const step of [4,5]){
    const {db}=await testStore(first.db.pool);
    await advancePlacement(db,{revision:0,action:'quick'});
    await advancePlacement(db,{revision:1,action:'experience',value:1});
    await advancePlacement(db,{revision:2,action:'continue',value:0});
    await advancePlacement(db,{revision:3,action:'continue',value:0});
    await advancePlacement(db,{revision:4,action:'confirm',value:step});
    assert.equal((await tutorial(db,{}))?.status,step===4?'welcome':undefined);
  }
  await first.db.prepare('UPDATE reader_preferences SET tutorial=NULL').run();
  await advancePlacement(first.db,{revision:0,action:'beginner'});
  assert.equal(await tutorial(first.db,{}),null);
});

test('a later local date waits for unfinished work, then opens exactly one new day across devices',async()=>{
  const store=await beginner(),db=store.db;
  const other=new LearnerDatabase(db.pool,db.accountId);
  const {run}=await tutorial(db,{});
  await tutorial(db,{run,action:'start'});
  await db.prepare(`UPDATE reader_preferences SET tutorial=jsonb_set(tutorial,'{start}',to_jsonb('2024-01-01'::text))`).run();
  const unfinished=await tutorial(other,{});
  assert.equal(unfinished.step,'read');
  assert.equal(unfinished.day,1);
  for(const [chapter,c] of core[0].chapters.entries()){
    for(const [question,q] of c.questions.entries())
      await updateCheck(store,core[0].id,chapter,{question,choice:q.correct,action:'answer',questionVersion:'tutorial-1'});
  }
  const state=await tutorial(other,{action:'exercise',run,day:1,step:'practice'});
  assert.equal((await tutorial(db,{})).set,state.set);
  for(;;){
    const part=await showPractice(other,state.set);
    if(!part.exercise)break;
    await submitPractice(other,state.set,part.index,part.answerKey.map((s:string)=>part.exercise.options.indexOf(s)));
  }
  await db.transaction(()=>finishTutorialSet(db,state.set));
  const next=await tutorial(other,{zone:'Europe/Amsterdam'});
  assert.equal(next.day,2);
  assert.equal(next.start,next.today);
  assert.equal(next.step,'review');
  assert.deepEqual(next.extras.map((e:{day:number})=>e.day),[2,1]);
  assert.equal((await tutorial(db,{})).day,2);
});
