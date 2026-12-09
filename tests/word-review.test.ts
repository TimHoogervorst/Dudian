import { testStore } from './postgres-fixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan } from '../src/story-plan.ts';
import { catalogWordReviews,reviewBoundaries,planWordReviews,wordReviewCards } from '../src/word-review.ts';
import { catalogPlan } from '../src/admin/jobs.ts';
import { catalog } from '../src/catalog.ts';
import { chapterCheck,updateCheck,readerChapters } from '../src/chapter-check.ts';
import { storySummary } from '../src/story-summary.ts';
import { setStrength,strengthFor } from '../src/strength.ts';
import {sublevels} from '../src/story-levels.ts';
import {deleteCatalogStory,regeneratePractice} from '../src/admin/stories.ts';

test('catalog reviews cover distinct focus characters, exact sublevel and wider band before background words',()=>{
  const at=(n:number)=>[...sublevels].find(([,level])=>level===n)![0];
  const words=['爸爸',at(1.0),at(1.1),'送','送给','考试'];
  const chapters=[{title:'A gift',paragraphs:[words.map(text=>({text,entry:text,meaning:text}))]}];
  const [round]=catalogWordReviews({difficulty:'medium',chapterCount:1,newCharacters:['送','试'],storyLevel:1.1},chapters);
  assert.deepEqual(new Set(round.words.slice(0,2)),new Set(['考试','送给']));
  assert.deepEqual(round.words.slice(2),['送',at(1.1),at(1.0)]);
});

test('regeneration updates saved practice and coverage, rejects stale answers and deletion survives a signup',async()=>{
  const store=await testStore(),pool=store.db.pool;
  const id='tea-shop';
  const original=await store.story(id);
  const {cards,focus}=await regeneratePractice(pool,id);
  assert.equal(cards,2);assert.ok(focus.length);
  const story=await store.story(id);
  assert.equal(story.title,original.title);
  assert.equal(story.chapters.length,original.chapters.length);
  const question=story.chapters[1].questions![0];
  const answer={action:'answer',question:0,choice:question.correct};
  await assert.rejects(updateCheck(store,id,1,answer),/changed/);
  await updateCheck(store,id,1,{...answer,reviewVersion:story.reviewVersion});
  await regeneratePractice(pool,id);
  assert.equal((await chapterCheck(store,id,1)).questions[0].choice,null);
  await deleteCatalogStory(pool,id);
  await testStore(pool);
  assert.equal((await pool.query('SELECT id FROM stories WHERE id=$1',[id])).rowCount,0);
});

test('catalog rounds use verified vocabulary available at each chapter break',()=>{
  const plan=catalogPlan({storyLevel:6,difficulty:'easy',type:'book',chapterCount:4,characters:['天']});
  const chapters=[['我','今天'],['明天'],['下雨'],['天气']].map(words=>({
    title:'Weather',paragraphs:[words.map(text=>({text,entry:text,meaning:catalog.studySense(text)!.meaning}))]
  }));
  assert.deepEqual(catalogWordReviews(plan,chapters),[
    {chapter:1,words:['今天','明天']},{chapter:3,words:['天气','下雨']}
  ]);
});

test('reader highlights follow Library status for words and their individual characters',async t=>{
  const store=await testStore();
  const story={id:'unseen',title:'Unseen',chapters:[{title:'Reading',paragraphs:[[
    {text:'今天'},{text:'今天'},{text:'。'},{text:'包包',cast:'baobao' as const}]]}]};
  await setStrength(store.db,'word','今天','green');
  await setStrength(store.db,'character','今','yellow');
  assert.deepEqual((await readerChapters(store,story))[0].learningItems,['今']);
  assert.deepEqual((await readerChapters(store,story))[0].unseenItems,['天']);
  await setStrength(store.db,'word','今天','gray');
  await setStrength(store.db,'character','今','red');
  const chapter=(await readerChapters(store,story))[0];
  assert.deepEqual(chapter.unseenItems,['今天','天']);
  assert.deepEqual(chapter.strugglingCharacters,['今']);
  await setStrength(store.db,'character','今','green');
  assert.deepEqual((await readerChapters(store,story))[0].strugglingCharacters,[]);
});

test('two ten-word reviews resume in order and count first answers once',async t=>{
  const store=await testStore();
  const plan=await buildPlan(store,'hard',4);
  const schedules=[[0],[1],[1],[1,3],[1,3],[1,3,5]];
  for(const difficulty of ['easy','medium','hard'] as const){
    for(const [index,expected] of schedules.entries()){
      const selected={...plan,difficulty,chapterCount:index+1};
      assert.deepEqual(reviewBoundaries(selected),expected);
      assert.deepEqual((await planWordReviews(store,selected)).map(round=>round.words.length),
        expected.map(()=>({easy:2,medium:5,hard:10}[difficulty])));
    }
  }
  const rounds=await planWordReviews(store,plan);
  const words=rounds.flatMap(r=>r.words);
  assert.deepEqual(rounds.map(r=>r.words.length),[10,10]);
  assert.equal(new Set(words).size,20);
  const limited=await planWordReviews(store,{...plan,background:words.slice(0,14),newWords:[],reviewWords:[],compound:undefined});
  assert.ok(limited.every(r=>new Set(r.words).size===10));
  assert.equal(new Set(limited.flatMap(r=>r.words)).size,14);
  assert.ok(words.every(w=>[...w].length>1));
  const tokens=words.map(text=>{
    const sense=catalog.get('word',text)!.senses[0];
    return {text,entry:text,meaning:sense.meaning,sense:sense.id};
  });
  const chapter={title:'A visit',paragraphs:[tokens]};
  const questions=rounds.flatMap((r,i)=>wordReviewCards([chapter],r.chapter,r.words,i+1));
  await store.saveStory({id:'visit',title:'A visit',difficulty:'hard',chapters:[{...chapter,questions}]});
  const answer=async (i:number,choice:number)=>await updateCheck(store,'visit',0,{action:'answer',question:i,choice});
  await assert.rejects(()=>answer(10,0),/preceding/);
  for(const i of [9,8,7,6,5,4,3,2,1,0,19,18,17,16,15,14,13,12,11,10]){
    const q=questions[i];
    assert.equal(new Set(q.choices.map(c=>c.en)).size,3);
    const choice=i===0?(q.correct+1)%3:q.correct;
    await answer(i,choice);
    if(i===0){
      const [chapter]=await readerChapters(store,await store.story('visit'));
      assert.deepEqual(chapter.reviews,[{round:1,done:true,available:true},{round:2,done:false,available:true}]);
      assert.ok(chapter.readingDone);
      assert.ok(!('questions' in chapter));
    }
    const score=(await strengthFor(store.db,'word',q.word)).score;
    await answer(i,(choice+1)%3);
    assert.equal((await strengthFor(store.db,'word',q.word)).score,score);
    assert.equal((await chapterCheck(store,'visit',0)).questions[i].choice,choice);
  }
  assert.deepEqual((await storySummary(store,'visit')).wordReview,{correct:19,total:20});
});
