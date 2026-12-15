import { coverTemplate } from './cover-template.ts';
import {assignStoryLevel} from './catalog-metadata.ts';
import { bookWithCast,formatRules } from './reading-format.ts';
import { lengthBudget,storyDifficulty } from './story-difficulty.ts';
import {planScenario,usesHandwriting,validDocumentSections} from './scenarios.ts';
import { messages } from './reading-types.ts';
import { catalogWordReviews,planWordReviews,wordReviewCards } from './word-review.ts';
import { randomUUID } from 'node:crypto';
import { catalog } from './catalog.ts';
import { storyLevels } from './story-levels.ts';
import { type ReadingStore,type Story,type Token } from './store.ts';
import { chapterFocus,paragraphCounts,type StoryPlan } from './story-plan.ts';
import { generateText } from './provider.ts';
import { generateQuestions } from './quiz-generation.ts';
import { isTranslation } from './paragraph-translation.ts';
import { numberSentences } from './cover-text.ts';
import {roster} from './catalog-chapters.ts';
import { practiceSenses,resolveStorySenses } from './story-senses.ts';

export type CandidateWriter = (prompt:string) => Promise<string>;
type Chapter = Story['chapters'][number];

export class CandidateError extends Error {
  chapter?:number;
  passage?:{paragraph:number;sentence:number};
  constructor(message:string, chapter?:number) {
    super(message);
    this.chapter = chapter;
  }
}

function lexicon(plan:StoryPlan) {
  const words = [...plan.background,...plan.newWords,...plan.reviewWords];
  if (plan.compound) words.push(plan.compound);
  const dictionary = new Map<string,NonNullable<ReturnType<typeof catalog.get>>['senses']>();
  for (const word of new Set(words)) {
    const entry = catalog.get('word',word);
    if (entry) dictionary.set(word,entry.senses.slice(0,8));
  }
  return dictionary;
}
type Lexicon = ReturnType<typeof lexicon>;

function promptFor(plan:StoryPlan,dictionary:Lexicon) {
  const policy=plan.characters;
  const targets=new Set([...plan.newWords,...plan.reviewWords,...(plan.compound?[plan.compound]:[])]);
  // One usable sense per background word keeps common polysemous words writable on the first pass.
  const hints=policy?[...dictionary].flatMap(([word,senses])=>{
    if(targets.has(word))return [];
    const preferred=catalog.studySense(word);
    const found=senses.findIndex(s=>s.id===preferred?.id);
    const index=found<0?0:found;
    return [word+':'+(index+1)+'='+senses[index].meaning.split(';')[0]];
  }):[];
  const glossary = [...dictionary].filter(([word])=>!policy||targets.has(word)).map(([word,senses]) =>
    word+' '+senses.map((s,i) => String(i+1)+'='+s.meaning).join(' | ')).join('\n');
  return [
    'Write simplified Mandarin for a learner. Titles are short and in English.',formatRules(plan),
    ...(plan.subject?['Selected subject: '+plan.subject.en+' ('+plan.subject.zh+'). Express it within the vocabulary budget; a beginner greeting may be just one sentence.']:[]),
    ...(plan.hskLimit && plan.format?.type!=='scenario'?['Use only Chinese characters through HSK '+plan.hskLimit+' everywhere, including speaker names. Choose names using characters in the approved glossary.']:[]),
    plan.storyLevel===undefined?'This learner has strong reading knowledge of '+(plan.strongCharacters??0)+' distinct Chinese characters.':
      'Write a shared catalog story at level '+plan.storyLevel.toFixed(1)+'. Match sentence complexity and grammar to that level.',
    'Include a teaser property: one or two short spoiler-free Chinese sentences, encoded as a flat array using the same word and punctuation tokens as the chapter.',
    'Return only a JSON object with title, teaser and chapters. Each chapter has title, paragraphs and translations. translations is an array of natural English strings, exactly one full translation per paragraph in matching order. Preserve dialogue, names and meaning without adding explanations. Each paragraph is an array of sentences. Each sentence is an ordered array of strings.',
    policy?'Use FORM:NUMBER when selecting a listed sense. Send punctuation as separate strings.':
      'Each word token must be exactly FORM:NUMBER, using the glossary number for its contextual meaning. Send punctuation as separate strings. Example sentence ["我:1","喝:1","茶:1","。"].',
    ...(policy?[
      'Segment at natural dictionary word boundaries. You may combine eligible characters into dictionary words or use them individually when the word and meaning are valid.',
      (policy.passed?'Familiar through HSK 2.0 level '+policy.passed+'.':'No completed HSK level.')+(policy.familiar?' Additional strong characters: '+policy.familiar+'.':''),
      'Additional familiar characters: '+[...policy.available].filter(c=>!policy.familiar.includes(c)&&(catalog.characterLevel(c)??Infinity)>policy.passed).join('')+'.',
      'Teaching characters: '+plan.newCharacters.join('')+'. Across the reading use at most '+plan.ceiling+' distinct characters outside the available set, including teaching characters outside that set. '+
        (plan.storyLevel!==undefined?'Use the selected teaching characters for introductions.':policy.passed<6?'Extra characters must be from HSK 2.0 level '+(policy.passed+1)+'.':'All six curriculum levels are available.')+' Keep teaser and speaker names within available or used chapter characters.',
      ...(policy.beginner?['Prefer the five starter characters. A first story can simply say 我是包包。']:[]),
      'For a word without listed sense numbers, provide its English dictionary meaning as FORM=meaning or give the bare form for an unambiguous word.',
      ...(bookWithCast(plan)?['The cast name 包包:1 is allowed separately.']:[]),
    ]:['Use only listed forms'+(bookWithCast(plan)?' and the cast name 包包:1':'')+'. Segment at natural word boundaries.']),
    ...(plan.chapterPlan?[
      'Chapter focus assignments in order: '+JSON.stringify(plan.chapterPlan.focus)+'. Each chapter must use every assigned character in chapter text. Only familiar, previously assigned or currently assigned characters are allowed. Compound examples: '+JSON.stringify(plan.chapterPlan.examples),
      plan.chapterPlan.names.length
        ?'Use only these exact personal-name tokens in chapters and teaser: '+plan.chapterPlan.names.map(name=>name+'@name').join(', ')+'.'+(plan.format?.type==='dialogue'?' Dialogue speaker names in order: '+JSON.stringify(plan.chapterPlan.names)+'.':'')
        :'No personal names are assigned. Use an eligible role or relationship word, or omit the name, including in signatures and the teaser.'
    ]:[]),
    ...(plan.catalogTargets?.length===0?['Write a reinforcement story using familiar characters only.']:plan.catalogTargets?['Practice the selected characters in the chapter text: '+plan.catalogTargets.join('、')+'. Reuse them naturally where the reading length allows.']:[]),
    'Write exactly '+plan.chapterCount+' chapter(s).',
    ...(plan.catalogTargets?[]:['Use each teaching word at least once: '+[...plan.newWords,...(plan.compound?[plan.compound]:[])].join('、')]),
    ...(plan.chapterCount>1&&!plan.catalogTargets?['Introduce and revisit focus words according to the chapter schedule. Build each scene around its assigned words. Avoid front-loading later targets.',
      ...chapterFocus(plan).map((words,i)=>'Chapter '+(i+1)+' focus (use each exact segmented word): '+words.join('、'))]:[]),
    'Reuse each review word in at least two distinct sentences: '+plan.reviewWords.join('、'),
    ...(hints.length?['Common word senses (other eligible words may also be used): '+hints.join(' | ')]:[]),
    policy?'Sense numbers for teaching and review words:':'Allowed glossary with per-word sense numbers:',glossary
  ].join('\n');
}

