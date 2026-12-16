import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../src/server.ts';
import {testStore} from './postgres-fixture.ts';
import {advancePlacement,placementView,placementScores} from '../src/placement.ts';
import {quickRound,quickEstimate,fitScores,type Round} from '../src/quick-placement.ts';
import {progressForScores,hskReadingProgress} from '../src/strength.ts';

test('difficulty weights split equal recognition counts into different next targets',()=>{
  const first=quickRound([],2);
  for(const kind of ['character','word']){
    const cards=first.cards.filter(c=>c.kind===kind);
    assert.deepEqual([1,2,3].map(n=>cards.filter(c=>c.level===n).length),[2,4,2]);
    for(const c of cards.filter(c=>c.level===(kind==='word'?3:1)))c.selected=true;
    for(const c of cards.filter(c=>c.level===2).slice(0,2))c.selected=true;
  }
  assert.deepEqual(quickRound([first]).targets,{character:1,word:2});
  assert.equal(quickEstimate([first]).confident,false);
});

test('three perfect grids cover every band with 48 unique entries',()=>{
  const rounds:Round[]=[];
  for(const target of [2,4,6]){
    const round=quickRound(rounds,2);
    assert.deepEqual(round.targets,{character:target,word:target});
    round.cards.forEach(c=>c.selected=true);
    rounds.push(round);
  }
  assert.equal(new Set(rounds.flatMap(r=>r.cards.map(c=>c.text))).size,48);
  assert.equal(quickEstimate(rounds).level,6);
});

test('adjusting estimated and weak scores preserves the direct floor and fits every allowed tenth',()=>{
  const ordered=placementScores(60);
  const evidence=ordered.slice(0,500).map((s,i)=>({...s,estimated:s.kind==='word',score:i%3===0?2:6}));
  const min=progressForScores(evidence.filter(s=>!s.estimated));
  for(let n=Math.ceil(min*10);n<=60;n++){
    const fitted=fitScores(n/10,evidence,ordered,new Set());
    assert.ok(Math.abs(progressForScores(fitted)-n/10)<1e-9);
    const saved=new Map(fitted.map(s=>[s.text,s.score]));
    for(const s of evidence)if(!s.estimated)assert.ok(saved.get(s.text)!>=s.score);
  }
});

test('resume selections, switch methods and confirm only the final quick test',async()=>{
  const {db}=await testStore();
  let state=await placementView(db);
  const advance=async(action:string,value?:number,choice?:string)=>state=await advancePlacement(db,{revision:state.revision,action,value,choice});
  await advance('quick');await advance('experience',3);
  await advance('select',65535);
  assert.deepEqual(await placementView(db),state);
  await advance('back');
  assert.equal(await hskReadingProgress(db),0);
  await advance('quick');await advance('experience',2);
  const known=state.grid![0].text;
  await advance('continue',1);await advance('continue',0);await advance('continue',0);
  assert.equal(state.phase,'result');
  await assert.rejects(advance('confirm',0));
  await advance('confirm',undefined,'minimum');
  const scores=await db.prepare('SELECT text,score FROM reading_strength').all();
  assert.deepEqual(scores.map(s=>[s.text,Number(s.score)]),[[known,6]]);
});

test('placement import agrees with Settings on exact scores, estimates and Progression',async t=>{
  const learner=await testStore(),baseline=await testStore(learner.db.pool);
  const server=await createApp(learner.db.pool);
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const base='http://127.0.0.1:'+(server.address() as {port:number}).port;
  async function post(user:typeof learner,path:string,data:unknown){
    const res=await user.fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const result=await res.json();
    assert.equal(res.status,200,JSON.stringify(result).slice(0,200));
    return result;
  }
  const entries=placementScores(30).filter(s=>s.kind==='character');
  entries[0].score=3.25;
  await post(baseline,'placement',{revision:0,action:'beginner'});
  await post(baseline,'character-knowledge/import',{entries,includeEstimates:true});
  await post(learner,'placement',{revision:0,action:'import'});
  const preview=await post(learner,'placement',{revision:1,action:'preview',entries});
  assert.ok(preview.result.level>preview.result.minimum);
  assert.equal(await hskReadingProgress(learner.db),0);
  assert.deepEqual(await placementView(learner.db).then(v=>v.result),preview.result);
  await post(learner,'placement',{revision:2,action:'confirm',choice:'recommended'});
  const scores=(user:typeof learner)=>user.db.prepare('SELECT kind,text,score,estimated FROM reading_strength ORDER BY text').all();
  assert.deepEqual(await scores(learner),await scores(baseline));
  assert.equal(await hskReadingProgress(learner.db),await hskReadingProgress(baseline.db));
});
