import {planStory,runReview} from './review.ts';
import {dictionaryTokens} from '../cover-text.ts';
import {reportFailure} from '../monitoring/node.ts';
import {runEditorJob} from './story-editor.ts';
import {planScenario} from '../scenarios.ts';
import type { Pool,PoolClient } from 'pg';
import {randomUUID,randomInt,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {catalogReadiness} from '../catalog-readiness.ts';
import {storySubjects} from '../practice-subjects.ts';
import { catalog } from '../catalog.ts';
import { generateReading,type CandidateWriter } from '../story-generation.ts';
import { generateText } from '../provider.ts';
import { HttpError,type ReadingStore,type Story } from '../store.ts';
import { transaction } from '../postgres/database.ts';
import { difficulties,readingSize,validLength,type StoryPlan } from '../story-plan.ts';
import { focusBudget,lengthBudget } from '../story-difficulty.ts';
import { readingOptions } from '../reading-types.ts';
import {artworkPairRenderer,imageType} from '../cover-art.ts';
import {regeneratePractice,regenerateQuestions} from './stories.ts';
import {planChapters,focusExamples,roster} from '../catalog-chapters.ts';
import {scenarioFormat} from '../scenarios.ts';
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
      !validLength(chapterCount)||!['book','scenario','dialogue'].includes(type))
    throw new HttpError(400,'Choose a curriculum character, compatible HSK band, difficulty, reading type and 1–6 chapters.');
  if(!Array.isArray(targets)||(!targets.length && (!vocabulary || input.focusCount!==0))||targets.length>focusBudget(difficulty as StoryPlan['difficulty'],chapterCount)||
    new Set(targets).size!==targets.length||targets.some(c=>typeof c!=='string'||(catalog.characterLevel(c)??Infinity)>band))
    throw new HttpError(400,'Choose distinct curriculum characters within the audience and focus budget.');
  if(vocabulary && targets.some((c:string)=>!vocabulary.focusPool.includes(c)))
    throw new HttpError(400,'Choose focus characters eligible at the selected story level.');
  const scenario=type==='scenario'?scenarioFormat(storyLevel??-1,chapterCount,input.subject):undefined;
  const subject=scenario?.subject??(input.subject?storySubjects.find(topic=>topic.zh===input.subject && topic.level<=band):undefined);
  if(input.subject && !subject)throw new HttpError(400,'Choose a subject available at this HSK level.');
  const available=vocabulary?.available??catalog.list('character').filter(c=>c.level<band).map(c=>c.text).join('')+catalogBackground.join('');
  const level=storyLevel??band-1;
  const format=scenario??(
    type==='dialogue'?{type:'dialogue' as const,people:vocabulary?readingOptions(level).people:2}:{type:'book' as const,stage:readingOptions(level).stage});
  const cap=input.focusCount??focusBudget(difficulty,chapterCount);
  if(!Number.isInteger(cap)||cap<0||cap>focusBudget(difficulty,chapterCount))throw new HttpError(400,'Choose a valid focus count.');
  if(vocabulary && targets.some((c:string)=>!focusExamples(storyLevel)[c]))throw new HttpError(400,'Choose a focus character with an eligible example word.');
  const people=format.type==='dialogue'?format.people:scenario?roster.length:storyLevel>0?2:0;
  const chapterPlan=vocabulary?planChapters(storyLevel,targets,chapterCount,people,scenario?.subject.characters):undefined;
  const planned=chapterPlan?.focus.flat()??targets;
  if(planned.length>cap)throw new HttpError(400,'Companion characters exceed the focus budget. Remove or replace a focus card.');
  return {chapterPlan,...readingSize(difficulty,chapterCount),storyLevel,catalogTargets:planned,hskLimit:band,format,subject,
    ceiling:vocabulary?planned.length:lengthBudget(({easy:2,medium:3,hard:5})[difficulty as 'easy'|'medium'|'hard'],chapterCount),
    background:[...catalogBackground],newCharacters:planned,newWords:planned,reviewWords:[],
    characters:{available:available+(scenario?.subject.characters??''),extra:vocabulary?.extra,passed:level===6?6:band-1,beginner:storyLevel===0,familiar:''}};
}

