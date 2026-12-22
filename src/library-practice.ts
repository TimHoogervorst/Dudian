import { randomUUID } from 'node:crypto';
import {badges,practiceCount} from './achievements.ts';
import type { LearnerDatabase } from './postgres/learner-database.ts';
import { readSession,recordReview } from './flashcards.ts';
import { availableExercise,practiceSelection,checkExercise,exerciseView,planExercises,practiceDay,type Exercise,type PracticeRequest } from './practice-exercises.ts';
import { HttpError } from './store.ts';
import { strengthFor,adjustStrength } from './strength.ts';
import { seeItem } from './encounters.ts';
import {decodeScoring,effectiveScoring} from './scoring-preferences.ts';

async function load(db:LearnerDatabase,id:string){

  const row=await db.prepare('SELECT * FROM practice_sets WHERE id=$1').get(id);
  if(!row)throw new HttpError(404,'Practice set not found.');
  return {id,scoring:decodeScoring(row.scoring),parent:row.parent,badges:JSON.parse(row.badges??'[]'),request:JSON.parse(String(row.request)) as PracticeRequest,exercises:JSON.parse(String(row.exercises)) as Exercise[],
    excluded:JSON.parse(String(row.excluded)) as string[],answers:JSON.parse(String(row.answers)) as number[][]};
}
async function insert(db:LearnerDatabase,request:PracticeRequest,excluded:string[],parent:string|null,zone:string,lesson?:Exercise[]){
  const {exercises,emptyMessage}=lesson?{exercises:lesson,emptyMessage:undefined}:await planExercises(db,request,excluded,parent!==null,practiceDay(zone));
  if(!exercises.length)return {emptyMessage};
  const id=randomUUID();
  // The history table shares its session identity with saved flashcard reviews.
  await db.prepare("INSERT INTO flashcard_sessions(id,kind,deck) VALUES($1,$2,'[]')").run(id,request.kind);
  const scoring=await effectiveScoring(db);
  await db.prepare('INSERT INTO practice_sets(id,request,exercises,excluded,parent,scoring) VALUES($1,$2,$3,$4,$5,$6)')
    .run(id,JSON.stringify(request),JSON.stringify(exercises),JSON.stringify(excluded),parent,JSON.stringify(scoring));
  return await practiceView(db,id,zone);
}

