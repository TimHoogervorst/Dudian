import { testStore } from './postgres-fixture.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startPractice,practiceView,showPractice,submitPractice,extendPractice } from '../src/library-practice.ts';
import { catalog } from '../src/catalog.ts';
import { matchingRounds } from '../src/practice-exercises.ts';
import { seeItem } from '../src/encounters.ts';
import { setStrength,strengthFor } from '../src/strength.ts';

test('beginner practice tests the preferred sense and uses examples annotated for that sense',async t=>{
  const {db}=await testStore();
  const primary=catalog.studySense('听')!;
  const senses=catalog.get('character','听')!.senses;
  const archaic=senses.find(s=>s.pinyin==='yǐn')!;
  const can=senses.find(s=>s.meaning.includes('a can'))!;
  const paragraphs=[archaic,can,primary].map(s=>[
    {text:'听',sense:s.id,sentence:0},{text:s.id===primary.id?'音乐。':'。',sentence:0}
  ]);
  await db.prepare('INSERT INTO stories(id,title,content,created_at) VALUES($1,$2,$3,$4)')
    .run('readings','Readings',JSON.stringify({chapters:[{paragraphs}]}),Date.now());
  const session=await startPractice(db,{kind:'character',words:['听']});
  assert.equal(session.exercise!.targets[0].pinyin,'tīng');
  assert.deepEqual(session.exercise!.example,{before:'',target:'听',after:'音乐。'});
  const answer=session.exercise!.options.indexOf('to listen to; to hear');
  assert((await submitPractice(db,session.id,0,[answer])).feedback[0].correct);
  assert.equal(catalog.get('character','听',archaic.id)!.senses.find(s=>s.id===archaic.id)?.meaning,'smile (archaic)');
});

test('a matching board checks all rows once, persists progress, and rejects partial or changed submissions',async t=>{
  const {db}=await testStore();
  const words=['朋友','水','学生','银行','茶'];
  for(const text of ['朋友','学生'])await seeItem(db,text,1,true);
  const set=await startPractice(db,{kind:'word',words});
  const board=set.exercise!;
  assert.equal(board.type,'match');
  assert.equal(board.targets.length,5);
  const answers=board.targets.map(item=>{
    const senses=catalog.get('word',item.text)!.senses;
    return board.options.findIndex(option=>senses.some(s=>s.meaning===option));
  });
  assert.equal(new Set(answers).size,5);
  [answers[0],answers[1]]=[answers[1],answers[0]];
  await assert.rejects(()=>submitPractice(db,set.id,0,answers.slice(1)),/every entry/);
  assert.equal((await strengthFor(db,'word',words[0])).score,null);
  const checked=await submitPractice(db,set.id,0,answers);
  assert.deepEqual(checked.feedback.map(row=>row.correct),[false,false,true,true,true]);
  assert.deepEqual(checked.next.results!.map(row=>row.points),[-0.5,-0.5,0.5,0.5,0.5]);
  assert.deepEqual(await practiceView(db,set.id),checked.next);
  assert.deepEqual(await submitPractice(db,set.id,0,answers),checked);
  await assert.rejects(()=>submitPractice(db,set.id,0,[...answers].reverse()),/already been checked/);
});

test('only tap matching accepts a reused translation and scores each target once',async()=>{
  const {db}=await testStore();
  const set=await startPractice(db,{kind:'mixed',words:['水','茶','猫']});
  assert.equal(set.exercise.type,'match');
  const answers=set.answerKey.map(meaning=>set.exercise.options.indexOf(meaning));
  answers[0]=answers[1];
  await assert.rejects(submitPractice(db,set.id,0,answers),/every entry/);
  await assert.rejects(submitPractice(db,set.id,0,answers.slice(1),'UTC',true),/every entry/);
  const checked=await submitPractice(db,set.id,0,answers,'UTC',true);
  assert.deepEqual(checked.feedback.map(row=>row.correct),[false,true,true]);
  assert.deepEqual(checked.next.results.map(row=>row.points),[-.5,.5,.5]);
  assert.deepEqual(await submitPractice(db,set.id,0,answers,'UTC',true),checked);
});