export async function enqueue(pool:Pool|PoolClient,input:any,startup=false,batchId?:string){
  const plan=catalogPlan(input);
  if(typeof input.id!=='string'||!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(input.id))
    throw new HttpError(400,'A generation request ID is required.');
  const {character,band,difficulty,type,chapterCount}=input;
  const request=JSON.stringify({...(input.focusCount===undefined?{}:{focusCount:input.focusCount}),...(startup?{startup:true}:{}),...(plan.chapterPlan?{plannedCharacters:plan.catalogTargets}:{}),...(input.characters?{characters:input.characters}:{character}),...(plan.storyLevel===undefined?{band}:{storyLevel:plan.storyLevel}),difficulty,type,chapterCount,...(input.subject?{subject:input.subject}:plan.format?.type==='scenario'?{resolvedSubject:plan.subject!.zh}:{})});
  const result=await pool.query(`INSERT INTO catalog_jobs(id,request,checkpoint,batch_id) VALUES($1,$2,$3,$4)
    ON CONFLICT(id) DO UPDATE SET request=catalog_jobs.request WHERE (catalog_jobs.request-'plannedCharacters'-'resolvedSubject')=(excluded.request-'plannedCharacters'-'resolvedSubject') RETURNING id`,[input.id,request,plan.chapterPlan?JSON.stringify({plan}):null,batchId??null]);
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
  const jobs=await db.query(`SELECT DISTINCT ON (request->'storyLevel') id,request->'storyLevel' AS level,CASE WHEN story_id IS NULL THEN stage ELSE 'draft' END stage
    FROM catalog_jobs WHERE request ? 'storyLevel' AND (story_id IS NULL AND stage NOT IN ('published','completed','deleted')
      OR EXISTS(SELECT FROM story_drafts d WHERE d.id=catalog_jobs.story_id AND d.version=1))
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
      else if(job.stage==='failed')await db.query("UPDATE catalog_jobs SET stage='queued',detail=NULL,error=NULL WHERE id=$1",[job.id]);
    }
    return startupStatus(db);
  });
}

type ChapterQuestions={source:string,cards:NonNullable<Story['chapters'][number]['questions']>};
type ClaimedJob={capacity:number,id:string,story_id:string|null,request:{action?:string;round?:number;only?:string;chapter?:number;question?:number},checkpoint:{plan?:StoryPlan,candidate?:unknown,questions?:ChapterQuestions[]}|null};

async function regenerateArtwork(pool:Pool,store:ReadingStore,jobId:string,storyId:string,standalone:boolean){
  let light:Buffer|null=(await pool.query('SELECT pending_light FROM catalog_jobs WHERE id=$1',[jobId])).rows[0].pending_light;
  await pool.query("UPDATE catalog_jobs SET stage=$2,detail=NULL WHERE id=$1 AND stage<>'deleted'",[jobId,light?'dark artwork':'light artwork']);
  const draft=(await pool.query('SELECT content,revision FROM story_drafts WHERE id=$1',[storyId])).rows[0];
  if(!draft)throw Error('Draft unavailable.');
  if(!light)light=(await pool.query('SELECT image FROM story_drafts WHERE id=$1 AND dark_image IS NULL',[storyId])).rows[0]?.image;
  const render=await artworkPairRenderer(store,storyId,draft.content);
  light??=await render.light();
  imageType(light);
  await pool.query("UPDATE catalog_jobs SET pending_light=$2,stage='dark artwork' WHERE id=$1 AND stage<>'deleted'",[jobId,light]);
  const dark=await render.dark(light);
  imageType(dark);
  return transaction(pool,async db=>{
    const saved=await db.query(`UPDATE story_drafts SET image=$2,dark_image=$3,
      content=CASE WHEN content ? 'cover' THEN content ELSE jsonb_set(content,'{cover}',$4) END
      WHERE id=$1 AND revision=$5 RETURNING revision`,[storyId,light,dark,JSON.stringify(render.cover),draft.revision]);
    if(!saved.rowCount)throw Error('Draft changed during artwork generation.');
    await db.query("UPDATE catalog_jobs SET stage=$2,detail=NULL,pending_light=NULL WHERE id=$1",[jobId,standalone?'completed':'checking']);
    return saved.rows[0].revision as string;
  });
}

// Preserve readable text even if a model never returns a fully valid candidate.
function recover(plan:StoryPlan,raw:any):Story|undefined{
  if(!Array.isArray(raw?.chapters))return;
  const story:Story={id:randomUUID(),title:String(raw.title||'Untitled'),format:plan.format,storyLevel:plan.storyLevel,
    difficulty:plan.difficulty,scenarioOutline:plan.scenarioOutline,chapters:[]};
  let usable=false;
  for(let i=0;i<plan.chapterCount;i++){
    const c=raw.chapters[i],paragraphs=Array.isArray(c?.paragraphs)?c.paragraphs:[];
    const lines=paragraphs.map((p:any)=>[p].flat(3).map(t=>typeof t==='string'?t.split(/[:@]/)[0]:t?.generalForm??'').join('')).filter(Boolean);
    if(lines.length)usable=true;
    const scene=plan.scenarioOutline?.scenes[i];
    story.chapters.push({...(plan.format?.type==='dialogue'?{names:plan.chapterPlan?.names??c?.names,speakers:c?.speakers}:{}),
      ...(scene&&plan.format?.type==='scenario'?{situation:scene.situation,sections:c?.sections,paper:{...plan.format.papers[i],layout:scene.layout,writer:scene.writer,purpose:scene.purpose}}:{}),
      title:String(c?.title||'Chapter '+(i+1)),focus:plan.chapterPlan?.focus[i],
      paragraphs:(lines.length?lines:['']).map((line:string)=>dictionaryTokens(story,line)),
      translations:lines.map((_:string,j:number)=>typeof c?.translations?.[j]==='string'?c.translations[j]:null)});
  }
  if(usable)return story;
}

export function catalogWorker(pool:Pool,store:ReadingStore,write:CandidateWriter=generateText){
  let closed=false;
  let pending:Promise<void>|undefined;
  async function runJob(job:ClaimedJob,slots:number){
    let progress=Promise.resolve();
    try{
      if(job.story_id){
        if(job.request.action==='review'||job.request.action==='fix'||job.request.action==='improve'||job.request.action==='regenerate-practice'&&job.request.round)
          await runReview(pool,job.story_id,job.id,write,job.request.round?'practice-'+job.request.round:job.request.only,0,undefined,job.request,slots);
        else if(job.request.action==='check-edits'||job.request.action==='revise-passage')await runEditorJob(pool,job.id,job.story_id,job.request.action,write);
        else if(job.request.action==='regenerate-questions')await regenerateQuestions(pool,job.story_id,write,job.id,job.request);
        else if(job.request.action==='regenerate-practice')await regeneratePractice(pool,job.story_id,job.id);
        else if(job.request.action==='regenerate-artwork')await regenerateArtwork(pool,store,job.id,job.story_id,true);
        else await runReview(pool,job.story_id,job.id,write);
        return;
      }
      let plan:StoryPlan=job.checkpoint?.plan??catalogPlan(job.request);
      if(!plan.editorialPlan){
        await pool.query("UPDATE catalog_jobs SET stage='planning' WHERE id=$1",[job.id]);
        if(plan.format?.type==='scenario'&&!plan.scenarioOutline)
          plan.scenarioOutline=await planScenario(plan.format,write,plan.chapterPlan?.names);
        plan.editorialPlan=await planStory(write,plan);
        await pool.query('UPDATE catalog_jobs SET checkpoint=$1 WHERE id=$2',[JSON.stringify({...job.checkpoint,plan}),job.id]);
      }
      let partial:Story|undefined,candidate=job.checkpoint?.candidate;
      const questions=job.checkpoint?.questions??[];
      const story=await generateReading(plan,write,undefined,(stage,detail)=>{
        progress=progress.then(async()=>{await pool.query('UPDATE catalog_jobs SET stage=$1,detail=$3 WHERE id=$2',[stage,job.id,detail??null]);});
        void progress.catch(()=>{});
      },undefined,{partial:s=>{partial=s;},candidate,savePlan:async updated=>{
        plan=updated;
        await pool.query("UPDATE catalog_jobs SET checkpoint=jsonb_set(checkpoint,'{plan}',$2) WHERE id=$1",[job.id,JSON.stringify(plan)]);
      },chapterQuestions:async(index,chapter,generate)=>{
        const source=createHash('sha256').update(JSON.stringify(chapter)).digest('hex');
        if(questions[index]?.source!==source){
          questions[index]={source,cards:await generate()};
          await pool.query("UPDATE catalog_jobs SET checkpoint=jsonb_set(checkpoint,'{questions}',$2) WHERE id=$1",[job.id,JSON.stringify(questions)]);
        }
        return [...questions[index].cards];
      },save:async(value,fallbacks)=>{
        candidate=value;
        await pool.query('UPDATE catalog_jobs SET checkpoint=$1,fallbacks=$2 WHERE id=$3',[JSON.stringify({plan,candidate,questions}),JSON.stringify(fallbacks),job.id]);
      }}).catch(error=>{
        const usable=partial??recover(plan,candidate);
        if(!usable)throw error;
        return usable;
      });
      await progress;
      assignStoryLevel(story);
      const artwork=(await pool.query('SELECT enabled FROM art_settings WHERE id=1')).rows[0]?.enabled;
      const created=await transaction(pool,async db=>{
        const draft=await db.query('INSERT INTO story_drafts(id,version,content,created_at,plan) VALUES($1,1,$2,$3,$4) RETURNING revision',
          [story.id,JSON.stringify(story),Date.now(),JSON.stringify(plan.editorialPlan)]);
        await db.query("UPDATE catalog_jobs SET stage='checking',detail=NULL,story_id=$1 WHERE id=$2",[story.id,job.id]);
        return draft.rows[0].revision;
      });
      const expected=artwork?await regenerateArtwork(pool,store,job.id,story.id,false).catch(async error=>{
        await pool.query("UPDATE catalog_jobs SET detail=$2 WHERE id=$1",[job.id,'Cover unavailable: '+error.message]);
        return created;
      }):created;
      await runReview(pool,story.id,job.id,write,undefined,3,expected);
    }catch(error){
      await progress.catch(()=>{});
      reportFailure(error,'generation','admin');
      await pool.query("UPDATE catalog_jobs SET stage='failed',error=$1 WHERE id=$2 AND stage NOT IN ('published','deleted','completed')",[(error as Error).message,job.id]);
    }
  }
  async function drain(){
    const client=await pool.connect();
    let locked=false;
    const running=new Set<Promise<void>>();
    let reserved=0;
    try {
      locked=(await client.query('SELECT pg_try_advisory_lock(128014,4) AS locked')).rows[0].locked;
      if(!locked)return;
      await client.query("UPDATE catalog_jobs SET stage='failed',error='Generation was interrupted. Generate again to retry.' WHERE stage NOT IN ('queued','published','failed','deleted','completed')");
      while(!closed){
        const jobs=await client.query<ClaimedJob>(`WITH next_jobs AS MATERIALIZED (
          SELECT j.id FROM catalog_jobs j WHERE j.stage='queued' AND (
            j.story_id IS NULL OR NOT EXISTS (SELECT 1 FROM catalog_jobs other WHERE other.story_id=j.story_id AND
              (other.stage NOT IN ('queued','published','completed','failed','deleted') OR
               (other.stage='queued' AND (other.created_at,other.id)<(j.created_at,j.id)))))
          ORDER BY j.created_at,j.id
          LIMIT (SELECT greatest(0,concurrency-$1::int) FROM catalog_generation_settings WHERE id=1)
        ) UPDATE catalog_jobs SET stage=CASE WHEN request ? 'action' OR story_id IS NOT NULL THEN 'starting' ELSE 'writing' END,detail=NULL FROM next_jobs
          WHERE catalog_jobs.id=next_jobs.id AND stage='queued'
          RETURNING catalog_jobs.id,request,checkpoint,story_id,
            (SELECT concurrency FROM catalog_generation_settings WHERE id=1) AS capacity`,[running.size+reserved]);
        // Share spare worker slots across review batches without exceeding catalog concurrency.
        let spare=Math.max(0,(jobs.rows[0]?.capacity??0)-running.size-reserved-jobs.rows.length);
        const batch=(job:ClaimedJob)=>job.request.action==='review'&&!job.request.only;
        let batches=jobs.rows.filter(batch).length;
        for(const job of jobs.rows){
          const extra=batch(job)?Math.min(job.request.chapter===undefined?spare:1,Math.ceil(spare/batches--)):0;
          reserved+=extra;spare-=extra;
          const task=runJob(job,1+extra).catch(console.error).finally(()=>{reserved-=extra;running.delete(task);});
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