export function startPractice(db:LearnerDatabase,request:PracticeRequest,zone='UTC',lesson?:Exercise[]){
  if(request.tutorialRun!==undefined&&!lesson)throw new HttpError(400,'Open practice through your tutorial.');
  return db.transaction(async ()=>await insert(db,request,[],null,zone,lesson));
}
function visited(set:Awaited<ReturnType<typeof load>>){
  return [...set.excluded,...set.exercises.flatMap(ex=>ex.targets.map(t=>t.text))];
}
export async function practiceView(db:LearnerDatabase,id:string,zone='UTC'){
  return renderSet(db,await load(db,id),practiceDay(zone));
}
async function renderSet(db:LearnerDatabase,set:Awaited<ReturnType<typeof load>>,day:string){
  const {id}=set;
  const index=set.answers.length;
  const current=set.exercises[index];
  const limit=set.request.levels?.length?Math.max(...set.request.levels):set.request.level??6;
  const exercise=!current?null:set.request.tutorialRun?
    {type:current.type,options:current.options,targets:current.targets.map(({text,pinyin})=>({text,pinyin}))}:
    await exerciseView(db,current,set.request.words?undefined:limit,!set.request.words);
  const remainingDue=!current&&!set.request.words?
    (await practiceSelection(db,set.request,day,visited(set))).due.size:0;
  const testedTargets=current?[]:set.exercises.flatMap(ex=>ex.targets);
  return {id,index,total:set.exercises.length,kind:set.request.kind,exercise,answerKey:current?.targets.map(t=>t.meaning),remainingDue,...(!current?{badges:set.badges}:{}),
    ...(set.request.tutorialRun?{targetCount:set.exercises.reduce((n,e)=>n+e.targets.length,0),targetsDone:set.answers.flat().length}:{}),
    results:current?undefined:(await readSession(db,id)).results?.map((row,i)=>({...row,pinyin:testedTargets[i].pinyin}))};
}
// Claim targets only when the browser opens the exercise, including after feedback.
export function showPractice(db:LearnerDatabase,id:string,zone='UTC'){
  return db.transaction(async ()=>{
    const set=await load(db,id);
    const day=practiceDay(zone);
    const index=set.answers.length;
    const current=set.exercises[index];
    if(!current||set.request.words)return renderSet(db,set,day);
    const shown=await db.prepare('SELECT 1 FROM practice_showings WHERE set_id=$1 AND text=$2').get(id,current.targets[0].text);
    if(shown)return renderSet(db,set,day);

    const {targets,options}=await practiceSelection(db,set.request,day,set.excluded);
    const available=new Set(targets.map(item=>item.text));
    // Another session may have exhausted some of the planned targets.
    let pending=set.exercises.slice(index).flatMap(ex=>availableExercise(ex,available,options)??[]);
    if(!pending.length&&index===0){
      const plan=await planExercises(db,set.request,set.excluded,set.parent!==null,day);
      if(!plan.exercises.length)return {emptyMessage:plan.emptyMessage};
      pending=plan.exercises;
    }
    if(pending.length!==set.exercises.length-index||pending.some((ex,i)=>ex!==set.exercises[index+i])){
      set.exercises=[...set.exercises.slice(0,index),...pending];
      await db.prepare('UPDATE practice_sets SET exercises=$1 WHERE id=$2').run(JSON.stringify(set.exercises),id);
      if(!pending.length)await awardPracticeBadges(db,id,set);
    }
    if(pending.length){
      await db.prepare(`INSERT INTO practice_showings(set_id,text,local_day)
        SELECT $1,unnest($2::text[]),$3`).run(id,pending[0].targets.map(t=>t.text),day);
    }
    return renderSet(db,set,day);
  });
}
export function extendPractice(db:LearnerDatabase,id:string,zone='UTC'){
  return db.transaction(async ()=>{
    const parent=await load(db,id);
    const child=await db.prepare('SELECT id FROM practice_sets WHERE parent=$1').get(id);
    if(child)return await practiceView(db,String(child.id),zone);
    if(parent.request.words||parent.answers.length!==parent.exercises.length||!(await practiceView(db,id,zone)).remainingDue)
      throw new HttpError(409,'No further overdue items in this set.');
    return await insert(db,parent.request,visited(parent),id,zone);
  });
}
async function awardPracticeBadges(db:LearnerDatabase,id:string,set:Awaited<ReturnType<typeof load>>){
  const count=await practiceCount(db);
  set.badges=badges({practice:count},{practice:count-1});
  await db.prepare('UPDATE practice_sets SET badges=$1 WHERE id=$2').run(JSON.stringify(set.badges),id);
}
export function submitPractice(db:LearnerDatabase,id:string,index:number,answers:number[],zone='UTC',tapPairs=false){
  return db.transaction(async ()=>{
    const set=await load(db,id);
    const exercise=set.exercises[index];
    if(!Number.isInteger(index)||!exercise||index>set.answers.length)throw new HttpError(409,'Reopen the current exercise.');
    const feedback=checkExercise(exercise,answers,tapPairs&&!set.request.tutorialRun);
    if(set.answers[index]){
      if(JSON.stringify(set.answers[index])!==JSON.stringify(answers))throw new HttpError(409,'This exercise has already been checked.');
    }else{
      if(set.request.tutorialRun&&!await db.prepare(`SELECT 1 FROM reader_preferences
        WHERE tutorial->>'status'='active' AND tutorial->>'run'=$1 AND tutorial->>'set'=$2`).get(set.request.tutorialRun,id))
        throw new HttpError(409,'This tutorial practice is no longer active.');
      try{new Intl.DateTimeFormat('sv-SE',{timeZone:zone});}
      catch{throw new HttpError(400,'Unknown time zone.');}
      const offset=set.answers.reduce((sum,row)=>sum+row.length,0);
      const now=Date.now();
      for (const [i,{kind,text,credit}] of exercise.targets.entries()) {
        const correct=feedback[i].correct;
        const before=(await strengthFor(db,kind,text)).score??0;
        await seeItem(db,text,now,true);
        const points=correct?0.5*set.scoring.practiceGain:-0.5*set.scoring.practiceLoss;
        const after=points?(await adjustStrength(db,kind,text,points,now)).score:before;
        if(points>0&&credit){
          for(const character of credit)await adjustStrength(db,'character',character,points/2,now);
        }
        await recordReview(db,id,offset+i,kind,text,correct?'correct':'incorrect',now,(after??0)-before);
      }
      set.answers.push(answers);
      await db.prepare('UPDATE practice_sets SET answers=$1 WHERE id=$2').run(JSON.stringify(set.answers),id);
      if(set.answers.length===set.exercises.length)await awardPracticeBadges(db,id,set);
    }
    return {feedback,next:await practiceView(db,id,zone)};
  });
}