test('one entry starts a choice and grades only its target',async t=>{
  const {db}=await testStore();
  const set=await startPractice(db,{kind:'character',words:['水']});
  const ex=set.exercise!;
  assert.equal(ex.type,'choice');
  assert.equal(ex.targets[0].text,'水');
  assert.equal(ex.options.length,6);
  assert.equal(new Set(ex.options).size,6);
  const checked=await submitPractice(db,set.id,0,[ex.options.indexOf('water')]);
  assert(checked.feedback[0].correct);
  assert.equal((await strengthFor(db,'character','水')).score,0.5);
  assert.equal(checked.next.results!.length,1);
  assert.equal(checked.next.remainingDue,0);
});

test('random boards use surplus targets and never appear back to back',()=>{
  for(const count of [0,8,15,18,19,23,27,31,100]){
    for(let i=0;i<30;i++){
      const rounds=matchingRounds(count);
      assert.equal(rounds.size>=Math.max(0,Math.min(2,Math.floor((count-15)/4))),true);
      assert(rounds.size<=4);
      assert(rounds.size*4<=Math.max(0,count-15));
      for(const round of rounds)assert(round>=0&&round<15&&!rounds.has(round+1));
    }
  }
});

test('fifteen rounds combine formats and continue only with fresh overdue targets',async t=>{
  const {db}=await testStore();
  const overdue=catalog.libraryItems('character',1).slice(0,34);
  for(const {text} of overdue){
    await db.prepare("INSERT INTO reading_strength(kind,text,score) VALUES('character',$1,1)").run(text);
    await seeItem(db,text,1,true);
  }
  let set=await startPractice(db,{kind:'mixed',level:1});
  const firstId=set.id;
  assert.equal(set.total,15);
  const tested=new Set<string>();
  while(set.exercise){
    set=await showPractice(db,set.id);
    const ex=set.exercise;
    for(const {text} of ex.targets){assert(!tested.has(text));tested.add(text);}
    set=(await submitPractice(db,set.id,set.index,ex.targets.map((_,i)=>i))).next;
  }
  assert(tested.size>=23&&tested.size<=31);
  assert.equal(set.remainingDue,overdue.filter(i=>!tested.has(i.text)).length);
  set=await extendPractice(db,firstId);
  assert.equal((await extendPractice(db,firstId)).id,set.id);
  while(set.exercise){
    set=await showPractice(db,set.id);
    const ex=set.exercise;
    for(const {text} of ex.targets){assert(!tested.has(text));assert(overdue.some(i=>i.text===text));tested.add(text);}
    set=(await submitPractice(db,set.id,set.index,ex.targets.map((_,i)=>i))).next;
  }
  assert.equal(tested.size,34);
  assert.equal(set.remainingDue,0);
});

test('HSK practice counts showings across sessions, isolates learners, and reopens at local midnight',async t=>{
  const {db}=await testStore();
  const other=(await testStore(db.pool)).db;
  const request={kind:'mixed',level:1} as const;
  const zone='Europe/Amsterdam';
  t.mock.timers.enable({apis:['Date'],now:new Date('2026-01-01T22:58:00Z')});
  const text=catalog.libraryItems('character',1)[0].text;
  await seeItem(db,text,1,true);
  assert.deepEqual(await startPractice(db,request,zone),{emptyMessage:'Nothing to practice yet.'});
  await setStrength(db,'character',text,'yellow');
  assert.deepEqual(await startPractice(db,request,zone),{emptyMessage:'Keep reading to unlock more practice.'});
  const alternative=catalog.libraryItems('character',1)[1].text;
  await setStrength(db,'character',alternative,'gold');
  const sets=await Promise.all(Array.from({length:3},()=>startPractice(db,request,zone)));
  const views=await Promise.all(sets.map(set=>showPractice(db,set.id,zone)));
  assert.equal(views.filter(v=>v.exercise).length,2);
  assert.deepEqual(await startPractice(db,request,zone),{emptyMessage:'All done for today!'});
  const shown=views.find(v=>v.exercise)!;
  assert.deepEqual(await showPractice(db,shown.id,zone),shown);
  const manual=await startPractice(db,{kind:'character',words:[text]},zone);
  assert((await showPractice(db,manual.id,zone)).exercise);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM practice_showings').get())!.n,2);
  await setStrength(other,'character',text,'yellow');
  await setStrength(other,'character',alternative,'gold');
  assert((await startPractice(other,request,zone)).exercise);
  t.mock.timers.tick(120000);
  assert.deepEqual(await showPractice(db,shown.id,zone),shown);
  const tomorrow=await startPractice(db,request,zone);
  assert((await showPractice(db,tomorrow.id,zone)).exercise);
});

