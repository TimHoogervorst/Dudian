import { testStore } from './postgres-fixture.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../src/catalog.ts';
import { seeItem } from '../src/encounters.ts';
import { setStrength } from '../src/strength.ts';
import { milestoneProgress } from '../src/milestone-progress.ts';
import { discardTest,generateTest,preparation,saveDraft,startTest,submitTest,testView } from '../src/milestone-test.ts';
import { createApp } from '../src/server.ts';

async function addMaterial(db:import('../src/postgres/learner-database.ts').LearnerDatabase,level:number){
  const text=(zh:string)=>({zh,en:({'我':'I','你':'You','他':'He'})[zh]??'English'});
  const questions=['我','你'].map((zh,i)=>({template:i?'meaning-in-context':'event-detail',prompt:text(zh),choices:['我','你','他'].map(text),correct:0}));
  for(const kind of ['book','dialogue','scenario']){
    const count=kind==='book'?3:kind==='dialogue'?14:5;
    const paragraphs=Array.from({length:count},()=>[{text:'我',pinyin:'wǒ'}]);
    const chapter={title:'Station',paragraphs,questions:[...questions,{reviewRound:1}],
      ...(kind==='dialogue'?{names:['小白','小月'],speakers:paragraphs.map((_,i)=>i%2)}:{}),
      ...(kind==='scenario'?{sections:['greeting','body','body','body','signature']}:{})};
    const id=kind+level;
    await db.pool.query('INSERT INTO stories VALUES($1,$2,$3,0)',[id,id,JSON.stringify({id,title:id,
      storyLevel:level-0.2,format:{type:kind},chapters:kind==='scenario'?[chapter]:[chapter,{...chapter,title:'Home'},{...chapter,title:'Return'}]})]);
  }
}

test('a reached score checks coverage before assembly and preserves a saved attempt when source material disappears',async t=>{
  const {db}=await testStore();
  const chars=catalog.libraryItems('character',1);
  for(const kind of ['character','word'] as const)
    for(const {text} of catalog.libraryItems(kind,1))await setStrength(db,kind,text,'green');
  await setStrength(db,'character',chars[0].text,'gray');
  const progress=await milestoneProgress(db);
  assert.equal(progress.milestone,1);
  assert(progress.level<1);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM milestone_characters').get())!.n,0);
  await assert.rejects(generateTest(db,2),/requirements/);
  assert.equal((await preparation(db,1)).available,false);
  await addMaterial(db,1);
  await db.pool.query("UPDATE stories SET content=jsonb_set(content,'{storyLevel}','1.0') WHERE id='book1'");
  assert.equal((await preparation(db,1)).available,false);
  await db.pool.query("UPDATE stories SET content=jsonb_set(content,'{storyLevel}','0.9') WHERE id='book1'");
  assert.equal((await preparation(db,1)).available,true);
  const id=await generateTest(db,1);
  await db.pool.query("DELETE FROM stories WHERE id='book1'");
  assert.equal((await preparation(db,1)).attempt?.id,id);
  assert.equal((await startTest(db,id)).sections.length,10);
  assert.equal(progress.passed,0);
});

