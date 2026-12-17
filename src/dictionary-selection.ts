import {catalog,type ItemKind,type Sense} from './catalog.ts';
import {strength,statusScores} from './strength.ts';
import {HttpError} from './store.ts';
import type {LearnerDatabase} from './postgres/learner-database.ts';

export type DictionarySelection={
  kind:ItemKind|'mixed'; level?:number; levels?:number[]; status?:string; q?:string; due?:boolean;
};

function plainPinyin(text:string){
  return text.toLowerCase().replace(/u:|v/g,'ü').normalize('NFD')
    .replace(/[\u0300\u0301\u0304\u030c]/g,'').replace(/[1-5\s'’\-]/g,'').normalize('NFC');
}

const levels=[1,2,3,4,5,6];
const entries=levels.flatMap(level=>{
  const characters=catalog.libraryItems('character',level);
  const words=catalog.libraryItems('word',level);
  return Array.from({length:Math.max(characters.length,words.length)},(_,i)=>[
    characters[i] && {...characters[i],kind:'character' as const},
    words[i] && {...words[i],kind:'word' as const}
  ].filter(Boolean)).flat();
});

export function validateSelection(request:DictionarySelection){
  if(!['mixed','character','word'].includes(request.kind) ||
    (request.level!==undefined&&!levels.includes(request.level)) ||
    (request.levels!==undefined&&(!Array.isArray(request.levels)||request.levels.some(n=>!levels.includes(n)))) ||
    (request.status && !Object.hasOwn(statusScores,request.status)) ||
    (request.q!==undefined&&typeof request.q!=='string') ||
    (request.due!==undefined&&typeof request.due!=='boolean'))
    throw new HttpError(400,'Choose valid Dictionary filters.');
}

type SearchSense={sense:Sense;sound:string;meaning:string};
const index=new Map<string,SearchSense[]>();
function indexed(item:typeof entries[number]){
  let result=index.get(item.text);
  if(!result){
    const primary=catalog.learningSense(item.text);
    const senses=catalog.get(item.kind,item.text)?.senses??[];
    const ordered=primary?[primary,...senses.filter(s=>s.meaning!==primary.meaning||s.pinyin!==primary.pinyin)]:senses;
    result=ordered.map(sense=>({sense,sound:plainPinyin(sense.pinyin),meaning:sense.meaning.toLowerCase()}));
    index.set(item.text,result);
  }
  return result;
}

export async function dictionarySelection(request:DictionarySelection,day:string,db?:LearnerDatabase){
  validateSelection(request);
  const selected=request.levels?.length?request.levels:request.level?[request.level]:levels;
  const query=request.q?.trim().toLowerCase()??'';
  const sound=plainPinyin(query);
  const rows=db?await db.prepare(`SELECT s.text,s.score,e.due_at,coalesce(p.points,0) AS points
    FROM reading_strength s LEFT JOIN item_encounters e USING(text)
    LEFT JOIN (SELECT text,count(*) AS points FROM practice_showings WHERE local_day=$1 GROUP BY text) p USING(text)`).all(day):[];
  const known=new Map(rows.map(row=>[String(row.text),row]));
  const now=Date.now();
  const familiar:string[]=[];
  const matches=[];
  for(const item of entries){
    if(!selected.includes(item.level)||request.kind!=='mixed'&&item.kind!==request.kind)continue;
    const row=known.get(item.text);
    const score=row?Number(row.score):null;
    const color=strength(score).color;
    if(row&&catalog.learningSense(item.text))familiar.push(item.text);
    if(request.status && request.status!==color)continue;
    let match:Sense|undefined;
    let exact=false;
    if(query){
      const senses=indexed(item);
      const direct=senses.find(s=>s.meaning===query||Boolean(sound&&s.sound===sound));
      exact=item.text===query||Boolean(direct);
      const found=direct??(item.text.includes(query)?senses[0]:senses.find(s=>
        s.meaning.includes(query)||Boolean(sound&&s.sound.includes(sound))));
      if(!found)continue;
      match=found.sense;
    }
    const due=row?.due_at!=null && row.due_at<=now?Number(row.due_at):Infinity;
    matches.push({...item,score,color,match,exact,due,points:Number(row?.points??0)});
  }
  if(query)matches.sort((a,b)=>Number(b.text===query)-Number(a.text===query)||Number(b.exact)-Number(a.exact));
  return {matches,familiar,seen:new Set(known.keys())};
}
