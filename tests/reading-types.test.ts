import { testStore } from './postgres-fixture.ts';
import {planScenario,scenarioFormat,scenarioSubjects} from '../src/scenarios.ts';
import {catalogPlan} from '../src/admin/jobs.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStory } from '../src/story-generation.ts';
import { confirmedPlan,practicePreview } from '../src/practice-preview.ts';
import { progression,readingOptions,type ReadingFormat } from '../src/reading-types.ts';
import type { StoryPlan } from '../src/story-plan.ts';

test('batch planner preserves lists of facts and explains the field to correct on retry',async()=>{
  const format=scenarioFormat(2.8,4,'早餐购物');
  const scene={layout:'note',situation:'You are shopping for breakfast. At the shop you unfold the list Mum gave you.',purpose:'List',writer:'Mum',
    handwritten:true,decision:'Choose the quantity',facts:['Four people','Two eggs per person']};
  let calls=0;
  const plan=await planScenario(format,async prompt=>{
    ++calls;
    assert.ok(prompt.includes('小白, 小月'));
    if(calls===2)assert.match(prompt,/scenes\[0\]\.facts/);
    return JSON.stringify({goal:'Buy breakfast',scenes:Array.from({length:4},(_,i)=>
      calls===1 && i===0?{...scene,facts:[{}]}:scene)});
  },['小白','小月']);
  assert.equal(calls,2);
  assert.equal(plan.scenes.length,4);
  for(const paper of format.papers){
    assert.ok('marks' in paper);
    assert.ok(paper.marks.length>=1 && paper.marks.length<=5);
    assert.equal(new Set(paper.marks.map(m=>m.mark)).size,paper.marks.length);
    assert.ok(paper.marks.every(m=>!['pinhole','residue','grease'].includes(m.mark)));
  }
  assert.equal(plan.scenes[0].facts,'Four people\nTwo eggs per person');
});

test('milestones, book stages and document pools agree at inclusive boundaries',()=>{
  assert.equal(progression(2.4).find(g=>g.type==='scenario')?.cards[0].unlocked,false);
  assert.equal(progression(2.5).find(g=>g.type==='scenario')?.cards[0].unlocked,true);
  assert.equal(readingOptions(2).stage,'Chapter book');
  const input={chapterCount:3,focusCount:0,characters:[],difficulty:'medium',type:'scenario'};
  assert.throws(()=>catalogPlan({...input,storyLevel:2.4}),/2.5/);
  assert.throws(()=>catalogPlan({...input,storyLevel:2.5,subject:'土豆饼'}),/subject/);
  for(const subject of scenarioSubjects){
    const plan=catalogPlan({...input,subject:subject.zh,storyLevel:subject.level});
    assert.equal(plan.subject?.zh,subject.zh);
    assert.deepEqual(plan.catalogTargets,[]);
    assert.ok(plan.chapterPlan!.names.includes('小月'));
    assert.equal(plan.ceiling,0);
    assert([...subject.characters].every(char=>plan.characters!.available.includes(char)));
  }
});

test('the preview pins the participant count and supports an open subject',async t=>{
  const store=await testStore();

  const first=await practicePreview(store,{difficulty:'easy',chapterCount:1,type:'dialogue'});
  const next=await practicePreview(store,{difficulty:'medium',chapterCount:2,type:'dialogue',previewId:first.id});
  const plan=confirmedPlan(store,next.id,'medium',2,'open');
  assert.deepEqual(plan.format,{type:'dialogue',people:first.options.people});
  assert.equal(plan.subject,undefined);
});

test('chat, recipe and baby book content survives generation, questions and storage',async t=>{
  const store=await testStore();

  const formats:ReadingFormat[]=[{type:'dialogue',people:5},scenarioFormat(2.9,1,'土豆饼'),{type:'book',stage:'Baby book'}];
  for(const format of formats){
    const plan:StoryPlan={format,...(format.type==='scenario'?{storyLevel:2.9}:{}),difficulty:'easy',chapterCount:1,targetWords:40,ceiling:0,
      background:['水','茶','家','什么'],newCharacters:[],newWords:[],reviewWords:[]};
    const count=format.type==='dialogue'?6:4;
    const chapter={title:'Tea',paragraphs:Array.from({length:count},()=>[['茶:1','什么:1','水:1','。']]),translations:Array(count).fill('Tea.'),
      ...(format.type==='dialogue'?{names:['我','妈妈','爸爸','姐姐','弟弟'],speakers:[0,1,2,3,4,1]}:{}),
      ...(format.type==='scenario'?{sections:['ingredients','ingredients','step','step']}:{})};
    const text=(word:string,en:string)=>({zh:[word],en});
    const question={prompt:text('什么','What?'),choices:[text('茶','Tea'),text('水','Water'),text('家','Home')],
      correct:0,word:'茶',paragraph:0,token:0,characters:[]};
    let drafts=0;
    const result=await generateStory(store,plan,async prompt=>{
      if(prompt.startsWith('Plan one coherent'))return JSON.stringify({goal:'Make tea',scenes:[{layout:'recipe',situation:'Guests are coming. You reach for the recipe beside the kettle.',purpose:'Recipe',writer:'Mum',handwritten:true,decision:'Choose the drink',facts:'Tea'}]});
      if(prompt.startsWith('Verify this Scenario'))return '{"valid":true}';
      if(prompt.startsWith('Write a chapter comprehension check'))return JSON.stringify({questions:[question]});
      if(++drafts===2){
        assert.match(prompt,/Revise only chapter 1/);
        return JSON.stringify(chapter);
      }
      const invalid=format.type==='dialogue'?{...chapter,speakers:[0,1]}:
        format.type==='scenario'?{...chapter,sections:['notice']}:chapter;
      return JSON.stringify({title:'Tea',teaser:['茶:1','。'],chapters:[invalid]});
    });
    assert.equal(drafts,format.type==='book'?1:2);
    const saved=await store.story(result.id);
    assert.deepEqual(saved.format,format);
    if(format.type==='scenario'){
      const paper=saved.chapters[0].paper!;
      assert.ok('marks' in paper && paper.marks.length>0);
      assert.deepEqual({marks:paper.marks},format.papers[0]);
    }
    assert.deepEqual(saved.chapters[0].speakers,chapter.speakers);
    assert.deepEqual(saved.chapters[0].sections,chapter.sections);
    assert.equal(saved.chapters[0].questions?.length,3);
    assert.equal(saved.cover?.reference,false);
    assert.match(saved.cover!.prompt,/Chinese brush ink and colored pencil on textured midnight-indigo paper/);
    assert.match(saved.cover!.prompt,format.type==='scenario'?/first document/:format.type==='dialogue'?/learner’s point of view/:/one clear action/);
  }
});
