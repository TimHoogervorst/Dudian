import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalog} from '../src/catalog.ts';
import {catalogPlan} from '../src/admin/jobs.ts';
import {storyLevels,sublevels,storyVocabulary} from '../src/story-levels.ts';
import {generateReading} from '../src/story-generation.ts';
import {practiceSenses} from '../src/story-senses.ts';
import {history} from '../src/history.ts';
import {testStore} from './postgres-fixture.ts';

const defaults={difficulty:'easy',chapterCount:1,type:'book'};

test('all curriculum characters enter once at their documented sublevel',()=>{
  const table=readFileSync(new URL('../docs/proposed-story-sublevels.md',import.meta.url),'utf8');
  const rows=[...table.matchAll(/^\| ([\d.]+) \| (\d) \| (\d+) \| (.+?) \|\r?$/gm)];
  assert.equal(rows.length,61);
  const seen=new Set<string>();
  rows.forEach(([,level,band,count,description],step)=>{
    const chars=step===60?'':description;
    assert.equal(Number(level),step/10);
    assert.equal(storyLevels[step].band,Number(band));
    assert.equal([...chars].length,Number(count));
    for(const c of chars){
      assert.equal(catalog.characterLevel(c),Number(band));
      assert.equal(sublevels.get(c),Number(level));
      assert.ok(!seen.has(c));seen.add(c);
    }
  });
  assert.equal(seen.size,catalog.list('character').length);
});

test('selection, sense validation and audience labels use their respective level boundaries',()=>{
  for(const [level,label] of [[0,1],[0.5,1],[1,2],[1.5,2],[2.4,3],[5.9,6],[6,6]])
    assert.equal(storyVocabulary(level)!.hskLabel,label);
  const at=(level:number)=>[...sublevels].find(([,v])=>v===level)![0];
  const plan=catalogPlan({...defaults,storyLevel:0.1,characters:[at(0.5)]});
  assert.ok(practiceSenses(at(0.6),plan.characters!));
  assert.equal(practiceSenses(at(0.7),plan.characters!),undefined);
  assert.throws(()=>catalogPlan({...defaults,storyLevel:0.1,characters:[at(0.6)]}));
  const nearBoundary=storyVocabulary(0.8)!;
  assert.ok(nearBoundary.focusPool.includes(at(0.9)));
  assert.ok(!nearBoundary.extra.includes(at(1)));
  for(const level of [0.9,1.9,2.9,3.9,4.9,5.9,6]){
    const vocabulary=storyVocabulary(level)!;
    assert.equal(vocabulary.focusPool,vocabulary.available);
    assert.equal(vocabulary.extra,'');
  }
  const hard=catalogPlan({...defaults,storyLevel:2.4,difficulty:'hard',characters:[...storyLevels[24].focusPool].slice(0,6)});
  assert.equal(hard.ceiling,6);
  assert.ok(practiceSenses(at(2.9),hard.characters!));
  assert.equal(practiceSenses(at(3),hard.characters!),undefined);
  assert.equal(storyVocabulary(6)!.focusPool.length,sublevels.size);
  assert.throws(()=>catalogPlan({...defaults,storyLevel:0.11,characters:['我']}));
});

test('a missing requested character triggers chapter repair before crediting shelf coverage',async()=>{
  const store=await testStore();
  const level=1.5;
  const requested=storyLevels[15].focusPool[0];
  const replacement=[...sublevels].find(([,sublevel])=>sublevel===1.9)![0];
  const plan=catalogPlan({...defaults,storyLevel:level,characters:[requested]});
  const sentence=['我:1',replacement+':1','。'];
  const filler=Array.from({length:12},()=>['我:1','是:1','包包:1','。']);
  const draft={title:'A visit',teaser:['我:1','。'],chapters:[{title:'Visit',paragraphs:[[sentence,...filler]],translations:['I meet Baobao.']}]};
  const bilingual=(zh:string,en:string)=>({zh:[zh],en});
  const question={prompt:bilingual('我','Who?'),choices:[bilingual('我','Me'),bilingual('你','You'),bilingual('是','Yes')],correct:0,paragraph:0,token:1,word:replacement,characters:[replacement]};
  let repairs=0;
  const story=await generateReading(plan,async prompt=>{
    if(prompt.startsWith('Write a chapter comprehension'))return JSON.stringify({questions:[{...question,word:requested,characters:[requested]}]});
    if(prompt.includes('Revise only chapter 1')){
      repairs++;
      return JSON.stringify({...draft.chapters[0],paragraphs:[[['我:1',requested+':1','。'],...filler]]});
    }
    return JSON.stringify(draft);
  });
  assert.equal(repairs,1);
  assert.deepEqual(story.preview.characters.map(c=>c.text),[requested]);
  assert.deepEqual(story.chapters[0].focus,[requested]);
  assert.equal(story.storyLevel,1.5);
  assert.equal(story.targetBand,2);
  await store.saveStory(story);
  assert.deepEqual((await history(store)).stories.find(s=>s.id===story.id)?.hskTags,[2]);
  assert.equal(await store.db.prepare('SELECT id FROM story_levels WHERE id=$1').get(story.id),undefined);
});

test('the first book repairs ordinary out-of-level vocabulary and credits starter reinforcement',async()=>{
  const plan=catalogPlan({...defaults,storyLevel:0,characters:['我']});
  const opening=['我:1','是:1','包包:1','。'];
  const chapter={title:'Hello',paragraphs:[[opening]],translations:['I am Baobao.']};
  const question={prompt:{zh:['我'],en:'Who?'},choices:[{zh:['我'],en:'Me'},{zh:['你'],en:'You'},{zh:['是'],en:'Yes'}],correct:0,paragraph:0,token:0,word:'我',characters:['我']};
  let repaired=false;
  const story=await generateReading(plan,async prompt=>{
    if(prompt.startsWith('Write a chapter comprehension'))return JSON.stringify({questions:[question]});
    if(prompt.includes('Validation feedback:')){
      assert.match(prompt,/ineligible character/);
      repaired=true;
      return JSON.stringify({sentence:opening,translation:chapter.translations[0]});
    }
    return JSON.stringify({title:'Hello',teaser:opening,chapters:[{...chapter,paragraphs:[[['包:1','。']]]}]});
  });
  assert.ok(repaired);
  assert.deepEqual(story.chapters[0].focus,['我']);
  assert.deepEqual(story.preview.wordReview,[]);
  assert.equal(story.targetBand,1);
  assert.equal(story.chapters[0].paragraphs[0][2].cast,'baobao');
});
