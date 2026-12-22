import {tutorialCards} from './history.ts';
import {randomUUID} from 'node:crypto';
import type {LearnerDatabase} from './postgres/learner-database.ts';
import {HttpError} from './store.ts';
import {core,dailyCharacters,extras,glosses} from './tutorial-content.ts';
import {practiceDay,lessonExercises} from './practice-exercises.ts';
import {startPractice} from './library-practice.ts';
import {placementScores} from './placement.ts';
import {progressForScores,recordedStrengths} from './strength.ts';
import {fitScores} from './quick-placement.ts';

type Step='review'|'read'|'practice'|'complete';
type State={
  status:'eligible'|'welcome'|'active'|'graduated'|'skipped'; run:string;
  day:number; start:string; step:Step; set?:string; celebration?:number;
  results?:{text:string;correct:boolean}[]; level?:number; acknowledged?:boolean;
};
type Command={home?:boolean;action?:'view'|'start'|'exercise'|'skip'|'dismiss';zone?:string;run?:string;day?:number;step?:Step};
async function load(db:LearnerDatabase):Promise<State|null>{
  return JSON.parse((await db.prepare('SELECT tutorial FROM reader_preferences WHERE id=1').get())?.tutorial??'null');
}
async function save(db:LearnerDatabase,state:State){
  await db.prepare('UPDATE reader_preferences SET tutorial=$1 WHERE id=1').run(JSON.stringify(state));
}

async function applyMinimum(db:LearnerDatabase,target:number,correct:string[]=[]){
  const scores=await recordedStrengths(db);
  const progress=progressForScores(scores);
  if(progress>=target-1e-10)return progress;
  const previous=new Map(scores.map(s=>[s.text,s.score]));
  const ordered=placementScores(10);
  const priority=new Set(correct);
  // Fill demonstrated vocabulary before adding ordinary placement estimates.
  for(const entry of ordered){
    if(!priority.has(entry.text)||(previous.get(entry.text)??0)<0)continue;
    const remaining=target-progressForScores(scores);
    if(remaining<=1e-10)break;
    const score=scores.find(s=>s.text===entry.text);
    const next=Math.min(entry.score,(score?.score??0)+remaining*ordered.length*entry.score);
    if(score)score.score=next;
    else scores.push({...entry,score:next});
  }
  const fitted=fitScores(target,scores,ordered,new Set(scores.filter(s=>s.score<0).map(s=>s.text)));
  // Remove floating point noise before rounding up to the storage precision.
  const changed=fitted.filter(s=>s.score>(previous.get(s.text)??0));
  if(changed.length)await db.prepare(`INSERT INTO reading_strength(kind,text,score)
    SELECT kind,text,ceil(round(score,9)*1000)/1000 FROM jsonb_to_recordset($1::jsonb) AS x(kind text,text text,score numeric)
    ON CONFLICT(account_id,kind,text) DO UPDATE SET score=greatest(reading_strength.score,excluded.score)`).run(JSON.stringify(changed));
  return progressForScores(await recordedStrengths(db));
}

// Run inside the same account transaction as the final answer.
export async function finishTutorialSet(db:LearnerDatabase,id:string){
  const state=await load(db);
  if(state?.status!=='active'||state.set!==id)return;
  delete state.set;
  if(state.step==='review')state.step='read';
  else{
    state.step='complete';
    state.celebration=state.day;
    if(state.day===core.length){
      const rows=await db.prepare('SELECT text,grade FROM flashcard_reviews WHERE session_id=$1 ORDER BY card_index').all(id);
      state.results=rows.map(r=>({text:String(r.text),correct:r.grade==='correct'}));
      state.level=await applyMinimum(db,0.2,state.results.filter(r=>r.correct).map(r=>r.text));
      state.status='graduated';
    }
  }
  await save(db,state);
}

export function tutorial(db:LearnerDatabase,input:Command){
  return db.transaction(async()=>{
    const state=await load(db);
    if(!state||state.status==='eligible'||state.status==='skipped'||state.acknowledged)return null;
    const before=JSON.stringify(state);
    const today=practiceDay(input.zone??'UTC');
    const {action='view'}=input;
    if(!state.run)state.run=randomUUID();
    if(action!=='view'&&input.run!==state.run)throw new HttpError(409,'Reopen your tutorial.');
    if(action==='dismiss'){
      if(state.status==='graduated')state.acknowledged=true;
      if(input.day===state.celebration)delete state.celebration;
    }
    if(action==='skip'&&state.status!=='graduated'){
      await applyMinimum(db,0.5);
      state.status='skipped';
      await save(db,state);
      return null;
    }
    if(state.status==='welcome'&&action==='start'){
      Object.assign(state,{day:1,status:'active',start:today,step:'read'});
    }
    if(state.status==='active'&&state.step==='complete'&&today>state.start){
      state.day++;
      state.start=today;
      state.step='review';
    }
    const current=core[state.day-1];
    const completed=new Set((await db.prepare(`SELECT story_id FROM story_completions WHERE current_reading
      AND (story_id LIKE 'first-story-%' OR story_id LIKE 'extra-reading-%')`).all()).map(r=>r.story_id));
    if(state.status==='active'){
      if(state.step==='read'){
        await db.prepare(`INSERT INTO reading_versions(story_id,version) SELECT id,publication FROM stories WHERE id=$1
          ON CONFLICT DO NOTHING`).run(current.id);
        if(completed.has(current.id))state.step='practice';
      }
      if(action==='exercise'&&input.step===state.step&&input.day===state.day&&!state.set&&
        (state.step==='review'||state.step==='practice')){
        const words=state.step==='review'?dailyCharacters[state.day-2]:
          state.day===core.length?dailyCharacters.flat():dailyCharacters[state.day-1];
        const session=await startPractice(db,{kind:'character',words,tutorialRun:state.run},input.zone,
          lessonExercises(words,glosses,state.day<5));
        if(!('id' in session))throw new HttpError(409,'Unable to start this practice set.');
        state.set=session.id;
      }
    }
    if(before!==JSON.stringify(state))await save(db,state);
    if(state.acknowledged)return null;
    const day=state.day??1;
    const optional=extras.filter(e=>e.day>0&&e.day<=day&&!completed.has(e.id)).sort((a,b)=>b.day-a.day);
    const dashboard=input.home&&state.status!=='graduated'?
      await tutorialCards(db,[core[day-1].id,...optional.map(e=>e.id)]):undefined;
    return {...state,today,dashboard,stories:core.map(({id,title,chapters},i)=>({id,title,chapters:chapters.length,count:dailyCharacters[i].length})),
      extras:optional.map(({id,title,day})=>({id,title,day}))};
  });
}