test('a milestone attempt resumes, grades matching pairs, retries and passes without learning evidence',async t=>{
  const {db}=await testStore();
  await db.prepare('UPDATE milestone_progress SET reached=2').run();
  for(const level of [1,2])for(const {text} of catalog.libraryItems('character',level))await seeItem(db,text,1);
  const evidence=async ()=>await Promise.all(['reading_strength','score_changes','item_encounters','milestone_characters'].map(async table=>
    await db.prepare('SELECT * FROM '+table+' AS evidence ORDER BY to_jsonb(evidence)::text').all()));
  await milestoneProgress(db);
  const before=await evidence();
  await assert.rejects(generateTest(db,1),/Waiting for more/);
  await addMaterial(db,1);
  const [id,duplicate]=await Promise.all([generateTest(db,1),generateTest(db,1)]);
  assert.equal(id,duplicate);
  const intro=await testView(db,id);
  assert.equal(intro.status,'ready');
  assert.equal(intro.sections.length,10);
  assert.deepEqual(intro.sections.filter(s=>s.kind!=='Practice').map(s=>s.kind),['Book','Dialogue','Book','Book','Dialogue']);
  const wordPractice=intro.sections.filter(s=>s.kind==='Practice');
  assert.equal(wordPractice.length,5);
  for(const section of wordPractice)assert.equal(section.tasks.length,5);
  assert.equal(intro.sections.reduce((n,s)=>n+s.tasks.length,0),35);

  const meanings=intro.sections[0].tasks.find(q=>q.prompt?.text==='你');
  assert.deepEqual(meanings?.options.map(o=>typeof o==='string'?o:o.text),['I','You','He']);
  assert.equal(intro.sections[0].lines.length,3);
  assert(intro.sections[0].lines[0].tokens?.every(t=>!('meaning' in t)));
  assert.equal(intro.sections.find(s=>s.kind==='Dialogue')?.speakers?.length,14);
  for(const section of intro.sections){

    if(section.kind==='Dialogue')assert.equal(section.names?.length,2);
    if(section.kind==='Scenario')assert.deepEqual(section.sections,['greeting','body','body','body','signature']);
  }
  assert.equal((await db.prepare('SELECT count(*) AS n FROM stories').get())!.n,4);

  async function run(id:string,readingMistakes:number,practiceMistakes:number){
    const sections=JSON.parse(String((await db.prepare('SELECT sections FROM milestone_tests WHERE id=$1').get(id))!.sections));
    const view=await startTest(db,id);
    assert.equal(view.position,-1);
    await saveDraft(db,id,0,0,[0]);
    await saveDraft(db,id,-1);
    assert.equal((await testView(db,id)).position,-1);
    assert.deepEqual((await testView(db,id)).answers[0].answers,[0]);
    for(let section=sections.length-1;section>=0;section--){
      const s=sections[section];
      for(const task of view.sections[section].tasks.keys()){
        const e=s.exercises[task];
        const answers=e?e.targets.map((item:{meaning:string})=>e.options.indexOf(item.meaning)):[s.questions[task].correct];
        if(!e&&readingMistakes>0){
          answers[0]=(answers[0]+1)%s.questions[task].choices.length;
          readingMistakes--;
        }else if(e?.type==='match'&&practiceMistakes>=2){
          [answers[0],answers[1]]=[answers[1],answers[0]];
          practiceMistakes-=2;
        }else if(e?.type==='choice'&&practiceMistakes%2===1){
          answers[0]=(answers[0]+1)%e.options.length;
          practiceMistakes--;
        }
        await saveDraft(db,id,section,task,answers);
      }
    }
    assert.equal((await testView(db,id)).position,0);
    assert(!('mistakes' in await testView(db,id)));
    const result=await submitTest(db,id);
    assert.deepEqual(await submitTest(db,id),result);
    return result;
  }
  const failed=await run(id,2,4);
  assert.equal(failed.status,'failed');
  assert.equal(failed.reading.mistakes,2);
  assert.equal(failed.practice.mistakes,4);
  const readingFailure=await run(await generateTest(db,1),4,2);
  assert.equal(readingFailure.status,'failed');
  assert.equal(readingFailure.reading.mistakes,4);
  assert.equal(readingFailure.practice.mistakes,2);
  const retry=await generateTest(db,1);
  assert.notEqual(id,retry);
  const passed=await run(retry,3,3);
  assert.equal(passed.status,'passed');
  assert.equal(passed.mistakes,6);
  assert.equal(passed.reading.mistakes,3);
  assert.equal(passed.practice.mistakes,3);
  assert.equal((await milestoneProgress(db)).milestone,2);
  await discardTest(db,retry);
  assert.equal((await milestoneProgress(db)).passed,1);
  await addMaterial(db,2);
  const [retake,nextLevel]=await Promise.all([generateTest(db,1),generateTest(db,2)]);
  assert.notEqual(retake,nextLevel);
  assert.equal((await preparation(db,2)).attempt?.id,nextLevel);
  assert.equal((await startTest(db,retake)).practiceRetake,true);
  await saveDraft(db,retake,0,0,[1]);
  await saveDraft(db,retake,0,0,[0]);
  assert.deepEqual((await testView(db,retake)).answers[0].answers,[0]);
  const blank=await submitTest(db,retake);
  assert.equal(blank.status,'failed');
  assert.equal(blank.mistakes,0);
  assert(blank.unanswered>0);
  assert.equal((await milestoneProgress(db)).passed,1);
  assert.deepEqual(await evidence(),before);
});

test('dashboard and Progression share a capped score and attempt while formats follow earned progress',async t=>{
  const store=await testStore();
  const {db}=store;
  for(const level of [1,2])for(const kind of ['character','word'] as const){
    for(const {text} of catalog.libraryItems(kind,level)){
      await setStrength(db,kind,text,'green');
      await seeItem(db,text,1);
    }
  }
  await addMaterial(db,1);
  const id=await generateTest(db,1);
  const server=await createApp(store.db.pool);
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));});
  const base='http://127.0.0.1:'+server.address()!.port+'/api/';
  const get=async(path:string)=>(await store.fetch(base+path)).json();
  const home=await get('reading-progress'),progression=await get('progression');
  assert.equal(home.level,1);
  assert.equal(home.attempt.id,id);
  assert.deepEqual(home.attempt,progression.attempt);
  assert.equal(progression.level,1);
  assert(progression.groups.flatMap(group=>group.cards).some(card=>card.threshold===2&&card.unlocked));
  const path='milestone-tests/'+id;
  assert.equal((await get(path)).status,'ready');
  await store.fetch(base+path+'/start',{method:'POST'});
  const active=await get(path);
  assert.equal(active.status,'active');
  assert.equal(active.sections[0].tasks[0].correct,undefined);
  assert.equal(active.sections[0].tasks[0].explanation,undefined);
});
