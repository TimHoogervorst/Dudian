import {untranslated} from '../paragraph-translation.ts';
import type { Pool,PoolClient } from 'pg';
import {randomUUID,randomInt} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {catalogReadiness} from '../catalog-readiness.ts';
import {storySubjects} from '../practice-subjects.ts';
import { catalog } from '../catalog.ts';
import { generateReading,type CandidateWriter } from '../story-generation.ts';
import { generateText } from '../provider.ts';
import { HttpError,type ReadingStore } from '../store.ts';
import { transaction } from '../postgres/database.ts';
import { difficulties,readingSize,validLength,type StoryPlan } from '../story-plan.ts';
import { focusBudget,lengthBudget } from '../story-difficulty.ts';
import { articleDocuments,readingOptions } from '../reading-types.ts';
import { queueArtwork } from '../cover-art.ts';
import {planChapters,focusExamples} from '../catalog-chapters.ts';
import { storyVocabulary } from '../story-levels.ts';
import {assignStoryLevel} from '../catalog-metadata.ts';

export const catalogBackground=['我','是','你','好','吗'];

export function catalogPlan(input:any):StoryPlan {
  const {character,storyLevel,difficulty,chapterCount,type}=input??{};
  const vocabulary=typeof storyLevel==='number'?storyVocabulary(storyLevel):undefined;
  if(storyLevel!==undefined && !vocabulary)throw new HttpError(400,'Choose a story level from 0 to 6 in tenths.');
  const band=vocabulary?.band??input?.band;
  const targets=input?.characters??[character];
  if(!Number.isInteger(band)||band<1||band>6 || !difficulties.includes(difficulty) ||
      !validLength(chapterCount)||!['book','article','dialogue'].includes(type))
    throw new HttpError(400,'Choose a curriculum character, compatible HSK band, difficulty, reading type and 1–6 chapters.');
  if(!Array.isArray(targets)||!targets.length||targets.length>focusBudget(difficulty as StoryPlan['difficulty'],chapterCount)||
    new Set(targets).size!==targets.length||targets.some(c=>typeof c!=='string'||(catalog.characterLevel(c)??Infinity)>band))
    throw new HttpError(400,'Choose distinct curriculum characters within the audience and focus budget.');
  if(vocabulary && targets.some((c:string)=>!vocabulary.focusPool.includes(c)))
    throw new HttpError(400,'Choose focus characters eligible at the selected story level.');
  const subject=input.subject?storySubjects.find(topic=>topic.zh===input.subject && topic.level<=band):undefined;
  if(input.subject && !subject)throw new HttpError(400,'Choose a subject available at this HSK level.');
  const available=vocabulary?.available??catalog.list('character').filter(c=>c.level<band).map(c=>c.text).join('')+catalogBackground.join('');
  const level=storyLevel??band-1;
  const format=type==='article'?{type:'article' as const,documents:articleDocuments(level,chapterCount)}:
    type==='dialogue'?{type:'dialogue' as const,people:vocabulary?readingOptions(level).people:2}:{type:'book' as const,stage:readingOptions(level).stage};
  if(vocabulary && targets.some((c:string)=>!focusExamples(storyLevel)[c]))throw new HttpError(400,'Choose a focus character with an eligible example word.');
  const chapterPlan=vocabulary?planChapters(storyLevel,targets,chapterCount,format.type==='dialogue'?format.people:type==='book'&&storyLevel>0?2:0):undefined;
  const planned=chapterPlan?.focus.flat()??targets;
  if(planned.length>focusBudget(difficulty,chapterCount))throw new HttpError(400,'Companion characters exceed the focus budget. Remove or replace a focus card.');
  return {chapterPlan,...readingSize(difficulty,chapterCount),storyLevel,catalogTargets:planned,hskLimit:band,format,subject,
    ceiling:vocabulary?planned.length:lengthBudget(({easy:2,medium:3,hard:5})[difficulty as 'easy'|'medium'|'hard'],chapterCount),
    background:[...catalogBackground],newCharacters:planned,newWords:planned,reviewWords:[],
    characters:{available,extra:vocabulary?.extra,passed:level===6?6:band-1,beginner:storyLevel===0,familiar:''}};
}

export async function enqueue(pool:Pool|PoolClient,input:any,startup=false){
  const plan=catalogPlan(input);
  if(typeof input.id!=='string'||!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(input.id))
    throw new HttpError(400,'A generation request ID is required.');
  const {character,band,difficulty,type,chapterCount}=input;
  const request=JSON.stringify({...(startup?{startup:true}:{}),...(plan.chapterPlan?{plannedCharacters:plan.catalogTargets}:{}),...(input.characters?{characters:input.characters}:{character}),...(plan.storyLevel===undefined?{band}:{storyLevel:plan.storyLevel}),difficulty,type,chapterCount,...(input.subject?{subject:input.subject}:{})});
  const result=await pool.query(`INSERT INTO catalog_jobs(id,request,checkpoint) VALUES($1,$2,$3)
    ON CONFLICT(id) DO UPDATE SET request=catalog_jobs.request WHERE (catalog_jobs.request-'plannedCharacters')=(excluded.request-'plannedCharacters') RETURNING id`,[input.id,request,plan.chapterPlan?JSON.stringify({plan}):null]);
  if(!result.rowCount)throw new HttpError(409,'This request ID belongs to another story.');
  return {id:input.id};
}

