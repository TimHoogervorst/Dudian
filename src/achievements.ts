import type {LearnerDatabase} from './postgres/learner-database.ts';
import {HttpError} from './store.ts';

const milestones={
  book:[10,50,100], scenario:[10,50,100], dialogue:[10,50,100],
  morning:[5,20,50], weekday:[3,5,7], practice:[10,50,100]
};
type Counts=Partial<Record<keyof typeof milestones,number>> & {weekdays?:number[]};

export function badges(counts:Counts,previous?:Counts) {
  return (Object.keys(milestones) as (keyof typeof milestones)[]).flatMap(id=>{
    const thresholds=milestones[id];
    const count=counts[id]??0;
    const tier=thresholds.filter(min=>count>=min).length;
    const before=previous?.[id]??0;
    if(previous && (!tier || before>=count || before>=thresholds[2]))return [];
    return [{id,count,tier,next:thresholds[tier]??null,
      ...(id==='weekday'?{weekdays:counts.weekdays}:{}),
      ...(previous?{gain:count-before,upgraded:before<thresholds[tier-1]}:{})}];
  });
}

export function localReadingTime(at:number,zone?:string) {
  if(!zone)return {day:null,morning:null};
  try{
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(at);
    const value=(name:string)=>parts.find(part=>part.type===name)!.value;
    const hour=Number(value('hour'));
    return {day:[value('year'),value('month'),value('day')].join('-'),morning:hour>=5 && hour<10};
  }catch{throw new HttpError(400,'Unknown reading time zone.');}
}

export async function readingCounts(db:LearnerDatabase):Promise<Counts>{
  const row=await db.prepare(`SELECT
    count(*) FILTER (WHERE coalesce(s.content#>>'{format,type}','book')='book')::int AS book,
    count(*) FILTER (WHERE s.content#>>'{format,type}'='scenario')::int AS scenario,
    count(*) FILTER (WHERE s.content#>>'{format,type}'='dialogue')::int AS dialogue,
    count(DISTINCT c.local_day) FILTER (WHERE c.morning)::int AS morning,
    count(DISTINCT extract(isodow FROM c.local_day))::int AS weekday,
    array_agg(DISTINCT extract(isodow FROM c.local_day)::int) FILTER (WHERE c.local_day IS NOT NULL) AS weekdays
    FROM story_completions c JOIN stories s ON s.id=c.story_id`).get();
  return row??{};
}

export async function practiceCount(db:LearnerDatabase) {
  const row=await db.prepare(`SELECT count(*)::int AS count FROM practice_sets
    WHERE jsonb_array_length(exercises)>0 AND jsonb_array_length(exercises)=jsonb_array_length(answers)`).get();
  return Number(row?.count??0);
}
