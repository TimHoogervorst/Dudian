import {catalog,type ItemKind} from './catalog.ts';
import {progressForScores,statusScores} from './strength.ts';

export type Score={kind:ItemKind;text:string;score:number;estimated?:boolean};
type Card={kind:ItemKind;text:string;level:number;selected:boolean};
type Targets=Record<ItemKind,number>;
export type Round={targets:Targets;cards:Card[]};
const kinds=['character','word'] as const;
const bands=Array.from({length:6},(_,i)=>kinds.map(kind=>({
  kind,level:i+1,texts:[...new Set(catalog.libraryItems(kind,i+1).map(item=>item.text))]
})));
const clamp=(level:number)=>Math.max(1,Math.min(6,level));

export function nextTarget(target:number,cards:Card[]){
  let earned=0,total=0;
  for(const card of cards){
    // Quarter units keep the 0.75 / 1 / 1.25 weights integral.
    const weight=4+card.level-target;
    total+=weight;
    if(card.selected)earned+=weight;
  }
  const rate=earned/total;
  return clamp(target+(rate<=.25?-2:rate<.5?-1:rate<.75?0:rate<.9?1:2));
}

function shuffle<T>(items:T[]){
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}

export function quickRound(rounds:Round[],opening=1):Round{
  const previous=rounds.at(-1),seen=new Set(rounds.flatMap(r=>r.cards.map(c=>c.text)));
  const targets={character:opening,word:opening},cards:Card[]=[];
  kinds.forEach((kind,index)=>{
    if(previous)targets[kind]=nextTarget(previous.targets[kind],previous.cards.filter(c=>c.kind===kind));
    const target=targets[kind];
    for(const offset of [-1,0,1]){
      const level=clamp(target+offset);
      const pool=bands[level-1][index].texts.filter(text=>!seen.has(text));
      for(const text of shuffle(pool).slice(0,offset===0?4:2)){
        seen.add(text);
        cards.push({kind,text,level,selected:false});
      }
    }
  });
  return {targets,cards:shuffle(cards)};
}

export function quickComplete(rounds:Round[]){
  return rounds.length>=3 || (rounds.length>=2 && rounds.every(r=>r.cards.every(c=>!c.selected&&c.level<=2)));
}

export function recognized(rounds:Round[]):Score[]{
  return rounds.flatMap(r=>r.cards.filter(c=>c.selected).map(({kind,text})=>({kind,text,score:statusScores.green})));
}

export function quickEstimate(rounds:Round[]){
  const cards=rounds.flatMap(r=>r.cards);
  const minimum=progressForScores(recognized(rounds));
  const coverage:number[]=[];
  let uneven=false;
  for(const [index,kind] of kinds.entries()){
    const observed=bands.map(b=>b[index]).flatMap(({level})=>{
      const sample=cards.filter(c=>c.kind===kind&&c.level===level);
      return sample.length?[{level,rate:sample.filter(c=>c.selected).length/sample.length}]:[];
    });
    for(const {level,rate} of observed){
      if(observed.some(o=>o.level<level&&rate-o.rate>=.25))uneven=true;
    }
    for(const band of bands){
      const {level,texts}=band[index];
      const lower=observed.findLast(o=>o.level<level),upper=observed.find(o=>o.level>=level);
      const rate=!upper?0:!lower?upper.rate:
        lower.rate+(upper.rate-lower.rate)*(level-lower.level)/(upper.level-lower.level);
      // Each HSK band contributes one point, shared by all entries in that band.
      coverage.push(rate*texts.length/(band[0].texts.length+band[1].texts.length));
    }
  }
  const level=Math.max(minimum,Math.round(coverage.reduce((a,b)=>a+b,0)*10)/10);
  const confident=!uneven&&kinds.every(kind=>cards.filter(c=>c.kind===kind&&Math.abs(c.level-level)<=1).length>=4);
  const width=confident ? 0.5 : 1;
  return {level,minimum,confident,low:Math.max(minimum,level-width),high:Math.min(6,level+width)};
}

// Preserve direct evidence. Fill unknown entries before strengthening weak imported
// ones, and leave missed quick-test entries until the chosen level requires them.
export function fitScores(target:number,scores:Score[],ordered:Score[],missed:Set<string>){
  const direct=scores.filter(s=>!s.estimated);
  const minimum=progressForScores(direct);
  const baseline=progressForScores(scores);
  if(target===baseline)return scores;
  const reducing=target<baseline;
  const result=new Map((reducing?direct:scores).map(s=>[s.text,s]));
  let remaining=target-(reducing?minimum:baseline);
  const sizes=new Map<string,number>();
  for(const band of bands){
    const size=band[0].texts.length+band[1].texts.length;
    for(const group of band)for(const text of group.texts)sizes.set(text,size);
  }
  const strong=statusScores.green;
  const candidates=reducing?scores.filter(s=>s.estimated):
    [...ordered.filter(s=>!result.has(s.text)&&!missed.has(s.text)),
     ...ordered.filter(s=>result.has(s.text)||missed.has(s.text))];
  for(const entry of candidates){
    if(remaining<1e-10)break;
    const size=sizes.get(entry.text);
    if(!size)continue;
    const previous=result.get(entry.text);
    const current=Math.max(0,previous?.score??0);
    const gain=Math.min(Math.min(strong,entry.score)-current,remaining*size*strong);
    if(gain<=0)continue;
    result.set(entry.text,{...(previous??entry),score:current+gain});
    remaining-=gain/(size*strong);
  }
  return [...result.values()];
}