export function startupBook(storyLevel:number){
  const candidates=Object.keys(focusExamples(storyLevel));
  const characters:string[]=[];
  const desired=randomInt(2,4);
  const chapterCount=2,difficulty='medium';
  while(candidates.length && characters.length<desired){
    const index=randomInt(candidates.length);
    const candidate=candidates[index];
    candidates[index]=candidates[candidates.length-1];
    candidates.pop();
    const plan=planChapters(storyLevel,[...characters,candidate],chapterCount,2);
    if(plan.focus.flat().length<=focusBudget(difficulty,chapterCount))characters.push(candidate);
  }
  if(characters.length<2)throw new HttpError(409,'Too few eligible focus characters at level '+storyLevel+'.');
  return {id:randomUUID(),storyLevel,characters,type:'book',chapterCount,difficulty};
}

export async function startupStatus(db:Pool|PoolClient){
  const status=await catalogReadiness(db);
  const jobs=await db.query(`SELECT DISTINCT ON (request->'storyLevel') id,request->'storyLevel' AS level,stage
    FROM catalog_jobs WHERE stage NOT IN ('published','deleted')
      AND (stage<>'failed' OR request->'startup'='true'::jsonb)
    ORDER BY request->'storyLevel',stage='failed',created_at DESC,id`);
  const pending=jobs.rows.filter(j=>status.missing.includes(j.level));
  return {...status,pending};
}

export async function fillCatalog(pool:Pool){
  return transaction(pool,async db=>{
    // Serialize the gap check with other submissions and job publication.
    await db.query('LOCK TABLE catalog_jobs IN SHARE ROW EXCLUSIVE MODE');
    const {missing,pending}=await startupStatus(db);
    for(const level of missing){
      const job=pending.find(j=>j.level===level);
      if(!job)await enqueue(db,startupBook(level),true);
      else if(job.stage==='failed')await db.query("UPDATE catalog_jobs SET stage='queued',error=NULL WHERE id=$1",[job.id]);
    }
    return startupStatus(db);
  });
}

type ClaimedJob={id:string,request:unknown,checkpoint:{plan?:StoryPlan,candidate?:unknown}|null};

export function catalogWorker(pool:Pool,store:ReadingStore,write:CandidateWriter=generateText){
  let closed=false;
  let pending:Promise<void>|undefined;
  async function runJob(job:ClaimedJob){
    let progress=Promise.resolve();
    try{
      const plan:StoryPlan=job.checkpoint?.plan??catalogPlan(job.request);
      if(plan.chapterPlan && !job.checkpoint)await pool.query('UPDATE catalog_jobs SET checkpoint=$1 WHERE id=$2',[JSON.stringify({plan}),job.id]);
      const story=await generateReading(plan,write,undefined,stage=>{
        progress=progress.then(async()=>{await pool.query('UPDATE catalog_jobs SET stage=$1 WHERE id=$2',[stage,job.id]);});
        void progress.catch(()=>{});
      },undefined,plan.chapterPlan?{candidate:job.checkpoint?.candidate,save:async(candidate,fallbacks)=>{
        await pool.query('UPDATE catalog_jobs SET checkpoint=$1,fallbacks=$2 WHERE id=$3',[JSON.stringify({plan,candidate}),JSON.stringify(fallbacks),job.id]);
      }}:undefined);
      if(story.chapters.some(chapter=>untranslated(chapter).length))throw Error("Every paragraph needs an English translation before publication.");
      await progress;
      assignStoryLevel(story);
      await transaction(pool,async db=>{
        await db.query('INSERT INTO stories VALUES($1,$2,$3,$4)',[story.id,story.title,JSON.stringify(story),Date.now()]);
        await db.query("UPDATE catalog_jobs SET stage='published',checkpoint=NULL,story_id=$1 WHERE id=$2",[story.id,job.id]);
      });
      if((await pool.query('SELECT enabled FROM art_settings WHERE id=1')).rows[0]?.enabled)
        await queueArtwork(store,story.id);
    }catch(error){
      await progress.catch(()=>{});
      await pool.query("UPDATE catalog_jobs SET stage='failed',error=$1 WHERE id=$2 AND stage<>'published'",[(error as Error).message,job.id]);
    }
  }
  async function drain(){
    const client=await pool.connect();
    let locked=false;
    const running=new Set<Promise<void>>();
    try {
      locked=(await client.query('SELECT pg_try_advisory_lock(128014,4) AS locked')).rows[0].locked;
      if(!locked)return;
      await client.query("UPDATE catalog_jobs SET stage='failed',error='Generation was interrupted. Generate again to retry.' WHERE stage NOT IN ('queued','published','failed','deleted')");
      while(!closed){
        const jobs=await client.query<ClaimedJob>(`WITH next_jobs AS MATERIALIZED (
          SELECT id FROM catalog_jobs WHERE stage='queued' ORDER BY created_at,id
          LIMIT (SELECT greatest(0,concurrency-$1::int) FROM catalog_generation_settings WHERE id=1)
        ) UPDATE catalog_jobs SET stage='writing' FROM next_jobs
          WHERE catalog_jobs.id=next_jobs.id AND stage='queued'
          RETURNING catalog_jobs.id,request,checkpoint`,[running.size]);
        for(const job of jobs.rows){
          const task=runJob(job).catch(console.error).finally(()=>running.delete(task));
          running.add(task);
        }
        if(!running.size)break;
        await delay(1000);
      }
    }finally{
      await Promise.all(running);
      try{if(locked)await client.query('SELECT pg_advisory_unlock(128014,4)');}finally{client.release();}
    }
  }
  const tick=()=>{if(!pending && !closed)pending=drain().catch(console.error).finally(()=>{pending=undefined;});};
  const timer=setInterval(tick,1000);timer.unref();tick();
  return async()=>{closed=true;clearInterval(timer);await pending;};
}
