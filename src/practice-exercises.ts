import type { LearnerDatabase } from './postgres/learner-database.ts';
import { catalog,entryKind,type ItemKind } from './catalog.ts';
import { storedExample } from './flashcard-example.ts';
import {dictionarySelection,validateSelection,type DictionarySelection} from './dictionary-selection.ts';
import { HttpError } from './store.ts';
import {hskReadingProgress} from './strength.ts';
import {nextTestLevel} from './milestone-progress.ts';

type Target={text:string;kind:ItemKind;pinyin:string;meaning:string;senseId?:string;credit?:string[];exampleWord?:string};
export type Exercise={type:'choice'|'match';targets:Target[];options:string[]};
export type PracticeRequest=DictionarySelection & {words?:string[];tutorialRun?:string};

function shuffle<T>(items:T[]){
  const result=[...items];
  for(let i=result.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
function target(text:string,level?:number):Target{
  const kind=entryKind('word',text);
  const sense=level?catalog.learningSense(text):catalog.studySense(text);
  if(!sense)throw new HttpError(400,'Unknown practice entry.');
  const credit=level&&kind==='word'?[...new Set(text)].filter(c=>!catalog.standalone(c,level)):undefined;
  return {kind,text,credit:credit?.length?credit:undefined,pinyin:sense.pinyin,meaning:sense.meaning,senseId:sense.id};
}
function gloss(meaning:string){
  return meaning.toLowerCase().replace(/\([^)]*\)/g,'').trim().replace(/^(?:to|a|an|the) /,'').trim();
}
const glosses=new Map<string,Set<string>>();
function senses(item:Target){
  let meanings=glosses.get(item.text);
  if(!meanings){
    meanings=new Set(catalog.get(item.kind,item.text)!.senses.flatMap(s=>[s.meaning,...s.meaning.split(/[;,]/)].map(gloss)));
    glosses.set(item.text,meanings);
  }
  return meanings;
}
function distinct(group:Target[],item:Target){
  const meanings=senses(item);
  return group.every(other=>gloss(other.meaning)!==gloss(item.meaning)&&!meanings.has(gloss(other.meaning))&&!senses(other).has(gloss(item.meaning))&&other.text!==item.text);
}
function pool(level:number){
  return [...catalog.libraryItems('word',level),...catalog.libraryItems('character',level)].map(i=>i.text);
}
export function practiceDay(zone:string){
  try{return new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(Date.now());}
  catch{throw new HttpError(400,'Unknown time zone.');}
}
// The list, the practice button and continuation rounds share the same eligibility check.
export async function practiceSelection(db:LearnerDatabase,request:DictionarySelection,day:string,excluded:string[]=[]){
  const {matches,familiar:entries,seen}=await dictionarySelection(request,day,db);
  const levels=request.levels?.length?request.levels:request.level?[request.level]:[];
  const allLevels=!levels.length||new Set(levels).size===6;
  const level=allLevels?Math.min(6,await nextTestLevel(db),1+Math.floor(await hskReadingProgress(db))):Math.max(...levels);
  const familiar=entries.filter(text=>catalog.standalone(text,level));
  const known=new Set(familiar);
  const skip=new Set(excluded);
  const preferred=matches.filter(item=>known.has(item.text)&&(!request.due||Number.isFinite(item.due))).map(i=>i.text);
  const first=new Set(preferred);
  const fallback=familiar.filter(text=>!first.has(text));
  const options={preferred,fallback,level,levels:allLevels?[]:levels,seen};
  const due=new Set<string>();
  const targets=[];
  let resting=false,tooFew=false;
  for(const item of matches){
    if(item.score===null||item.color==='gold'||skip.has(item.text)||!known.has(item.text))continue;
    if(request.due&&!Number.isFinite(item.due))continue;
    if(item.points>=2){resting=true;continue;}
    const current=target(item.text,level);
    if(!familiar.some(text=>text!==item.text&&distinct([current],target(text,level)))){
      tooFew=true;
      continue;
    }
    if(Number.isFinite(item.due))due.add(item.text);
    targets.push({...item,score:item.score});
  }
  const emptyMessage=tooFew?'Keep reading to unlock more practice.':resting?'All done for today!':'Nothing to practice yet.';
  return {matches,options,targets,due,emptyMessage};
}
type Options={preferred:string[];fallback:string[];level:number;levels:number[];seen:Set<string>};

function exampleWord(item:Target,{level,levels,seen}:Options){
  const words=catalog.get('character',item.text)?.examples??[];
  let best=Infinity;
  const candidates:string[]=[];
  for(const word of words){
    if(word.level>level)continue;
    const selected=levels.length?levels.includes(word.level):word.level===level;
    const familiar=seen.has(word.text);
    if(!selected&&!familiar)continue;
    const sense=catalog.learningSense(word.text);
    if(!sense||![...word.text].some((c,i)=>c===item.text&&sense.syllables[i]?.toLowerCase()===item.pinyin.toLowerCase()))continue;
    const related=gloss(sense.meaning).split(' ').includes(gloss(item.meaning));
    // Break ties within each familiarity tier by level, then shared meaning.
    const tier=selected?(familiar?0:1):2;
    const rank=tier*4+(word.level===catalog.characterLevel(item.text)?0:2)+(related?0:1);
    if(rank<best){best=rank;candidates.length=0;}
    if(rank===best)candidates.push(word.text);
  }
  return candidates.length?candidates[Math.floor(Math.random()*candidates.length)]:undefined;
}

function matchingExercise(texts:Iterable<string>,level?:number):Exercise|undefined{
  const group:Target[]=[];
  for(const text of texts){
    const item=target(text,level);
    if(distinct(group,item))group.push(item);
    if(group.length===5)break;
  }
  if(group.length>=2)return {type:'match',targets:group,options:shuffle(group.map(i=>i.meaning))};
}

function meaningChoice(text:string,alternatives:string[]|Options):Exercise{
  const level=Array.isArray(alternatives)?undefined:alternatives.level;
  const item=target(text,level);
  if(item.kind==='character'&&!Array.isArray(alternatives))item.exampleWord=exampleWord(item,alternatives);
  const choices=[item];
  const ordered=Array.isArray(alternatives)?shuffle(alternatives):
    [...shuffle(alternatives.preferred),...shuffle(alternatives.fallback)];
  for(const text of ordered){
    const other=target(text,level);
    if(distinct(choices,other))choices.push(other);
    if(choices.length===6)break;
  }
  return {type:'choice',targets:[item],options:shuffle(choices.map(i=>i.meaning))};
}

export function placementWordCheck(text:string,level:number){
  if(!catalog.studySense(text))return;
  return meaningChoice(text,pool(level).filter(word=>catalog.studySense(word)));
}

// Keep examples and distractors within the vocabulary of this set.
export function lessonExercises(words:string[],glosses:Record<string,string>,pictures:boolean){
  const items=shuffle(words.map(text=>({...target(text),meaning:glosses[text]})));
  const visual=items.filter(t=>'猫狗水茶米家大小'.includes(t.text));
  const exercises:Exercise[]=[];
  if(pictures&&visual.length>=2){
    for(const entry of visual)items.splice(items.indexOf(entry),1);
    if(visual.length===2)exercises.push({type:'match',targets:visual,options:shuffle(visual.map(t=>t.meaning))});
    else for(const entry of visual)exercises.push({type:'choice',targets:[entry],options:shuffle(visual.map(t=>t.meaning))});
  }
  while(items.length){
    if(items.length>=4 && (exercises.length%3===0||!exercises.some(e=>e.type==='match'))){
      const targets=items.splice(0,Math.min(5,items.length-2));
      exercises.push({type:'match',targets,options:shuffle(targets.map(t=>t.meaning))});
    }else{
      const item=items.shift()!;
      const others=shuffle(words.map(w=>glosses[w]).filter(m=>m!==item.meaning)).slice(0,2);
      exercises.push({type:'choice',targets:[item],options:shuffle([item.meaning,...others])});
    }
  }
  return exercises;
}

export async function exerciseView(db:LearnerDatabase,exercise:Exercise,hskLimit?:number,familiarOnly=false){
  const item=exercise.targets[0];
  const example=exercise.type==='choice'?await storedExample(db,item.kind,item.text,item):undefined;
  let showExample=example&&(!hskLimit||catalog.usesCharactersThrough(example.before+example.target+example.after,hskLimit));
  if(example&&showExample&&familiarOnly){
    const characters=[...new Set((example.before+example.target+example.after).match(/\p{Script=Han}/gu)??[])];
    const seen=await db.prepare("SELECT text FROM reading_strength WHERE kind='character' AND text=ANY($1::text[])").all(characters);
    showExample=seen.length===characters.length;
  }
  return {type:exercise.type,options:exercise.options,...(item.exampleWord?{exampleWord:item.exampleWord}:{}),example:showExample?example:undefined,targets:exercise.targets.map(({text,pinyin})=>({text,pinyin}))};
}

export function checkExercise(exercise:Exercise,answers:number[],tapPairs=false){
  // A missed tap leaves that translation available for another target.
  const reusable=tapPairs&&exercise.type==='match';
  if(!Array.isArray(answers)||answers.length!==exercise.targets.length||(!reusable&&new Set(answers).size!==answers.length)||
     answers.some(i=>!Number.isInteger(i)||i<0||i>=exercise.options.length))
    throw new HttpError(400,'Choose one meaning for every entry.');
  return exercise.targets.map((target,row)=>{
    const chosen=exercise.options[answers[row]];
    return {text:target.text,chosen,meaning:target.meaning,correct:chosen===target.meaning};
  });
}

export function planMilestoneWordPractice(level:number){
  const options=shuffle(pool(level).filter(text=>{
    const sense=catalog.studySense(text);
    return sense&&catalog.usesCharactersThrough(sense.meaning,level);
  }));
  const remaining=new Set(options);
  return function nextSection(){
    return Array.from({length:5},(_,index)=>{
      const exercise=(index===2?matchingExercise(remaining):undefined)
        ??meaningChoice(remaining.values().next().value!,options);
      for(const item of exercise.targets)remaining.delete(item.text);
      return exercise;
    });
  };
}

export function availableExercise(exercise:Exercise,available:Set<string>,options:Options){
  const targets=exercise.targets.filter(item=>available.has(item.text));
  if(targets.length===exercise.targets.length)return exercise;
  if(targets.length===0)return null;
  if(targets.length===1)return meaningChoice(targets[0].text,options);
  return {...exercise,targets,options:exercise.options.filter(option=>targets.some(t=>t.meaning===option))};
}

// Reserve one target per round, then spend four extra targets per full board.
export function matchingRounds(count:number){
  const indices=new Set<number>();
  if(count<19)return indices;
  const boards=Math.min(Math.floor((count-15)/4),2+Math.floor(Math.random()*3));
  const positions=shuffle(Array.from({length:15},(_,i)=>i));
  for(const i of positions){
    if(indices.size>=boards)break;
    if(!indices.has(i-1)&&!indices.has(i+1))indices.add(i);
  }
  return indices;
}

export async function planExercises(db:LearnerDatabase,request:PracticeRequest,excluded:string[],extension:boolean,day:string){
  const {level=1,words,kind}=request;
  validateSelection(request);
  if(words!==undefined&&(!Array.isArray(words)||!words.length||words.some(w=>typeof w!=='string'||!catalog.get(kind==='character'?'character':'word',w))))
    throw new HttpError(400,'Choose valid practice entries.');
  const selection=words?undefined:await practiceSelection(db,request,day,excluded);
  const ranked=shuffle(selection?.targets??[]).sort((a,b)=>a.due===b.due?a.score-b.score:a.due-b.due);
  const due=ranked.filter(i=>Number.isFinite(i.due));
  const candidates=extension?due:ranked;
  const boards=matchingRounds(candidates.length);
  const remaining=new Set(words??candidates.slice(0,15+4*boards.size).map(i=>i.text));
  const options=selection?.options??pool(catalog.get(entryKind('word',words![0]),words![0])?.level??level);
  const exercises:Exercise[]=[];
  while(remaining.size&&(words||exercises.length<15)){
    const n=exercises.length;
    const match=remaining.size>=2&&(words?n%3===0&&remaining.size>=3:boards.has(n));
    const overdueFirst=new Set([...due.filter(i=>remaining.has(i.text)).map(i=>i.text),...remaining]);
    const board=match?matchingExercise(overdueFirst,selection?.options.level):undefined;
    if(board){
      for(const item of board.targets)remaining.delete(item.text);
      exercises.push(board);
    }else{
      // Alternate kinds when their best available targets have equal priority.
      const first=remaining.values().next().value!;
      const best=ranked.find(i=>i.text===first);
      const preferred=n%2?'word':'character';
      const picked=!words&&!extension&&best?ranked.find(i=>remaining.has(i.text)&&i.score===best.score&&i.due===best.due&&entryKind('word',i.text)===preferred)?.text:undefined;
      const text=picked??first;
      remaining.delete(text);
      exercises.push(meaningChoice(text,options));
    }
  }
  return {exercises,emptyMessage:selection?.emptyMessage??'Nothing to practice yet.'};
}