function title(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 180;
}
function tokenFor(raw:unknown,dictionary:Lexicon,sentence:number,chapter:number,plan:StoryPlan): Token {
  if(plan.chapterPlan && typeof raw==='string' && (raw.endsWith('@name') || raw.startsWith('NAME@'))){
    const text=raw.startsWith('NAME@')?raw.slice(5):raw.slice(0,-5);
    const person=roster.find(p=>p.text===text && plan.chapterPlan!.names.includes(text));
    if(person)return {text:person.text,pinyin:person.pinyin,personId:person.id,meaning:'Character in this story',cast:'person',sentence};
    const names=plan.chapterPlan.names;
    throw new CandidateError('Unassigned personal name '+text+'. '+(names.length
      ?'Use one of these exact tokens: '+names.map(name=>name+'@name').join(', ')+'.'
      :'Rewrite using an eligible role or relationship word, or omit the name.'),chapter);
  }
  if(plan.chapterPlan && raw && typeof raw==='object' && 'generalForm' in raw && typeof raw.generalForm==='string'){
    const text=raw.generalForm;
    const senses=practiceSenses(text,plan.characters!,true);
    if(senses?.length)return {text,entry:text,sentence,generalMeaning:true,
      meaning:(catalog.studySense(text)??senses[0]).meaning,pinyin:senses.every(s=>s.pinyin===senses[0].pinyin)?senses[0].pinyin:undefined};
  }
  if(raw==='包包:1')return {text:'包包',pinyin:'Bāobāo',meaning:'Our steamed-bun friend',cast:'baobao',sentence};
  if (typeof raw === 'string' && /^[，。！？、；：“”‘’（）…—《》,.!?:;]+$/u.test(raw)) return {text:raw,sentence};
  const match = typeof raw === 'string' ? /^([^:\s]+):([1-9]\d*)$/u.exec(raw) : null;
  if(plan.characters && typeof raw==='string'){
    if(match){
      const form=match[1];
      const sense=practiceSenses(form,plan.characters,Boolean(plan.chapterPlan))?.[Number(match[2])-1];
      if(sense)return {text:form,entry:form,sense:sense.id,pinyin:sense.pinyin,meaning:sense.meaning,sentence};
    }
    throw new CandidateError('Unlisted word or ineligible character in '+raw.slice(0,60),chapter);
  }
  const sense = match && dictionary.get(match[1])?.[Number(match[2])-1];
  if (!match || !sense) throw new CandidateError('Chapter '+(chapter+1)+' contains an unlisted form or sense: '+String(raw).slice(0,60),chapter);
  return {text:match[1],entry:match[1],sense:sense.id,pinyin:sense.pinyin,meaning:sense.meaning,sentence};
}
function list(input:unknown): input is unknown[] { return Array.isArray(input) && input.length>0; }
function chapterFrom(raw:any,index:number,dictionary:Lexicon,plan:StoryPlan): Chapter {
  const fail = () => new CandidateError('Chapter '+(index+1)+' needs a title and nonempty paragraphs of segmented sentences.',index);
  if (!raw || !title(raw.title) || !list(raw.paragraphs)) throw fail();
  let generalCount=0;
  const invalid=new Set<string>();
  const paragraphs: Token[][] = raw.paragraphs.map((para:unknown,paragraph:number) => {
    if (!list(para)) throw fail();
    return para.flatMap((sentence,i) => {
      if (!list(sentence)) throw fail();
      const tokens:Token[]=[];
      const issues=new Set<string>();
      for(const value of sentence){
        try{
          const token=tokenFor(value,dictionary,i,index,plan);
          if(token.generalMeaning && ++generalCount>1)throw new CandidateError('This chapter already uses its general meaning allowance. Rewrite the ambiguous word '+token.text+'.',index);
          tokens.push(token);
        }
        catch(error){
          if(!(error instanceof CandidateError))throw error;
          if(plan.characters){
            issues.add(error.message);
            continue;
          }
          invalid.add(String(value).slice(0,60));
        }
      }
      if(issues.size){
        const error=new CandidateError([...issues].join('\n'),index);
        error.passage={paragraph,sentence:i};
        throw error;
      }
      if (!invalid.size && !tokens.some(token => token.entry || (plan.chapterPlan && token.cast))){
        const error=fail();
        if(plan.characters)error.passage={paragraph,sentence:i};
        throw error;
      }
      return tokens;
    });
  });
  if(invalid.size)throw new CandidateError('Chapter '+(index+1)+' contains an unlisted form or sense: '+[...invalid].slice(0,15).join(', '),index);
  if(!Array.isArray(raw.translations) || raw.translations.length!==paragraphs.length || !raw.translations.every(isTranslation))
    throw new CandidateError('Provide one complete English translation per paragraph in the translations array, in matching order.',index);
  return {title:raw.title.trim(),paragraphs,translations:raw.translations.map((text:string)=>text.trim())};
}
function validSpeakerName(name:unknown){
  return typeof name==='string' && name.trim()===name && name.length>0 && name.length<=30;
}
function validate(candidate:any, plan:StoryPlan, dictionary:Lexicon) {
  if (!candidate || !title(candidate.title) || !Array.isArray(candidate.chapters) || candidate.chapters.length !== plan.chapterCount) {
    throw new CandidateError('Expected a title and exactly '+plan.chapterCount+' chapters.');
  }
  const chapters:Chapter[] = candidate.chapters.map((raw:unknown,i:number) => chapterFrom(raw,i,dictionary,plan));
  if(plan.storyLevel!==undefined && /\p{Script=Han}/u.test(candidate.title))throw new CandidateError('Use an English story title.');
  const [min,max]=paragraphCounts[plan.difficulty];
  const schedule=chapterFocus(plan);
  for(const [i,chapter] of chapters.entries()){
    const format=plan.format, raw=candidate.chapters[i];
    if((plan.storyLevel!==undefined && /\p{Script=Han}/u.test(chapter.title)) || (plan.hskLimit&&!catalog.usesCharactersThrough(chapter.title,plan.hskLimit)))throw new CandidateError('Use an English chapter title.',i);
    if(plan.chapterPlan){
      const required=plan.chapterPlan.focus[i];
      const allowed=new Set([...plan.characters!.available,...plan.chapterPlan.focus.slice(0,i+1).flat()]);
      const present=new Set(chapter.paragraphs.flat().flatMap(t=>[...(t.entry??'')]));
      const missing=required.filter(c=>!present.has(c));
      if(missing.length)throw new CandidateError('Missing assigned characters in chapter '+(i+1)+': '+missing.join('、')+'.',i);
      for(const [paragraph,tokens] of chapter.paragraphs.entries()){
        const token=tokens.find(t=>t.entry && [...t.entry].some(c=>!allowed.has(c)));
        if(token){
          const error=new CandidateError('Replace '+token.text+' with words from familiar or assigned characters.',i);
          error.passage={paragraph,sentence:token.sentence??0};
          throw error;
        }
      }
      if(!chapter.paragraphs.some(tokens=>tokens.some(t=>t.entry && t.sense!==undefined)))
        throw new CandidateError('Include a word with a contextual sense that a comprehension question can cite.',i);
      if(format?.type==='dialogue' && JSON.stringify(raw.names)!==JSON.stringify(plan.chapterPlan.names))
        throw new CandidateError('Use the assigned speaker names in order.',i);
    }
    if(format?.type==='dialogue'){
      const {names,speakers}=raw;
      const count=plan.characters?.beginner?format.people:messages[plan.difficulty];
      if(!Array.isArray(names)||names.length!==format.people||!names.every(validSpeakerName)||new Set(names).size!==names.length||
        (i>0 && JSON.stringify(names)!==JSON.stringify(chapters[0].names)))
        throw new CandidateError('Provide the planned distinct speaker names in the same order in every chapter.',i);
      if(!Array.isArray(speakers)||speakers.length!==count||speakers.length!==chapter.paragraphs.length||
        !speakers.every(n=>Number.isInteger(n)&&n>=0&&n<format.people)||new Set(speakers).size!==format.people)
        throw new CandidateError('Provide exactly '+count+' messages and one speaker index per message, including each participant.',i);
      if(!plan.chapterPlan&&plan.hskLimit&&names.some((name:string)=>!catalog.usesCharactersThrough(name,plan.hskLimit!)))
        throw new CandidateError('Use speaker names made from characters in the approved glossary.',i);
      chapter.names=names;chapter.speakers=speakers;
    }else if(format?.type==='scenario'){
      const scene=plan.scenarioOutline!.scenes[i];
      if(!validDocumentSections(scene.layout,raw.sections,chapter.paragraphs.length))
        throw new CandidateError('Supply one role per paragraph in reading order for the planned '+scene.layout+'. Recipes need ingredients then steps; letters need greeting, body and signature.',i);
      chapter.sections=raw.sections;
      chapter.situation=scene.situation;
      const writers=[...new Set(plan.scenarioOutline!.scenes.filter(usesHandwriting).map(s=>s.writer))];
      chapter.paper={...format.papers[i],layout:scene.layout,writer:scene.writer,purpose:scene.purpose,
        ...(usesHandwriting(scene)?{font:format.fonts[writers.indexOf(scene.writer)%format.fonts.length]}:{})};
    }else if(format?.stage==='Baby book'){
      const minimum=plan.characters?.beginner?1:4;
      if(chapter.paragraphs.length<minimum||chapter.paragraphs.length>8||chapter.paragraphs.some(p=>p.some(t=>t.sentence!==0)||p.filter(t=>t.entry||t.cast).length>12))
        throw new CandidateError('Supply '+minimum+' to 8 pages with one short sentence of at most 12 words per page.',i);
    }else if(chapter.paragraphs.length<min || chapter.paragraphs.length>max)
      throw new CandidateError('Each '+plan.difficulty+' chapter requires '+min+' to '+max+' paragraphs.',i);
    if(chapter.paragraphs.some(tokens=>tokens.filter(t=>t.entry||t.cast).length>60))
      throw new CandidateError('Shorten each paragraph to at most 60 words.',i);
    if(plan.chapterCount>1 && !plan.catalogTargets){
      const assigned=schedule[i];
      const present=new Set(chapter.paragraphs.flat().map(token=>token.entry));
      const missing=assigned.filter(word=>!present.has(word));
      if(missing.length)throw new CandidateError('Include the assigned focus words in chapter '+(i+1)+': '+missing.join('、'),i);
      chapter.focus=[...new Set([...assigned,...[...plan.newCharacters,...plan.reviewCharacters??[]].filter(c=>assigned.some(word=>word.includes(c)))])];
    }
  }
  const sentencesByWord = new Map<string,Set<string>>();
  let count = 0;
  chapters.forEach((chapter,c) => chapter.paragraphs.forEach((tokens,p) => tokens.forEach(token => {
    if (!token.entry) return;
    count++;
    if (!sentencesByWord.has(token.text)) sentencesByWord.set(token.text,new Set());
    sentencesByWord.get(token.text)!.add([c,p,token.sentence].join('/'));
  })));
  const words = [...sentencesByWord.keys()];
  for (const char of plan.catalogTargets?[]:plan.newCharacters) {
    if (!words.some(word => word.includes(char))) throw new CandidateError('Missing target character '+char,0);
  }
  for (const word of plan.catalogTargets?[]:[...plan.newWords,...(plan.compound?[plan.compound]:[])]) {
    if (!sentencesByWord.has(word)) throw new CandidateError('Missing teaching word '+word,0);
  }
  for (const word of plan.reviewWords) {
    if ((sentencesByWord.get(word)?.size ?? 0)<2) throw new CandidateError('Use '+word+' in two separate sentences.',0);
  }
  const backgroundCharacters = new Set((plan.characters?.available??plan.background.join(''))+(plan.format?.type==='scenario'?plan.format.subject.characters:''));
  const novel = new Set((plan.catalogTargets?[]:plan.newCharacters).filter(c=>!plan.characters||!backgroundCharacters.has(c)));
  for(const [i,chapter] of chapters.entries())for(const [p,paragraph] of chapter.paragraphs.entries())for(const token of paragraph){
    if(!token.entry)continue;
    for(const char of token.text)if(!backgroundCharacters.has(char))novel.add(char);
    if(novel.size>plan.ceiling){
      const error=new CandidateError('The story exceeds the new-character ceiling of '+plan.ceiling+' at '+token.text+'. Use available characters.',i);
      if(plan.characters)error.passage={paragraph:p,sentence:token.sentence??0};
      throw error;
    }
  }
  const prose=!plan.format || (plan.format.type==='book' && plan.format.stage!=='Baby book');
  if(plan.characters)for(const [index,chapter] of chapters.entries()){
    if(!plan.chapterPlan && chapter.names?.some(name=>[...name].some(c=>/\p{Script=Han}/u.test(c)&&!backgroundCharacters.has(c)&&!novel.has(c))))
      throw new CandidateError('Choose speaker names from the available characters or the characters in the reading.',index);
  }
  if (prose && (count < Math.floor(plan.targetWords*0.6) || count > Math.ceil(plan.targetWords*1.5))) {
    const sizes=chapters.map(chapter=>chapter.paragraphs.flat().filter(token=>token.entry).length);
    const size=count<plan.targetWords ? Math.min(...sizes) : Math.max(...sizes);
    const revisedSize=Math.max(1,size+plan.targetWords-count);
    throw new CandidateError('The story contains '+count+' words; aim for approximately '+revisedSize+' words in the revised chapter.',sizes.indexOf(size));
  }
  const scene=chapters.flatMap(c=>c.paragraphs).find(tokens=>tokens.some(t=>t.cast==='baobao'));
  if(scene&&!bookWithCast(plan))throw new CandidateError('Use ordinary vocabulary in this reading, without the cast name.',chapters.findIndex(c=>c.paragraphs.includes(scene)));
  if(!scene&&bookWithCast(plan)&&(!plan.format||(plan.format.type==='book'&&plan.format.stage==='Children’s book')))throw new CandidateError('Name 包包:1 as the protagonist in the chapter text.',0);
  let teaser:string;
  let tokens:Token[];
  try{
    if(!Array.isArray(candidate.teaser)||candidate.teaser.length>90)throw Error();
    tokens=numberSentences(candidate.teaser.map((t:unknown)=>tokenFor(t,dictionary,0,0,plan)));
    if(tokens.some(t=>t.generalMeaning))throw Error();
    if(plan.characters&&tokens.some(t=>t.entry&&[...t.text].some(c=>!backgroundCharacters.has(c)&&!novel.has(c))))throw Error();
    if(!bookWithCast(plan)&&tokens.some(t=>t.cast==='baobao'))throw Error();
    teaser=tokens.map(t=>t.text).join('');
    if(!/^(?:[^。！？]+[。！？]){1,2}$/u.test(teaser))throw Error();
  }catch{throw new CandidateError('Supply a teaser of one or two complete sentences using approved FORM:NUMBER tokens and punctuation.');}
  const titleText=candidate.title.trim() as string;
  const artwork=coverTemplate({format:plan.format,title:titleText,chapters});
  const discoveries=plan.characters?[...novel].filter(c=>!plan.newCharacters.includes(c)):[];
  for(const chapter of chapters)if(chapter.focus)chapter.focus.push(...discoveries.filter(c=>chapter.paragraphs.some(p=>p.some(t=>t.entry?.includes(c)))));
  return {title:titleText,chapters,cover:{teaser,tokens,...artwork},discoveries};
}