test('only displayed targets count, including every target on a matching board',async()=>{
  const {db}=await testStore();
  // Any five must work together if the matching board comes last. 本 and 京 share “capital”.
  for(const text of '爱八爸杯子北本不客气菜茶吃出租车打电话')await setStrength(db,'character',text,'yellow');
  const set=await startPractice(db,{kind:'mixed',level:1});
  let displayed=0;
  for(let i=0;i<15;i++){
    const view=await showPractice(db,set.id);
    const ex=view.exercise!;
    displayed+=ex.targets.length;
    await submitPractice(db,set.id,i,ex.targets.map((_,n)=>n));
    assert.equal((await db.prepare('SELECT count(*) AS n FROM practice_showings').get())!.n,displayed);
  }
  assert.equal(displayed,19);
});

test('excluded characters earn credit only through correctly answered words, once per submission',async()=>{
  const {db}=await testStore();
  for(const c of '咖啡鸡蛋')await setStrength(db,'character',c,'yellow');
  await setStrength(db,'word','咖啡','yellow');
  await setStrength(db,'word','鸡蛋','yellow');
  const set=await startPractice(db,{kind:'mixed',level:2});
  assert.equal(set.total,4);
  let current=set;
  while(current.exercise){
    const {targets,options}=current.exercise;
    assert(!['咖','啡'].includes(targets[0].text));
    assert(!options.includes('in 咖啡'));
    assert.equal(new Set(options).size,options.length);
    if(targets[0].text==='鸡')assert.equal(current.exercise.exampleWord,'鸡蛋');
    const answers=[options.indexOf(current.answerKey[0])];
    const response=await submitPractice(db,set.id,current.index,answers);
    await submitPractice(db,set.id,current.index,answers);
    current=response.next;
  }
  for(const c of '咖啡')assert.equal((await strengthFor(db,'character',c)).score,1.25);
  for(const c of '鸡蛋')assert.equal((await strengthFor(db,'character',c)).score,1.5);
  const retry=await startPractice(db,{kind:'word',level:2,q:'咖啡'});
  await submitPractice(db,retry.id,0,[retry.exercise.options.indexOf('egg')]);
  for(const c of '咖啡')assert.equal((await strengthFor(db,'character',c)).score,1.25);
});

test('learning senses stay short across the curriculum and preserve full Dictionary definitions',()=>{
  for(let level=1;level<=6;level++)for(const kind of ['word','character'] as const){
    for(const {text} of catalog.libraryItems(kind,level)){
      const sense=catalog.learningSense(text)!;
      assert(sense.meaning.trim()&&!/[();]|\.\.\.|\b(sth|sb)\b/.test(sense.meaning),text+' '+sense.meaning);
      assert(sense.meaning.split(' ').length<=4,text+' '+sense.meaning);
      assert(catalog.get(kind,text,sense.id));
    }
  }
  assert.equal(catalog.learningSense('情')!.meaning,'feeling');
  assert.equal(catalog.learningSense('咖啡')!.meaning,'coffee');
  assert.equal(catalog.learningSense('漂')!.pinyin,'piāo');
  assert(!catalog.standalone('漂',5));
  assert(catalog.standalone('漂',6));
  assert(catalog.get('character','啡')!.senses.some(s=>s.meaning.includes('phonetic')));
});
