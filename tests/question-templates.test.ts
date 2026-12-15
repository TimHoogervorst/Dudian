import test from 'node:test';
import assert from 'node:assert/strict';
import {testStore} from './postgres-fixture.ts';
import {generateQuestions} from '../src/quiz-generation.ts';
import {regenerateQuestions} from '../src/admin/stories.ts';
import {chapterCheck,updateCheck} from '../src/chapter-check.ts';
import {storySummary} from '../src/story-summary.ts';
import {advancePlacement} from '../src/placement.ts';

const chapter={title:'Tea',paragraphs:[[{text:'茶',entry:'茶',sense:1,sentence:0}]]};
const enChoices=['Tea','Coffee','Water'].map(en=>({en}));
const blank={template:'meaning-in-context',prompt:{en:'What goes in “喝___”?',zh:['喝','___','？']},
  choices:enChoices,word:'茶',characters:[],correct:0,paragraph:0,token:0};
const plan={difficulty:'easy' as const,newWords:[],newCharacters:[],reviewWords:[]};
const write=async()=>JSON.stringify({questions:[blank]});

test('one question replacement cannot repeat an existing sibling prompt',async()=>{
  const siblings=await generateQuestions(chapter,plan,['喝','茶'],write);
  let attempts=0;
  const [replacement]=await generateQuestions(chapter,plan,['喝','茶'],async prompt=>{
    assert.ok(prompt.includes(blank.prompt.en));
    if(!attempts++)return write();
    return JSON.stringify({questions:[{...blank,prompt:{en:'What does 茶 mean?',zh:['茶','？']}}]});
  },undefined,1,siblings);
  assert.equal(attempts,2);
  assert.equal(replacement.prompt.zh,'茶？');
});

test('blank prompt retry identifies the question and recovers at both display levels',async()=>{
  const first={...blank,prompt:{en:'What does “茶” mean?',zh:['茶','？']}};
  for(const storyLevel of [0.5,0.6]){
    const prompts:string[]=[];
    const questions=await generateQuestions(chapter,{...plan,storyLevel},['喝','茶'],async prompt=>{
      prompts.push(prompt);
      const en=prompts.length===1?'喝___？':blank.prompt.en;
      return JSON.stringify({questions:[first,{...blank,prompt:{...blank.prompt,en}}]});
    },undefined,2);
    assert.equal(prompts.length,2);
    assert.match(prompts[1],/Question 2 \(meaning-in-context\).*prompt\.en.*English question.*Chinese excerpt.*___/);
    assert.deepEqual(questions.map(q=>q.prompt.en),[first.prompt.en,blank.prompt.en]);
  }
});

test('failed retries distinguish missing and malformed English prompts',async()=>{
  let calls=0;
  await assert.rejects(generateQuestions(chapter,plan,['喝','茶'],async prompt=>{
    if(calls===1)assert.match(prompt,/prompt\.en is missing/);
    if(calls===2)assert.match(prompt,/prompt\.en must be a string/);
    const en=[undefined,[], ''][calls++];
    return JSON.stringify({questions:[{...blank,prompt:{...blank.prompt,en}}]});
  }),/Attempt 3.*Question 1 \(meaning-in-context\).*prompt\.en is empty/);
  assert.equal(calls,3);
});

test('reader and placement use English through 0.5 and English meanings for blanks at 0.6',async()=>{
  for(const level of [0.5,0.6]){
    const store=await testStore(),id='tea-'+level;
    const [question]=await generateQuestions(chapter,{...plan,storyLevel:level},['喝','茶'],write);
    await store.saveStory({id,title:'Tea',storyLevel:level,chapters:[{...chapter,questions:[question]}]});
    const [shown]=(await chapterCheck(store,id,0)).questions;
    assert.equal(shown.prompt.zh,level===0.6?'喝___？':undefined);
    assert.deepEqual(shown.choices.map(c=>c.en),['Tea','Coffee','Water']);
    await advancePlacement(store.db,{revision:0,action:'continue'});
    await advancePlacement(store.db,{revision:1,action:'experience',value:1});
    const placed=await advancePlacement(store.db,{revision:2,action:'questions'});
    assert.equal(placed.check?.prompt,level===0.5?blank.prompt.en:'喝___？');
    assert.deepEqual(placed.check?.options,['Tea','Coffee','Water']);
    await updateCheck(store,id,0,{action:'answer',choice:0,question:0});
    assert.ok((await storySummary(store,id)).award!.awarded>0);
  }
});

test('draft replacement preserves published questions and finished scores',async()=>{
  const store=await testStore(),id='replacement';
  const part={zh:'茶',en:'Tea'};
  const old={prompt:part,choices:[part],word:'茶',sense:1,characters:[],correct:0,paragraph:0,token:0};
  await store.saveStory({id,title:id,storyLevel:0.5,chapters:[0,1].map(()=>({...chapter,questions:[old,{...old,reviewRound:1}]}))});
  for(const i of [0,1])for(const question of [0,1])await updateCheck(store,id,i,{action:'answer',choice:0,question});
  const before=await storySummary(store,id);
  const replace=async()=>JSON.stringify({questions:[{...blank,prompt:{en:blank.prompt.en}}]});
  let calls=0;
  await assert.rejects(regenerateQuestions(store.db.pool,id,async()=>{
    if(++calls===2)throw Error('interrupted');
    return replace();
  }),/interrupted/);
  assert.equal((await chapterCheck(store,id,0)).questions[0].choice,0);
  assert.deepEqual(await regenerateQuestions(store.db.pool,id,replace),{questions:2});
  for(const i of [0,1]){
    const check=await chapterCheck(store,id,i);
    assert.equal(check.completion.finished,true);
    assert.deepEqual(check.questions.map(q=>q.choice),[0,0]);
  }
  assert.deepEqual(await storySummary(store,id),before);
});
