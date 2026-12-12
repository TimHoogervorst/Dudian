import {sublevels} from './story-levels.ts';
import {progressForScores,recordedStrengths} from './strength.ts';
import type {LearnerDatabase} from './postgres/learner-database.ts';

export function learnerStep(progress:number){
  return Math.min(60,Math.floor(progress*10+1e-8));
}

export function bandAt(step:number){
  return Math.min(6,Math.floor(step/10)+1);
}

export function fitProfile(scores:Awaited<ReturnType<typeof recordedStrengths>>){
  const step=learnerStep(progressForScores(scores));
  const last=step===0?0:Math.min(step+4,bandAt(step)*10-1);
  const needs=new Map<string,number>();
  for(const [char,level] of sublevels)if(level*10<=last)needs.set(char,1);
  for(const item of scores){
    if(item.kind!=='character')continue;
    if(item.score>=6)needs.delete(item.text);
    else needs.set(item.text,item.score<0?3:2);
  }
  return {step,needs};
}

type Profile=ReturnType<typeof fitProfile>;
export function storyFit(profile:Profile,level:number,characters:string[]){
  const step=Math.round(level*10),distance=Math.abs(step-profile.step);
  if(bandAt(step)>bandAt(profile.step))return {label:'Locked',group:0,first:0,second:0,distance};
  let first=0,second=0;
  for(const char of characters){
    const priority=profile.needs.get(char)??0;
    if(priority>=first){second=first;first=priority;}
    else if(priority>second)second=priority;
  }
  const nearby=distance<=2 && first>0;
  const reinforcement=step<profile.step && first>=2;
  const group=nearby?3:reinforcement?2:1;
  return {label:group>=2?'Recommended':'Unrecommended',group,first,second,distance};
}

type Ranked={id:string,fit:ReturnType<typeof storyFit>};
export function compareFit(a:Ranked,b:Ranked){
  return b.fit.group-a.fit.group || b.fit.first-a.fit.first || b.fit.second-a.fit.second ||
    a.fit.distance-b.fit.distance || a.id.localeCompare(b.id);
}

// Both Home's ranking and its status labels use recorded progress for this learner.
export const startedStoryIds=`SELECT story_id FROM quiz_attempts WHERE choice IS NOT NULL
  UNION SELECT story_id FROM chapter_completions WHERE current_reading`;

const shortlists=new WeakMap<LearnerDatabase,{key:string,step:number,ids:string[]}>();
export const homeShelfSize=8;
export async function homePicks(db:LearnerDatabase){
  const revision=await db.prepare(`SELECT revision,fit_revision FROM catalog_revision CROSS JOIN score_tracking`).get();
  const key=JSON.stringify(revision);
  const cached=shortlists.get(db);
  if(cached && cached.key===key)return cached;
  const profile=fitProfile(await recordedStrengths(db));
  async function candidates(min:number,max:number,characters:string[]){
    if(min>max || !characters.length)return [];
    const rows=await db.prepare(`SELECT id,(content->>'storyLevel')::numeric AS level,focus_characters,
      s.id IN (${startedStoryIds}) AS started
      FROM stories s
      WHERE NOT s.archived AND (content->>'storyLevel')::numeric BETWEEN $1 AND $2 AND focus_characters && $3::text[]
      AND NOT EXISTS (SELECT FROM story_completions WHERE story_id=s.id AND current_reading)`).all(min/10,max/10,characters);
    return rows.map(row=>({id:String(row.id),started:Boolean(row.started),fit:storyFit(profile,row.level,row.focus_characters)}));
  }
  const ceiling=bandAt(profile.step)===6?60:bandAt(profile.step)*10-1;
  const matches=await candidates(Math.max(0,profile.step-2),Math.min(ceiling,profile.step+2),[...profile.needs.keys()]);
  if(matches.filter(match=>!match.started).length<homeShelfSize){
    const review=[...profile.needs].filter(([,need])=>need>=2).map(([char])=>char);
    matches.push(...await candidates(0,profile.step-3,review));
  }
  // One spare lets Home exclude the current story even when the banner changes.
  const ids=matches.sort((a,b)=>Number(a.started)-Number(b.started) || compareFit(a,b))
    .slice(0,homeShelfSize+1).map(match=>match.id);
  if(!ids.length){
    // At 6.0 every curriculum character can already be Strong. A newly placed
    // reader still needs a first story even when no focus character needs review.
    const first=await db.prepare(`SELECT s.id FROM stories s
      WHERE NOT s.archived AND EXISTS (SELECT FROM reader_preferences WHERE placement->>'phase'='done' AND placement ? 'revision')
      AND NOT EXISTS (SELECT FROM opened_stories) AND NOT EXISTS (SELECT FROM story_completions WHERE current_reading)
      AND (s.content->>'storyLevel')::numeric BETWEEN 0 AND $1
      ORDER BY abs((s.content->>'storyLevel')::numeric-$2),s.id LIMIT 1`).get(ceiling/10,profile.step/10);
    if(first)ids.push(first.id);
  }
  const result={key,ids,step:profile.step};
  shortlists.set(db,result);
  return result;
}
