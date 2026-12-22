import test from 'node:test';
import assert from 'node:assert/strict';
import {placementScores,placementView,advancePlacement} from '../src/placement.ts';
import {hskReadingProgress,progressForScores} from '../src/strength.ts';
import {milestoneProgress} from '../src/milestone-progress.ts';
import {catalog} from '../src/catalog.ts';
import {testStore} from './postgres-fixture.ts';

test('all 61 starting levels match the ordinary dictionary calculation',()=>{
  for(let step=0;step<=60;step++){
    const scores=placementScores(step);
    assert.ok(Math.abs(progressForScores(scores)-step/10)<1e-10);
    assert.equal(new Set(scores.map(s=>s.text)).size,scores.length);
  }
  const scores=placementScores(18);
  assert.equal(scores.filter(s=>s.score===1.2).length,1);
  assert.equal(placementScores(20).filter(s=>s.score===6).length,489);
});

test('placement resumes, checks mixed evidence, then seeds the chosen level exactly once',async()=>{
  const {db}=await testStore();
  const part=(zh:string)=>({zh,en:'test'});
  const q={prompt:part('谁'),choices:[part('我'),part('你')],correct:0,word:'水'};
  const chapter={title:'One',paragraphs:[[{text:'水'}]],questions:[q,q]};
  await db.prepare('INSERT INTO stories(id,title,content,created_at) VALUES($1,$2,$3,0)').run('placement','Water',
    JSON.stringify({storyLevel:1,id:'placement',chapters:[chapter,chapter,chapter,chapter]}));
  let state=await placementView(db);
  const advance=async(action:string,value?:number)=>state=await advancePlacement(db,{revision:state.revision,action,value});
  await advance('continue');await advance('experience',1);await advance('questions');await advance('answer',0);
  assert.deepEqual(await placementView(db),state);
  await advance('answer',1);
  assert.equal(state.phase,'questions');
  assert.equal(state.passage!.answers[1].correct,0);
  assert.equal(state.passage!.answers[1].choice,1);
  await advance('continue');
  assert.equal(state.phase,'word');
  assert.equal(state.check!.prompt,'水');
  const targets=new Set<string>();
  while(state.check){
    targets.add(state.check.prompt);
    await advance('answer',state.check.options.indexOf(catalog.studySense(state.check.prompt)!.meaning));
  }
  assert.equal(targets.size,3);
  assert.equal(state.passage!.wordReview!.answers.length,3);
  await advance('continue');
  assert.equal(state.chapter,2);
  assert.deepEqual(state.chapters[0]?.answers.map(a=>a.answer),['我','你']);
  assert.equal(state.chapters[0]?.wordReview?.answers[0].answer,catalog.studySense('水')!.meaning);
  assert.ok(state.chapters[0]?.paragraphs[0][0].pinyin);
  assert.deepEqual((await placementView(db)).chapters.map(c=>c?.answers),state.chapters.map(c=>c?.answers));
  while(state.phase==='reading')await advance('hard');
  assert.equal(state.phase,'result');
  assert.equal(state.chapter,5); // Four completed chapters.
  assert.equal(state.result!.confident,false);
  assert.equal(await hskReadingProgress(db),0);
  const revision=state.revision;
  const confirm=()=>advancePlacement(db,{revision,action:'confirm',value:20});
  await Promise.all([confirm(),confirm()]);
  assert.equal(await hskReadingProgress(db),2);
  assert.equal((await placementView(db)).phase,'done');
  assert.equal((await milestoneProgress(db)).passed,2);
  for(const table of ['milestone_passes','quiz_attempts','chapter_completions','practice_sets','item_encounters'])
    assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).get())!.n,0);
});

