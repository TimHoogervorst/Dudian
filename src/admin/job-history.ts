import {ensureDraft} from './versions.ts';
import {randomInt,randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {transaction} from '../postgres/database.ts';
import {HttpError} from '../store.ts';
import {focusExamples,planChapters} from '../catalog-chapters.ts';
import {storyVocabulary} from '../story-levels.ts';
import {scenarioSubjects} from '../scenarios.ts';
import {insights} from './insights.ts';
import {enqueue} from './jobs.ts';
import {difficulties,validLength} from '../story-plan.ts';
import {focusBudget} from '../story-difficulty.ts';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function enqueueBatch(pool:Pool,input:any){
  const {id,start,end,focusCount,difficulty,chapterCount,type}=input??{};
  if(!uuid.test(id)||typeof start!=='number'||typeof end!=='number'||!storyVocabulary(start)||!storyVocabulary(end)||start>=end||
    !difficulties.includes(difficulty)||!validLength(chapterCount)||!['book','dialogue','scenario'].includes(type)||
    !Number.isInteger(focusCount)||focusCount<0||focusCount>focusBudget(difficulty,chapterCount))
    throw new HttpError(400,'Choose a valid level range, reading type, length, difficulty and focus count.');
  if(type==='scenario' && start<2.5)throw new HttpError(400,'Scenarios are available from story level 2.5.');
  const data=await insights(pool);
  return transaction(pool,async db=>{
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[id]);
    const existing=(await db.query('SELECT request FROM catalog_jobs WHERE batch_id=$1 ORDER BY (request->>\'storyLevel\')::numeric',[id])).rows;
    if(existing.length){
      const first=existing[0].request;
      if(first.storyLevel!==start||existing.at(-1)!.request.storyLevel!==end||first.focusCount!==focusCount||
        first.difficulty!==difficulty||first.chapterCount!==chapterCount||first.type!==type)throw new HttpError(409,'This request ID belongs to another batch.');
      return {id};
    }
    const coverage=new Map(data.characters.map(c=>[c.text,c.stories]));
    const used=new Set<string>(),missing:number[]=[];
    for(let tenth=Math.round(start*10);tenth<=Math.round(end*10);tenth++){
      const storyLevel=tenth/10,band=storyVocabulary(storyLevel)!.band;
      const subjects=type==='scenario'?scenarioSubjects.filter(s=>s.level<=storyLevel):data.subjects.filter(s=>s.level<=band);
      const unused=subjects.filter(s=>!used.has(s.zh));
      const options=unused.length?unused:subjects;
      const subject=options[randomInt(options.length)].zh;
      const topicCharacters=type==='scenario'?scenarioSubjects.find(s=>s.zh===subject)!.characters:undefined;
      used.add(subject);
      const demand=new Map(data.suggestions.filter(s=>s.band===band&&s.difficulty===difficulty).map(s=>[s.character,s.total]));
      const candidates=Object.keys(focusExamples(storyLevel)).map(text=>{
        const weight=(1+(demand.get(text)??0))/(1+(coverage.get(text)??0));
        return {text,priority:-Math.log(1-Math.random())/weight};
      }).sort((a,b)=>a.priority-b.priority);
      const characters:string[]=[];
      for(const {text} of candidates){
        if(!focusCount)break;
        const size=planChapters(storyLevel,[...characters,text],chapterCount,0,topicCharacters).focus.flat().length;
        if(size<=focusCount)characters.push(text);
        if(size===focusCount)break;
      }
      if(focusCount&&!characters.length){missing.push(storyLevel);continue;}
      await enqueue(db,{id:randomUUID(),storyLevel,type,difficulty,chapterCount,focusCount,subject,characters},false,id);
    }
    if(missing.length)throw new HttpError(400,'No focus fits at '+missing.map(l=>l.toFixed(1)).join(', ')+'. Adjust the count or range.');
    return {id};
  });
}

