import test from 'node:test';
import assert from 'node:assert/strict';
import {testStore} from './postgres-fixture.ts';
import {changeScoring,defaultScoring,scoringPreferences} from '../src/scoring-preferences.ts';
import {chapterCheck,readerChapters,updateCheck} from '../src/chapter-check.ts';
import {finishChapter} from '../src/completion.ts';
import {openStory} from '../src/history.ts';
import {startPractice,submitPractice} from '../src/library-practice.ts';
import {storySummary} from '../src/story-summary.ts';
import type {ChapterQuestion} from '../src/store.ts';

function fixture(id:string){
  const prompt={zh:'茶',en:'Tea'};
  const card:ChapterQuestion={prompt,choices:[prompt,{zh:'水',en:'Water'}],correct:0,word:'茶',characters:[],sense:1,paragraph:0,token:0};
  return {id,title:id,chapters:[{title:'Tea',focus:['茶'],paragraphs:[[{text:'茶'},{text:'花'}]],
    questions:[card,{...card,reviewRound:1}]}]};
}

test('switching off remembers choices, resetting restores defaults, and started Library Practice keeps its rates',async()=>{
  const {db}=await testStore();
  await assert.rejects(changeScoring(db,{practiceGain:2}),/Enable custom scoring/);
  await changeScoring(db,{enabled:true});
  await assert.rejects(changeScoring(db,{practiceGain:0}),/valid scoring/);
  await changeScoring(db,{practiceGain:1.5});
  const {id,exercise}=await startPractice(db,{kind:'character',words:['水']});
  await changeScoring(db,{enabled:false});
  assert.equal((await scoringPreferences(db)).practiceGain,1.5);
  const standard=await startPractice(db,{kind:'character',words:['水']});
  const answer=await submitPractice(db,id,0,[exercise!.options.indexOf('water')]);
  assert.equal(answer.next.results![0].points,0.75);
  assert.equal((await submitPractice(db,standard.id,0,[standard.exercise!.options.indexOf('water')])).next.results![0].points,0.5);
  assert.deepEqual(await changeScoring(db,{reset:true}),{...defaultScoring,confirmed:true});
});

test('reviews keep original question indices and scoring when comprehension is hidden',async()=>{
  const store=await testStore(),story=fixture('reviews-only');
  await store.saveStory(story);
  await changeScoring(store.db,{enabled:true});
  await changeScoring(store.db,{comprehension:false});
  await changeScoring(store.db,{storyGain:1.5});
  await openStory(store,story.id);
  await changeScoring(store.db,{reset:true});
  const check=await chapterCheck(store,story.id,0);
  assert.deepEqual(check.questions.map(q=>q.questionIndex),[1]);
  await assert.rejects(updateCheck(store,story.id,0,{action:'answer',question:0,choice:0}),/disabled/);
  await assert.rejects(finishChapter(store,story.id,0),/Answer the chapter/);
  assert.equal((await updateCheck(store,story.id,0,{action:'answer',question:1,choice:0})).completion.finished,true);
  const result=await storySummary(store,story.id);
  assert.equal(result.quiz,undefined);
  assert.deepEqual(result.wordReview,{correct:1,total:1});
  assert.equal(result.characterGains.highlights.find(item=>item.text==='茶')?.points,2.7);
});

test('reading-only chapters earn passage credit and no-loss comprehension never turns passage gains into penalties',async()=>{
  const store=await testStore();
  await changeScoring(store.db,{enabled:true});
  await changeScoring(store.db,{wordReview:false});
  await changeScoring(store.db,{storyLoss:0});
  const quiz=fixture('comprehension-only');
  await store.saveStory(quiz);
  assert.equal((await chapterCheck(store,quiz.id,0)).questions.length,1);
  await updateCheck(store,quiz.id,0,{action:'answer',question:0,choice:1});
  const missed=await storySummary(store,quiz.id);
  assert.equal(missed.award!.awarded,0);
  assert.equal(missed.award!.multiplier,0);
  assert.equal(missed.award!.penalties,0);
  await changeScoring(store.db,{comprehension:false});
  const reading=fixture('reading-only');
  await store.saveStory(reading);
  const [chapter]=await readerChapters(store,reading);
  assert.equal(chapter.hasCheck,false);
  assert.deepEqual(chapter.reviews,[]);
  assert.equal((await finishChapter(store,reading.id,0)).finished,true);
  const result=await storySummary(store,reading.id);
  assert.equal(result.quiz,undefined);
  assert.equal(result.wordReview,undefined);
  assert.equal(result.award!.multiplier,1);
  assert.equal(result.award!.awarded,1.75);
});