test('placement readings use the selected chapter level for pinyin and omit dictionary meanings',async()=>{
  const {db}=await testStore();
  const part={zh:'水',en:'Water'};
  const chapter={title:'Water',paragraphs:[[{text:'水',pinyin:'shuǐ',meaning:'water'}]],questions:[
    {prompt:part,choices:[part,part],correct:0,word:'水'}]};
  for(const level of [2,3]){
    await db.prepare('INSERT INTO stories(id,title,content,created_at) VALUES($1,$2,$3,0)').run('water-'+level,'Water',
      JSON.stringify({storyLevel:level,chapters:[chapter]}));
  }
  await advancePlacement(db,{revision:0,action:'continue'});
  const first=await advancePlacement(db,{revision:1,action:'experience',value:2});
  assert.deepEqual(first.passage?.paragraphs,[[{text:'水',pinyin:'shuǐ'}]]);
  const questions=await advancePlacement(db,{revision:2,action:'questions'});
  assert.ok(questions.check?.readings?.[0][0].pinyin);
  await advancePlacement(db,{revision:3,action:'answer',value:0});
  let review=await advancePlacement(db,{revision:4,action:'continue'});
  while(review.check){
    const value=review.check.options.indexOf(catalog.studySense(review.check.prompt)!.meaning);
    review=await advancePlacement(db,{revision:review.revision,action:'answer',value});
  }
  const second=await advancePlacement(db,{revision:review.revision,action:'continue'});
  assert.deepEqual(second.passage?.paragraphs,[[{text:'水'}]]);
  assert.equal(second.chapters.length,1);
  const next=await advancePlacement(db,{revision:second.revision,action:'questions'});
  assert.equal(next.check?.readings,undefined);
});

test('two different unreadable chapters at the catalog floor finish placement early',async()=>{
  const {db}=await testStore();
  const part={zh:'水',en:'Water'};
  const chapter={paragraphs:[[{text:'水'}]],questions:[{word:'水',prompt:part,choices:[part,part],correct:0}]};
  await db.prepare('INSERT INTO stories(id,title,content,created_at) VALUES($1,$2,$3,0)').run('floor','Floor',
    JSON.stringify({storyLevel:0.5,chapters:[chapter,chapter]}));
  await advancePlacement(db,{revision:0,action:'continue'});
  await advancePlacement(db,{revision:1,action:'experience',value:1});
  await advancePlacement(db,{revision:2,action:'hard'});
  const result=await advancePlacement(db,{revision:3,action:'hard'});
  assert.deepEqual(result.result,{low:0,high:0.5,level:0,confident:true});
});

test('two empty beginner grids offer an adjustable recommendation and replace direct level selection',async()=>{
  const {db}=await testStore();
  await assert.rejects(advancePlacement(db,{revision:0,action:'choose-level'}));
  await advancePlacement(db,{revision:0,action:'quick'});
  const first=await advancePlacement(db,{revision:1,action:'experience',value:1});
  const second=await advancePlacement(db,{revision:2,action:'continue',value:0});
  assert.equal(new Set([...first.grid!,...second.grid!].map(c=>c.text)).size,32);
  const picker=await advancePlacement(db,{revision:3,action:'continue',value:0});
  assert.equal(picker.phase,'result');
  assert.equal(picker.result!.level,0);
  assert.deepEqual(await placementView(db),picker);
  const done=await advancePlacement(db,{revision:picker.revision,action:'confirm',value:25});
  assert.equal(done.phase,'done');
  assert.ok(Math.abs((await hskReadingProgress(db))-2.5)<1e-10);
  assert.equal((await milestoneProgress(db)).passed,2);
});

test('beginners go straight to the reader with an empty dictionary',async()=>{
  const {db}=await testStore();
  await advancePlacement(db,{revision:0,action:'continue'});
  const view=await advancePlacement(db,{revision:1,action:'experience',value:0});
  assert.equal(view.phase,'done');
  assert.equal(await hskReadingProgress(db),0);
});

test('identical reading answers can lead to different chapter levels after word review',async()=>{
  const first=await testStore(),second=await testStore(first.db.pool);
  const part={zh:'水',en:'Water'};
  const chapter={title:'Water',paragraphs:[[{text:'水'}]],questions:[
    {prompt:part,choices:[part,{zh:'茶',en:'Tea'}],correct:0,word:'水'}]};
  for(const level of [2,3]){
    await first.db.prepare('INSERT INTO stories(id,title,content,created_at) VALUES($1,$2,$3,0)').run('water-'+level,'Water',
      JSON.stringify({storyLevel:level,chapters:[chapter,chapter]}));
  }
  for(const [store,correct] of [[first,true],[second,false]] as const){
    let state=await placementView(store.db);
    const advance=async(action:string,value?:number)=>state=await advancePlacement(store.db,{revision:state.revision,action,value});
    await advance('continue');await advance('experience',2);await advance('questions');await advance('answer',0);
    await advance('continue');
    while(state.check){
      const {prompt,options}=state.check;
      const meaning=catalog.studySense(prompt)!.meaning;
      await advance('answer',options.findIndex(option=>(option===meaning)===correct));
    }
    await advance('continue');
    assert.equal(state.passage?.level,correct?3:2);
  }
});
