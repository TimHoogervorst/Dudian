import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../src/catalog.ts';
import {catalogPlan} from '../src/admin/jobs.ts';
import {generateReading} from '../src/story-generation.ts';
import {resolveStorySenses} from '../src/story-senses.ts';
import {recordAction} from '../src/word-actions.ts';
import {testStore} from './postgres-fixture.ts';

const request={storyLevel:1.1,difficulty:'easy',chapterCount:2,type:'dialogue',characters:['啡','迎']};

test('repairing an invented personal name gives the writer the exact assigned tokens',async()=>{
  const plan=catalogPlan(request);
  const chapter={title:'A chat',paragraphs:[[['NAME@小雨','。']]],translations:['It is Xiaoyu.']};
  const candidate={title:'A chat',chapters:[chapter,chapter],teaser:['我:1','。']};
  let repair='';
  await assert.rejects(generateReading(plan,async prompt=>{
    repair=prompt;
    throw Error('Captured repair');
  },undefined,undefined,undefined,{candidate,save:async()=>{}}),/Captured repair/);
  assert.match(repair,/Unassigned personal name 小雨/);
  for(const name of plan.chapterPlan!.names)assert.ok(repair.includes(name+'@name'));
});

test('compound companions share a chapter and consume one distinct focus slot',()=>{
  const plan=catalogPlan(request);
  assert.deepEqual(plan.chapterPlan?.focus,[['啡','咖'],['迎']]);
  assert.equal(plan.ceiling,3);
  assert.equal(catalogPlan({...request,characters:['啡','咖']}).ceiling,2);
  assert.throws(()=>catalogPlan({...request,chapterCount:1}),/Companion characters exceed/);
});

test('the resolver can select the book classifier by its stable ID',async()=>{
  const plan=catalogPlan(request);
  const draft={teaser:['本']};
  const sense=catalog.get('word','本')!.senses.find(s=>s.meaning.includes('classifier for books'))!;
  await resolveStorySenses(draft,plan.characters!,async prompt=>{
    const [item]=JSON.parse(prompt.split('\n').at(-1)!);
    assert.ok(item.choices.some((s:any)=>s.id===sense.id && s.pinyin===sense.pinyin));
    return JSON.stringify({selections:[{id:item.id,sense:sense.id}]});
  },true);
  assert.deepEqual(draft.teaser,['本:9']);
});

test('an unresolved teaser is repaired independently after malformed sense replies',async()=>{
  const plan=catalogPlan({...request,chapterCount:1,characters:['迎']});
  const names=plan.chapterPlan!.names;
  const sentence=['欢迎:1','。'];
  const chapter={title:'Hello',names,speakers:Array.from({length:6},(_,i)=>i%names.length),
    paragraphs:Array.from({length:6},()=>[sentence]),translations:Array(6).fill('Welcome.')};
  let attempts=0,repairs=0;
  const story=await generateReading(plan,async prompt=>{
    if(prompt.startsWith('Select the dictionary')){attempts++;return '{}';}
    if(prompt.includes('Return only {"teaser":[...]} based on')){
      repairs++;
      return JSON.stringify({teaser:sentence});
    }
    if(prompt.startsWith('Write a chapter comprehension')){
      const bilingual=(zh:string,en:string)=>({zh:[zh],en});
      return JSON.stringify({questions:[{prompt:bilingual('我','Who?'),choices:[bilingual('你','You'),
        bilingual('我','Me'),bilingual('是','Yes')],correct:1,paragraph:0,token:0,word:'欢迎',characters:['迎']}]});
    }
    return JSON.stringify({title:'Hello',chapters:[chapter],teaser:['得','。']});
  });
  assert.equal(attempts,4);
  assert.equal(repairs,1);
  assert.equal(story.cover.teaser,'欢迎。');
});

test('resume repairs only the overflowing sentence and keeps named and general tokens usable',async()=>{
  const plan=catalogPlan(request);
  const names=plan.chapterPlan!.names;
  function chapter(word:string){
    return {title:'A chat',names,speakers:Array.from({length:6},(_,i)=>i%names.length),
      paragraphs:[[[names[0]+'@name',word+':1','得','。']],...Array.from({length:5},()=>[['我:1','。']])],
      translations:Array(6).fill('We chat.')};
  }
  const draft={title:'A chat',chapters:[chapter('咖啡'),chapter('欢迎')],teaser:['小白@name','我:1','。']};
  draft.chapters[1].paragraphs[1]=[['得','。']];
  let saved:any,locations:any[];
  const save=async(candidate:any,fallbacks:any[])=>{saved=structuredClone(candidate);locations=fallbacks;};
  await assert.rejects(generateReading(plan,async prompt=>{
    if(prompt.startsWith('Select the dictionary')){
      const items=JSON.parse(prompt.split('\n').at(-1)!);
      return JSON.stringify({selections:items.map(({id}:any)=>({id,sense:null}))});
    }
    if(prompt.includes('Replace only sentence'))throw Error('Writer interrupted');
    return JSON.stringify(draft);
  },undefined,undefined,undefined,{save}),/Writer interrupted/);

  const original=structuredClone(saved.chapters[0]);
  let repairs=0;
  const story=await generateReading(plan,async prompt=>{
    if(prompt.includes('Replace only sentence 1 in paragraph 2 of chapter 2')){
      repairs++;
      return JSON.stringify({sentence:['我:1','。'],translation:'It is me.'});
    }
    assert.match(prompt,/^Write a chapter comprehension/);
    const word=prompt.includes('1=咖啡')?'咖啡':'欢迎';
    const bilingual=(zh:string,en:string)=>({zh:[zh],en});
    return JSON.stringify({questions:[{prompt:bilingual('我','Who?'),choices:[
      bilingual('我','Me'),bilingual('你','You'),bilingual('是','Yes')],correct:0,paragraph:0,token:1,word,characters:[]}]});
  },undefined,undefined,undefined,{candidate:saved,save});
  assert.equal(repairs,1);
  assert.deepEqual(saved.chapters[0],original);
  assert.deepEqual(locations!.map(f=>f.location),['c1-p1-s1-t3','c2-p1-s1-t3']);
  assert.equal(story.cover.tokens[0].cast,'person');
  assert.deepEqual(story.chapters[1].focus,['迎']);
  assert.ok(story.chapters.every(c=>c.questions.every(q=>q.word!=='得')));

  const store=await testStore();
  await store.saveStory(story);
  const action={storyId:story.id,chapter:0,paragraph:0,token:2,kind:'lookup' as const,id:'general'};
  const lookup=await recordAction(store,action);
  assert.equal(lookup.meaning,catalog.studySense('得')!.meaning);
  assert.equal(lookup.sense,undefined);
  assert.equal(lookup.pinyin,undefined);
  assert.equal((await recordAction(store,{...action,token:0,id:'person'})).meaning,'Character in this story');
});
