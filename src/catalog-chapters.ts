import {catalog} from './catalog.ts';
import {storyVocabulary} from './story-levels.ts';

export const roster=[
  {id:'xiaobai',text:'小白',pinyin:'Xiǎobái'}, {id:'xiaoyue',text:'小月',pinyin:'Xiǎoyuè'},
  {id:'xiaolin',text:'小林',pinyin:'Xiǎolín'}, {id:'xiaoan',text:'小安',pinyin:'Xiǎo’ān'}, {id:'xiaowen',text:'小文',pinyin:'Xiǎowén'}
];

export interface ChapterPlan {
  names:string[];
  focus:string[][];
  examples:Record<string,string>;
}

// Use ordinary curriculum words as examples. A character-only dictionary entry
// may be a bound form that cannot be used alone in a learner's sentence.
const wordsByCharacter=new Map<string,string[]>();
for(const {text} of catalog.list('word'))for(const char of new Set(text)){
  const words=wordsByCharacter.get(char)??[];
  words.push(text);
  wordsByCharacter.set(char,words);
}
const cached=new Map<number,Record<string,string>>();
export function focusExamples(level:number){
  const previous=cached.get(level);
  if(previous)return previous;
  const {available,focusPool,extra,band}=storyVocabulary(level)!;
  const examples:Record<string,string>={};
  for(const char of focusPool){
    let best=Infinity;
    for(const word of wordsByCharacter.get(char)??[]){
      if((catalog.wordLevel(word)??Infinity)>band)continue;
      if(![...word].every(c=>available.includes(c)||extra.includes(c)))continue;
      const companions=[...new Set(word)].filter(c=>c!==char&&!available.includes(c));
      const score=companions.length*100+word.length;
      if(score<best){best=score;examples[char]=word;}
    }
  }
  cached.set(level,examples);
  return examples;
}

export function planChapters(level:number,requested:string[],count:number,people:number,topicCharacters=''):ChapterPlan{
  const available=storyVocabulary(level)!.available+topicCharacters;
  const choices=focusExamples(level);
  const examples:Record<string,string>={};
  let groups:string[][]=[];
  for(const char of requested){
    const word=choices[char];
    if(!word)throw Error('No eligible curriculum example for '+char+'. Choose a different focus character.');
    examples[char]=word;
    const group=new Set([char,...[...word].filter(c=>!available.includes(c))]);
    const overlaps=groups.filter(items=>items.some(c=>group.has(c)));
    for(const items of overlaps)for(const c of items)group.add(c);
    groups=groups.filter(items=>!overlaps.includes(items));
    groups.push([...group]);
  }
  const focus=Array.from({length:count},()=>[] as string[]);
  for(const group of groups){
    const chapter=focus.reduce((a,b)=>a.length<=b.length?a:b);
    chapter.push(...group);
  }
  return {focus,examples,names:roster.slice(0,people).map(person=>person.text)};
}