function verifiedPlan(plan:StoryPlan, chapters:Chapter[]):StoryPlan {
  if(plan.storyLevel!==undefined){
    const focus=new Set<string>();
    for(const chapter of chapters){
      const present=new Set(chapter.paragraphs.flat().flatMap(token=>[...(token.entry??'')]));
      chapter.focus=[...present].filter(char=>plan.catalogTargets!.includes(char)||!plan.characters!.available.includes(char));
      for(const char of chapter.focus)focus.add(char);
    }
    if(plan.catalogTargets!.length && !focus.size)throw new CandidateError('Use at least one selected focus character in the chapter text.',0);
    return {...plan,newCharacters:[...focus],newWords:[],reviewWords:[],reviewCharacters:[],compound:undefined};
  }
  const evidence=new Map<string,{sentences:Set<string>,words:Set<string>}>();
  chapters.forEach((chapter,c)=>chapter.paragraphs.forEach((paragraph,p)=>{
    for(const token of paragraph){
      if(!token.entry)continue;
      for(const char of new Set(token.entry)){
        const level=catalog.characterLevel(char);
        if(!level || level>plan.hskLimit!)continue;
        const item=evidence.get(char)??{sentences:new Set<string>(),words:new Set<string>()};
        item.sentences.add([c,p,token.sentence].join('/'));
        item.words.add(token.entry);
        evidence.set(char,item);
      }
    }
  }));
  const eligible=[...evidence].filter(([char,item])=>item.sentences.size>=2 && (item.words.has(char)||item.words.size>=2));
  eligible.sort(([a,x],[b,y])=>Number(plan.catalogTargets!.includes(b))-Number(plan.catalogTargets!.includes(a))
    || Number(catalog.characterLevel(b)===plan.hskLimit)-Number(catalog.characterLevel(a)===plan.hskLimit)
    || y.sentences.size-x.sentences.size || a.localeCompare(b));
  const focus=eligible.slice(0,lengthBudget(storyDifficulty[plan.difficulty].focusCards,plan.chapterCount)).map(([char])=>char);
  if(!focus.length)throw new CandidateError('Practice a target character across two sentences, alone or in different words.',0);
  for(const chapter of chapters){
    const text=chapter.paragraphs.flat().map(token=>token.entry??'').join('');
    chapter.focus=focus.filter(char=>text.includes(char));
  }
  return {...plan,newCharacters:focus,newWords:[],reviewWords:[],reviewCharacters:[],compound:undefined};
}

