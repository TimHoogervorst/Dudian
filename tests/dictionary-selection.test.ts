import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../src/catalog.ts';
import {dictionarySelection} from '../src/dictionary-selection.ts';
import {practiceSelection,practiceDay} from '../src/practice-exercises.ts';
import {startPractice,showPractice,submitPractice,extendPractice} from '../src/library-practice.ts';
import {setStrength} from '../src/strength.ts';
import {testStore} from './postgres-fixture.ts';

const day=()=>practiceDay('UTC');
test('the Dictionary mixes collections in curriculum order and finds exact matches across levels',async()=>{
  const {matches}=await dictionarySelection({kind:'mixed'},day());
  assert.deepEqual(matches.slice(0,4).map(i=>i.kind),['character','word','character','word']);
  assert.deepEqual([...new Set(matches.map(i=>i.level))],[1,2,3,4,5,6]);
  assert.ok(matches.every((item,i)=>!i||item.level>=matches[i-1].level));
  const term=catalog.libraryItems('word',5)[0].text;
  const search=await dictionarySelection({kind:'mixed',q:term},day());
  assert.equal(search.matches[0].text,term);
  const levels=await dictionarySelection({kind:'word',levels:[2,5]},day());
  assert.deepEqual([...new Set(levels.matches.map(i=>i.level))],[2,5]);
  await assert.rejects(dictionarySelection({kind:'mixed',levels:[7]},day()),/valid Dictionary/);
});

test('scoped alternatives exclude unseen entries and allow Perfect only as an answer option',async()=>{
  const {db}=await testStore();
  const filter={kind:'character' as const,levels:[1],q:'茶',status:'red'};
  await setStrength(db,'character','茶','red');
  await db.prepare('UPDATE item_encounters SET due_at=1').run();
  await setStrength(db,'word','明天','yellow');
  await setStrength(db,'character',catalog.libraryItems('character',2)[0].text,'green');
  assert.equal((await practiceSelection(db,filter,day())).due.size,0);
  assert.deepEqual(await startPractice(db,filter),{emptyMessage:'Keep reading to unlock more practice.'});
  await setStrength(db,'character','水','gold');
  const {due,targets}=await practiceSelection(db,filter,day());
  assert.deepEqual([...due],['茶']);
  assert.deepEqual(targets.map(i=>i.text),['茶']);
  const set=await startPractice(db,filter);
  assert.deepEqual(set.exercise.targets.map(i=>i.text),['茶']);
  assert.deepEqual(set.exercise.options.sort(),['茶','水'].map(t=>catalog.studySense(t)!.meaning).sort());
  assert.equal((await startPractice(db,{kind:'mixed',status:'gold'})).emptyMessage,'Nothing to practice yet.');
  assert.equal((await startPractice(db,{kind:'mixed',status:'gray'})).emptyMessage,'Nothing to practice yet.');
});

test('an overdue Strong entry precedes weaker entries and filtered continuations respect the same scope',async()=>{
  const {db}=await testStore();
  const entries=catalog.libraryItems('character',1).filter(i=>i.text!=='茶').slice(0,13);
  for(const entry of entries)await setStrength(db,'character',entry.text,'green');
  await setStrength(db,'word','明天','green');
  await db.prepare('UPDATE item_encounters SET due_at=1').run();
  await setStrength(db,'character','茶','red');
  const mixed=await startPractice(db,{kind:'mixed'});
  assert.notEqual(mixed.exercise.targets[0].text,'茶');
  const request={kind:'character' as const,status:'green',levels:[1],due:true};
  assert.equal((await practiceSelection(db,request,day())).due.size,13);
  let set=await startPractice(db,request);
  while(set.exercise){
    set=await showPractice(db,set.id);
    assert.ok(set.exercise.targets.every(target=>entries.some(e=>e.text===target.text)));
    set=(await submitPractice(db,set.id,set.index,set.exercise.targets.map((_,i)=>i))).next;
  }
  assert.equal(set.remainingDue,3);
  assert.equal((await practiceSelection(db,request,day())).due.size,3);
  const more=await extendPractice(db,set.id);
  assert.ok(entries.some(i=>i.text===more.exercise.targets[0].text));
});

test('Dictionary practice omits example sentences containing unfamiliar characters',async()=>{
  const {db}=await testStore();
  const sense=catalog.studySense('听')!;
  const paragraphs=[[{text:'听',sense:sense.id,sentence:0},{text:'水。',sentence:0}]];
  await db.prepare('INSERT INTO stories(id,title,content,created_at) VALUES($1,$2,$3,$4)')
    .run('example','Example',JSON.stringify({chapters:[{paragraphs}]}),Date.now());
  await setStrength(db,'character','听','red');
  await setStrength(db,'character','我','yellow');
  const request={kind:'character' as const,q:'听',levels:[1]};
  assert.equal((await startPractice(db,request)).exercise.example,undefined);
  await setStrength(db,'character','水','green');
  assert.equal((await startPractice(db,request)).exercise.example.after,'水。');
});