export async function enqueueAction(pool:Pool,storyId:string,action:string,id:string=randomUUID(),options:{exercises?:'keep'|'fresh';revision?:string;retry?:boolean;paragraph?:number;round?:number;word?:string;only?:string;chapter?:number;question?:number;version?:number;replace?:boolean}={}){
  if(!uuid.test(id))throw new HttpError(400,'Invalid job ID.');
  return transaction(pool,async db=>{
    const prior=(await db.query('SELECT story_id,request FROM catalog_jobs WHERE id=$1',[id])).rows[0];
    if(prior){
      if(prior.story_id!==storyId||prior.request.action!==action)throw new HttpError(409,'Request ID already used.');
      return {id};
    }
    if(options.exercises!==undefined&&(action!=='review'||!['keep','fresh'].includes(options.exercises)||typeof options.revision!=='string'||
      options.only!==undefined||options.chapter!==undefined||options.round!==undefined))throw new HttpError(400,'Invalid exercise decision.');
    if([options.chapter,options.paragraph,options.question,options.round].some(n=>n!==undefined&&(!Number.isSafeInteger(n)||n<0))||
      options.paragraph!==undefined&&options.chapter===undefined||options.round===0||
      action==='improve'&&(options.chapter===undefined||options.paragraph!==undefined)||
      (action==='fix'||action==='improve')&&(options.only!==undefined||options.round!==undefined)||
      options.only!==undefined&&typeof options.only!=='string')throw new HttpError(400,'Invalid review target.');
    await ensureDraft(db,storyId,options.version,options.replace===true);
    const result=await db.query(`INSERT INTO catalog_jobs (id,story_id,request)
      SELECT $1,id,jsonb_build_object('action',$2::text,'title',content->>'title') || $4::jsonb FROM story_drafts WHERE id=$3
      ON CONFLICT(id) DO UPDATE SET request=catalog_jobs.request
      WHERE catalog_jobs.story_id=excluded.story_id AND catalog_jobs.request=excluded.request RETURNING id`,[id,action,storyId,JSON.stringify({exercises:options.exercises,revision:options.exercises?options.revision:undefined,retry:action==='review'&&options.retry===true?true:undefined,round:options.round,word:options.word,paragraph:options.paragraph,only:options.only,chapter:options.chapter,question:options.question})]);
    if(!result.rowCount)throw new HttpError(409,'Story unavailable or request ID already used.');
    return {id};
  });
}

export async function jobHistory(pool:Pool,page:number,group?:string){
  if(!Number.isSafeInteger(page)||page<1||page>1000000||group&&!uuid.test(group))throw new HttpError(400,'Invalid history page or job ID.');
  return (await pool.query(`WITH groups AS (
    SELECT coalesce(batch_id,id) AS key,max(created_at) AS newest FROM catalog_jobs
    WHERE ($1::uuid IS NULL OR coalesce(batch_id,id)=$1 OR id=$1)
    GROUP BY coalesce(batch_id,id) ORDER BY newest DESC,key DESC LIMIT 21 OFFSET $2), visible AS (SELECT * FROM groups ORDER BY newest DESC,key DESC LIMIT 20)
    SELECT j.id,j.batch_id,j.request,j.stage,j.detail,j.timeline,j.error,j.created_at,j.story_id,coalesce(d.content->>'title',s.title) title,j.fallbacks,
      coalesce(d.content,s.content)->'preview'->'characters' AS focus,(SELECT count(*)>20 FROM groups) AS has_more
    FROM visible g JOIN catalog_jobs j ON coalesce(j.batch_id,j.id)=g.key
    LEFT JOIN stories s ON s.id=j.story_id LEFT JOIN story_drafts d ON d.id=j.story_id ORDER BY g.newest DESC,g.key DESC,(j.request->>'storyLevel')::numeric,j.id`,[group??null,(page-1)*20])).rows;
}