function previewFor(plan:StoryPlan,chapters:Chapter[]) {
  const words = chapters.flatMap(chapter => chapter.paragraphs.flat()).filter(token => token.entry);
  function wordPreview(text:string) {
    const occurrence = words.find(word=>word.text===text)!;
    return {text,pinyin:occurrence.pinyin,meaning:occurrence.meaning};
  }
  const characters = plan.newCharacters.map(text=>{
    const example = plan.newWords.find(word=>word.includes(text)) ?? words.find(word=>word.text.includes(text))!.text;
    const occurrence = words.find(word=>word.text===example&&!word.generalMeaning)??words.find(word=>word.text===example)!;
    if(occurrence.generalMeaning){
      const preference=catalog.studySense(text)??catalog.get('character',text)?.senses[0];
      const readings=catalog.get('character',text)?.senses;
      return {text,example,meaning:preference?.meaning,pinyin:readings?.every(s=>s.pinyin===preference?.pinyin)?preference?.pinyin:undefined,generalMeaning:true};
    }
    const char = catalog.get('character',text);
    const word = catalog.get('word',example,String(occurrence.sense));
    const reading = word?.components.find(part=>part.text===text)?.pinyin;
    const sense = char?.senses.find(sense=>sense.pinyin===reading) ?? char?.senses[0];
    return {text,example,pinyin:reading ?? sense?.pinyin,meaning:text===example ? occurrence.meaning : sense?.meaning};
  });
  return {characters,reviewCharacters:plan.reviewCharacters,words:plan.newWords.map(wordPreview),compound:plan.compound?wordPreview(plan.compound):undefined,review:plan.reviewWords.map(wordPreview)};
}
export type GenerationStage = 'planning'|'writing'|'checking'|'revising'|'questions'|'word practice'|'saving';
export async function generateStory(store:ReadingStore,plan:StoryPlan,write:CandidateWriter=generateText,
  report:(stage:GenerationStage,detail?:string)=>void=()=>{}) {
  const story=await generateReading(plan,write,await planWordReviews(store,plan),report);
  report('saving');
  await store.saveStory(story);
  return story;
}

