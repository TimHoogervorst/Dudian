import { randomInt } from 'node:crypto';
import {sublevels,storyVocabulary} from './story-levels.ts';
import { catalog } from './catalog.ts';
import type { ChapterQuestion,ReadingStore,Story } from './store.ts';
import type { StoryPlan } from './story-plan.ts';
import { reviewCandidates } from './strength.ts';
import { perfectScore } from './encounters.ts';

const roundSize={easy:2,medium:5,hard:10};

export function reviewBoundaries(plan:Pick<StoryPlan,'chapterCount'>){
  if(plan.chapterCount===1)return [0];
  return Array.from({length:Math.floor(plan.chapterCount/2)},(_,i)=>2*i+1);
}

export async function planWordReviews(store:ReadingStore,plan:StoryPlan){
  if(plan.characters?.beginner)return [];
  const boundaries=reviewBoundaries(plan);
  const size=roundSize[plan.difficulty];
  const focus=new Set([...plan.newWords,...plan.reviewWords,...(plan.compound?[plan.compound]:[])]);
  const chars=new Set([...plan.newCharacters,...plan.reviewCharacters??[],...[...focus].join('')]);

  const cooling=new Set((await store.db.prepare("SELECT DISTINCT word FROM word_actions WHERE kind='difficulty' AND at>$1")
    .all(Date.now()-86400000)).map(row=>String(row.word)));
  const vocabulary=[...new Set([...focus,...plan.background])];
  const scores=new Map((await reviewCandidates(store.db,Date.now())).map(item=>[item.text,item]));
  const ranked=vocabulary.filter(word=>[...word].length>1 && !cooling.has(word) && catalog.get('word',word))
    .map(word=>({word,focus:focus.has(word),related:[...word].filter(c=>chars.has(c)).length,
      score:scores.get(word)?.score??5,dueAt:scores.get(word)?.dueAt??Infinity,tie:Math.random()}))
    .filter(item=>item.score<perfectScore)
    .sort((a,b)=>Number(b.focus)-Number(a.focus)||b.related-a.related||a.score-b.score||b.tie-a.tie);
  const overdue=ranked.filter(item=>item.dueAt<=Date.now()).sort((a,b)=>a.dueAt-b.dueAt);
  const reserved=overdue.slice(0,boundaries.length).map(item=>item.word);
  const pool=[...new Set([...reserved,...ranked.map(item=>item.word)])].slice(0,size*boundaries.length);
  if(pool.length<size){
    for(const word of vocabulary){
      if(!pool.includes(word) && catalog.get('word',word))pool.push(word);
      if(pool.length===size)break;
    }
    if(!pool.length)return [];
  }
  return boundaries.map((chapter,i)=>{
    const assigned=pool.filter((_,index)=>index%boundaries.length===i);
    const words=[...assigned,...pool.filter(word=>!assigned.includes(word))].slice(0,size);
    return {chapter,words};
  });
}

export function catalogWordReviews(plan:Pick<StoryPlan,'chapterCount'|'difficulty'|'newCharacters'|'storyLevel'|'hskLimit'|'characters'>,chapters:Story['chapters'],rankAllAt?:number){
  if(plan.characters?.beginner||plan.storyLevel===0)return [];
  const focus=new Set(plan.newCharacters);
  const reviewed=new Set<string>();
  const available=new Set<string>();
  const boundaries=new Set(reviewBoundaries(plan));
  const rounds:{chapter:number;words:string[]}[]=[];
  const recent=new Set<string>();
  const band=plan.storyLevel===undefined?plan.hskLimit:storyVocabulary(plan.storyLevel)?.band;
  for(const [chapter,section] of chapters.entries()){
    for(const token of section.paragraphs.flat()){
      if(token.entry && !token.generalMeaning && token.meaning){
        available.add(token.entry);
        recent.add(token.entry);
      }
    }
    if(!boundaries.has(chapter))continue;
    const uncovered=new Set([...recent].flatMap(word=>[...word].filter(c=>focus.has(c))));
    const words:string[]=[];
    const remaining=new Set(available);
    function rank(word:string){
      const chars=[...new Set(word)];
      const coverage=chars.filter(c=>uncovered.has(c)).length;
      const tier=coverage?0:chars.some(c=>focus.has(c))?1:
        plan.storyLevel!==undefined&&chars.some(c=>sublevels.get(c)===plan.storyLevel)?2:
        band!==undefined&&chars.some(c=>catalog.characterLevel(c)===band)?3:4;
      return [Number(reviewed.has(word)),tier,-coverage,Number(!recent.has(word)),Number(chars.length===1)];
    }
    function rankedWords(){
      return [...remaining].map(word=>({word,rank:rank(word)})).sort((a,b)=>{
        for(let i=0;i<a.rank.length;i++)if(a.rank[i]!==b.rank[i])return a.rank[i]-b.rank[i];
        return 0;
      });
    }
    while(remaining.size && (chapter===rankAllAt||words.length<roundSize[plan.difficulty])){
      const ranked=rankedWords();
      if(chapter===rankAllAt&&!uncovered.size){
        words.push(...ranked.map(item=>item.word));break;
      }
      const [best]=ranked;
      words.push(best.word);
      remaining.delete(best.word);
      for(const c of best.word)uncovered.delete(c);
    }
    if(words.length)rounds.push({chapter,words});
    if(chapter===rankAllAt)break;
    for(const word of words)reviewed.add(word);
    recent.clear();
  }
  return rounds;
}

function shuffled<T>(items:T[]){
  const copy=[...items];
  for(let i=copy.length-1;i>0;i--){const j=randomInt(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
}

export function wordReviewCards(chapters:Story['chapters'],end:number,words:string[],round:number,source?:{chapter:number;paragraph:number}):ChapterQuestion[]{
  const occurrences=chapters.slice(0,end+1).flatMap((c,sourceChapter)=>c.paragraphs.flatMap((tokens,paragraph)=>
    tokens.map((item,token)=>({item,sourceChapter,paragraph,token}))));
  const entries=words.map(word=>occurrences.find(({item,sourceChapter,paragraph})=>item.entry===word && !item.generalMeaning && item.meaning &&
    (!source || sourceChapter===source.chapter && paragraph===source.paragraph))!);
  return shuffled(entries).map(({item,sourceChapter,paragraph,token})=>{
    const accepted=new Set(catalog.get('word',item.text)!.senses.map(s=>s.meaning.toLowerCase()));
    const alternatives=shuffled(entries.filter(other=>other.item!==item)).map(other=>other.item.meaning!);
    const distractors:string[]=[];
    for(const meaning of [...alternatives,'a lighthouse','an orchestra','a thunderstorm']){
      if(accepted.has(meaning.toLowerCase()))continue;
      distractors.push(meaning);accepted.add(meaning.toLowerCase());
      if(distractors.length===2)break;
    }
    const meanings=shuffled([item.meaning!,...distractors]);
    return {reviewRound:round,word:item.text,sense:item.sense!,characters:[],sourceChapter,paragraph,token,
      prompt:{zh:item.text,words:[item.text],en:item.meaning!},choices:meanings.map(en=>({zh:'',en})),correct:meanings.indexOf(item.meaning!)};
  });
}