// Exam readings use the same writer and validation without creating a Library story.
export interface DraftCheckpoint {
  textOnly?:boolean;
  candidate?:any;
  partial?:(story:Story)=>void;
  savePlan?:(plan:StoryPlan)=>Promise<void>;
  chapterQuestions?:(index:number,chapter:Chapter,generate:()=>Promise<NonNullable<Chapter['questions']>>)=>Promise<NonNullable<Chapter['questions']>>;
  save:(candidate:any,fallbacks:{form:string;location:string}[])=>Promise<void>;
}
function fallbackLocations(candidate:any){
  const found:{form:string;location:string}[]=[];
  if(Array.isArray(candidate?.chapters))candidate.chapters.forEach((chapter:any,c:number)=>{
    if(Array.isArray(chapter?.paragraphs))chapter.paragraphs.forEach((paragraph:any,p:number)=>{
      if(Array.isArray(paragraph))paragraph.forEach((sentence:any,s:number)=>{
        if(Array.isArray(sentence))sentence.forEach((token:any,t:number)=>{
          if(typeof token?.generalForm==='string')found.push({form:token.generalForm,location:`c${c+1}-p${p+1}-s${s+1}-t${t+1}`});
        });
      });
    });
  });
  return found;
}
export async function generateReading(plan:StoryPlan,write:CandidateWriter,plannedRounds?:Awaited<ReturnType<typeof planWordReviews>>,
  report:(stage:GenerationStage,detail?:string)=>void=()=>{},examTargets?:string[],checkpoint?:DraftCheckpoint){
  if(plan.format?.type==='scenario' && (plan.storyLevel===undefined || plan.storyLevel<Math.max(2.5,plan.format.subject.level)))
    throw new CandidateError('This Scenario subject is unavailable at the requested story level.');
  if(plan.format?.type==='scenario' && plan.chapterPlan?.names.length===0){
    plan={...plan,chapterPlan:{...plan.chapterPlan,names:roster.map(person=>person.text)}};
    await checkpoint?.savePlan?.(plan);
  }
  if(plan.format?.type==='scenario' && !plan.scenarioOutline){
    report('planning','Planning the practical goal and documents');
    plan={...plan,scenarioOutline:await planScenario(plan.format,write,plan.chapterPlan?.names)};
    if(checkpoint?.savePlan)await checkpoint.savePlan(plan);
  }
  if(plan.characters){
    const available=[...new Set(plan.characters.available+plan.reviewWords.join('')+(plan.format?.type==='scenario'?plan.format.subject.characters:''))].join('');
    plan={...plan,characters:{...plan.characters,available}};
  }
  const dictionary = lexicon(plan);
  const instructions=[promptFor(plan,dictionary),...(plan.editorialPlan?[plan.editorialPlan]:[]),...(plannedRounds??[]).map(({chapter,words})=>
    'Use each of these word-review targets as a segmented word by the end of chapter '+(chapter+1)+': '+words.join(', ')+'.')].join('\n');
  let prompt = instructions;
  let candidate=checkpoint?.candidate;
  let resume=Boolean(candidate);
  let chapter: number | undefined;
  let passage:CandidateError['passage'];
  let teaserOnly=false;
  const repairs=new Map<number|string,number>();
  report('writing');
  for (;;) {
    const raw = resume?undefined:await write(prompt);
    resume=false;
    report('checking');
    try {
      if(raw!==undefined){
        let revision;
        try { revision = JSON.parse(raw,plan.chapterPlan?(_key,value)=>value && typeof value==='object' && typeof value.generalForm==='string'?value.generalForm:value:undefined); }
        catch {
          const error=new CandidateError('The response contained invalid JSON.',chapter);
          error.passage=passage;
          throw error;
        }
        if(passage && chapter!==undefined){
          if(!list(revision?.sentence)||!isTranslation(revision?.translation)){
            const error=new CandidateError('Return a sentence token array and a complete English paragraph translation.',chapter);
            error.passage=passage;
            throw error;
          }
          const section=candidate.chapters[chapter];
          section.paragraphs[passage.paragraph][passage.sentence]=revision.sentence;
          if(!Array.isArray(section.translations))section.translations=[];
          section.translations[passage.paragraph]=revision.translation;
        }else if(teaserOnly)candidate.teaser=revision?.teaser;
        else if (chapter === undefined) candidate = revision;
        else candidate.chapters[chapter] = revision;
        if(checkpoint)await checkpoint.save(candidate,fallbackLocations(candidate));
      }
      if(plan.characters)await resolveStorySenses(candidate,plan.characters,write,Boolean(plan.chapterPlan));
      if(checkpoint)await checkpoint.save(candidate,fallbackLocations(candidate));
      const {discoveries,...accepted} = validate(candidate,plan,dictionary);
      const finalPlan=plan.catalogTargets?verifiedPlan(plan,accepted.chapters):{...plan,newCharacters:[...plan.newCharacters,...discoveries]};
      for(const {chapter,words} of plannedRounds??[]){
        const seen=new Set(accepted.chapters.slice(0,chapter+1).flatMap(c=>c.paragraphs.flat()).map(t=>t.entry));
        const missing=words.filter(word=>!seen.has(word));
        if(missing.length)throw new CandidateError('Include these word-review targets in the chapter: '+missing.join(', '),chapter);
      }
      const tokens=accepted.chapters.flatMap(c=>c.paragraphs.flat());
      const rounds=checkpoint?.textOnly?[]:plannedRounds??(plan.catalogTargets?catalogWordReviews(finalPlan,accepted.chapters):[]);
      const wordReview=[...new Set(rounds.flatMap(r=>r.words))].map(text=>{
        const {pinyin,meaning}=tokens.find(t=>t.entry===text&&!t.generalMeaning)!;
        return {text,pinyin,meaning};
      });
      const targetBand=plan.storyLevel===undefined?plan.hskLimit:storyLevels[plan.storyLevel*10].hskLabel;
      const story={id:randomUUID(),...(plan.catalogTargets || plan.format?.type==='scenario'?{targetBand,storyLevel:plan.storyLevel}:{}),difficulty:plan.difficulty,format:plan.format,...(plan.scenarioOutline?{scenarioOutline:plan.scenarioOutline}:{}),...accepted,
        preview:{...previewFor(finalPlan,accepted.chapters),wordReview}};
      assignStoryLevel(story);
      checkpoint?.partial?.(story);
      if(checkpoint?.textOnly)return story;
      const questionPlan={...finalPlan,storyLevel:story.storyLevel};
      for(const [index,section] of story.chapters.entries()){
        report('questions','Chapter '+(index+1)+' of '+story.chapters.length);
        const questionBackground=plan.storyLevel===undefined?[...dictionary.keys()]:plan.background;
        const allowedWords=new Set([...questionBackground,...section.paragraphs.flat().flatMap(t=>t.entry?[t.entry]:[]),
          ...section.paragraphs.flat().filter(t=>t.cast).map(t=>t.text),...section.names??[]]);
        const generate=()=>generateQuestions(section,questionPlan,[...allowedWords],write,examTargets);
        try{
          section.questions=checkpoint?.chapterQuestions?await checkpoint.chapterQuestions(index,section,generate):await generate();
        }catch(error){
          if(!checkpoint?.partial)throw error;
          section.questions=[];
        }
      }
      if(!checkpoint?.partial && plan.scenarioOutline && story.chapters.every(c=>c.questions?.length)){
        const chapters=story.chapters.map(chapter=>({situation:chapter.situation,
          document:chapter.paragraphs.map(tokens=>tokens.map(t=>t.text).join('')),
          questions:chapter.questions!.map(q=>({question:q.prompt,answer:q.choices[q.correct],choices:q.choices,
            citedSentence:chapter.paragraphs[q.paragraph].filter(t=>t.sentence===chapter.paragraphs[q.paragraph][q.token].sentence).map(t=>t.text).join('')}))}));
        report('checking','Checking decisions and evidence across documents');
        const result=await write('Verify this Scenario against its planned errand. Check cross-chapter times, quantities, names and locations, '+
          'standalone answerability from each situation and its document, and that each question needs the Chinese text. '+
          'Check the cited evidence and that exactly one answer is supported. Return JSON {"valid":true} or '+
          '{"valid":false,"chapter":0,"problem":"specific fix for this chapter"}, with zero-based chapter. '+
          JSON.stringify({plan:plan.scenarioOutline,chapters}));
        let review;
        try{review=JSON.parse(result);}catch{throw Error('Scenario verification returned invalid JSON.');}
        if(review?.valid!==true){
          if(!Number.isInteger(review?.chapter)||!chapters[review.chapter]||typeof review.problem!=='string')throw Error('Invalid Scenario verification result.');
          throw new CandidateError(review.problem,review.chapter);
        }
      }
      rounds.forEach(({chapter,words},i)=>{
        report('word practice','Chapter '+(chapter+1)+' of '+story.chapters.length);
        story.chapters[chapter].questions!.push(...wordReviewCards(story.chapters,chapter,words,i+1));
      });
      return story;
    } catch (error) {
      if (!(error instanceof CandidateError)) throw error;
      chapter = error.chapter;
      passage=error.passage;
      teaserOnly=Boolean(plan.characters && chapter===undefined && (error.message.startsWith('Supply a teaser')||teaserOnly));
      let scopeKey=passage?chapter+'/'+passage.paragraph+'/'+passage.sentence:teaserOnly?'teaser':chapter??'story';
      let used=repairs.get(scopeKey)??0;
      const limit=3;
      const subject=chapter===undefined?'story draft':'chapter '+(chapter+1);
      if(plan.chapterPlan && passage && used>=limit && chapter!==undefined){
        passage=undefined;
        scopeKey=chapter;
        used=repairs.get(chapter)??0;
      }
      if(used>=limit)throw new CandidateError(error.message+' Reached the limit of '+limit+' automatic retries for '+subject+'. Try again.');
      repairs.set(scopeKey,used+1);
      report('revising','Correcting '+subject+' · attempt '+(used+1)+' of '+limit);
      const feedback = 'Validation feedback: '+error.message;
      if(passage && chapter!==undefined){
        prompt=[instructions,feedback,'Replace only sentence '+(passage.sentence+1)+' in paragraph '+(passage.paragraph+1)+' of chapter '+(chapter+1)+'. Return only {"sentence":[...],"translation":"complete English translation of the revised paragraph"}.',
          'Current chapter:',JSON.stringify(candidate.chapters[chapter])].join('\n');
      }else if(teaserOnly){
        prompt=[instructions,feedback,'Return only {"teaser":[...]} based on this accepted chapter text.',JSON.stringify(candidate.chapters)].join('\n');
      }else if (chapter === undefined) {
        prompt = [instructions,feedback,'Supply a corrected complete story.'].join('\n');
      } else {
        const scope = 'Revise only chapter '+(chapter+1)+'. Return only its JSON object with title, paragraphs and matching English translations and all format-specific chapter fields. Keep valid sentences. Check EVERY token against the glossary. Rewrite any sentence containing an unlisted form using approved vocabulary, and use only a listed sense number. All other chapters will remain as written.';
        prompt = [instructions,feedback,scope,'Current draft:',JSON.stringify(candidate)].join('\n');
      }
    }
  }
}
