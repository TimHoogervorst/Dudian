import {catalog,type ItemKind} from './catalog.ts';
import {sublevels} from './story-levels.ts';
import {questionLanguages} from './question-language.ts';
import {importScores} from './import-scores.ts';
import {planKnowledgeImport} from './knowledge-import.ts';
import {fitScores,quickComplete,quickEstimate,quickRound,recognized,type Round,type Score} from './quick-placement.ts';
import {progressForScores,statusScores} from './strength.ts';
import {placementWordCheck} from './practice-exercises.ts';
import {dictionaryTokens} from './cover-text.ts';
import {sentenceText} from './word-actions.ts';
import {HttpError,type Story} from './store.ts';
import type {LearnerDatabase} from './postgres/learner-database.ts';

type Entry={text:string;kind:ItemKind;score:number};
const familiarAt=(text:string)=>Math.max(...Array.from(text,char=>sublevels.get(char)??Infinity));

export function placementScores(step:number){
  if(!Number.isInteger(step)||step<0||step>60)throw new HttpError(400,'Choose a level from 0 to 6 in tenths.');
  const scores:Entry[]=[];
  for(let level=1;level<=Math.ceil(step/10);level++){
    const entries=(['character','word'] as const).flatMap(kind=>
      [...new Set(catalog.libraryItems(kind,level).map(item=>item.text))].map(text=>({text,kind,order:familiarAt(text)})));
    entries.sort((a,b)=>a.order-b.order || a.text.length-b.text.length || a.text.localeCompare(b.text,'zh-Hans'));
    // Work in tenths of a point so the partial entry receives the exact remainder.
    let remaining=Math.min(10,step-(level-1)*10)*entries.length*statusScores.green;
    for(const {text,kind} of entries){
      if(!remaining)break;
      const points=Math.min(statusScores.green*10,remaining);
      scores.push({text,kind,score:points/10});
      remaining-=points;
    }
  }
  return scores;
}

type Evidence={key:string;level:number;grade:'comfortable'|'mixed'|'hard';review?:ReturnType<typeof passageView>};
type Check={prompt:string;options:string[];correct:number;word:string;languages?:ReturnType<typeof questionLanguages>;readings?:ReadingToken[][];evidence?:string};
type ReadingToken={text:string;pinyin?:string};
type WordReview={checks:Check[];answers:number[]};
type Passage={situation?:string;paper?:Story['chapters'][number]['paper'];key:string;level:number;title:string;lines?:string[];paragraphs?:ReadingToken[][];names?:string[];speakers?:number[];sections?:string[];questions:Check[];answers:number[];wordReview?:WordReview};
type Phase='welcome'|'choose-level'|'quick'|'import'|'experience'|'reading'|'questions'|'word'|'result'|'done';
type State={phase:Phase;revision:number;history:Evidence[];passage?:Passage;word?:Check;opening?:number;
  rounds?:Round[];imported?:{scores:Score[];minimum:number;level:number}};

function estimate(history:Evidence[],opening:number){
  const comfortable=history.filter(h=>h.grade==='comfortable').map(h=>h.level);
  const hard=history.filter(h=>h.grade==='hard').map(h=>h.level);
  const mixed=history.filter(h=>h.grade==='mixed').map(h=>h.level);
  const lower=Math.max(0,...comfortable),upper=Math.min(6,...hard);
  const bottom=hard.filter(n=>n===0.5).length>=2&&!comfortable.length&&!mixed.length;
  const top=comfortable.filter(n=>n===6).length>=2&&!hard.length&&!mixed.length;
  const bracket=comfortable.length>0&&hard.length>0&&upper>lower&&upper-lower<=0.5;
  const confident=bottom||top||(bracket&&mixed.every(n=>n>=lower&&n<=upper));
  const last=history.at(-1);
  let low=comfortable.length?lower:0,high=hard.length?upper:6;
  if(comfortable.length&&hard.length&&low>=high){
    [low,high]=[Math.max(0,upper-0.5),Math.min(6,lower+0.5)];
  }
  if(bottom)return {low:0,high:0.5,level:0,confident};
  if(top)return {low:5.5,high:6,level:6,confident};
  const guess=mixed.at(-1)??(comfortable.length&&hard.length?(low+high)/2:
    last?last.level+(last.grade==='comfortable'?0.3:-0.3):opening);
  return {low,high,level:Math.round(Math.max(low,Math.min(high,guess))*10)/10,confident};
}

async function nextChapter(db:LearnerDatabase,state:State,target:number){
  const row=await db.prepare(`SELECT s.id||':'||c.n AS key,(content->>'storyLevel')::float8 AS level,c.chapter
    FROM stories s CROSS JOIN LATERAL jsonb_array_elements(content->'chapters') WITH ORDINALITY c(chapter,n)
    WHERE NOT s.archived AND (content->>'storyLevel')::numeric BETWEEN 0.5 AND 6
      AND NOT ((s.id||':'||c.n)=ANY($2::text[]))
      AND jsonb_array_length(c.chapter->'paragraphs')>0
      AND EXISTS (SELECT FROM jsonb_array_elements(c.chapter->'questions') q WHERE q->>'reviewRound' IS NULL)
    ORDER BY abs((content->>'storyLevel')::numeric-$1::numeric),c.n,
      length(c.chapter->>'paragraphs'),s.id LIMIT 1`).get(target,state.history.map(h=>h.key));
  if(!row){state.phase='result';return;}
  const chapter=JSON.parse(row.chapter) as Story['chapters'][number];
  const questions=chapter.questions!.filter(q=>!q.reviewRound).slice(0,3).map(q=>{
    const languages=questionLanguages(row.level,q);
    return {languages,prompt:q.prompt[languages.prompt],options:q.choices.map(c=>c[languages.choices]),correct:q.correct,word:q.word,
      evidence:chapter.paragraphs[q.paragraph]?.[q.token]?sentenceText(chapter.paragraphs[q.paragraph],q.token):undefined,
      readings:row.level<=2?[q.prompt,...q.choices].map((part,i)=>(i?languages.choices:languages.prompt)==='en'?[]:
        dictionaryTokens({chapters:[chapter]},part.zh,part.words).map(({text,pinyin})=>({text,pinyin}))):undefined};
  });
  state.passage={key:row.key,level:row.level,title:chapter.title,questions,answers:[],
    paragraphs:chapter.paragraphs.map(tokens=>tokens.map(({text,pinyin})=>({text,pinyin}))),
    situation:chapter.situation,paper:chapter.paper,names:chapter.names,speakers:chapter.speakers,sections:chapter.sections};
  state.phase='reading';
}

async function finishChapter(db:LearnerDatabase,state:State,grade:Evidence['grade']){
  const {key,level}=state.passage!;
  const review=passageView(state.passage!);
  state.history.push({key,level,grade,review});
  delete state.passage;
  delete state.word;
  const result=estimate(state.history,state.opening!);
  if(state.history.length>=4||result.confident){state.phase='result';return;}
  let next=level;
  if(grade==='comfortable')next=Math.min(6,level+1);
  if(grade==='hard')next=Math.max(0.5,level-1);
  if(grade!=='mixed'&&state.history.some(h=>h.grade==='comfortable')&&state.history.some(h=>h.grade==='hard'))
    next=(result.low+result.high)/2;
  await nextChapter(db,state,next);
}

function answerView(q:Check,choice:number){
  return {prompt:q.prompt,answer:q.options[choice],options:q.options,correct:q.correct,choice,...(q.languages&&{languages:q.languages}),
    ...(q.readings&&{readings:q.readings}),...(q.evidence&&{evidence:q.evidence})};
}

function passageView(passage:Passage){
  const {title,level,names,speakers,sections}=passage;
  const paragraphs=passage.paragraphs??passage.lines!.map(line=>dictionaryTokens({chapters:[]},line));
  return {title,level,names,speakers,sections,situation:passage.situation,paper:passage.paper,answersRecorded:true,
    paragraphs:paragraphs.map(tokens=>tokens.flatMap(({text,pinyin}):ReadingToken[]=>{
      if(level>2)return [{text}];
      if(pinyin||!/\p{Script=Han}/u.test(text))return [{text,pinyin}];
      return dictionaryTokens({chapters:[]},text).map(({text,pinyin})=>({text,pinyin}));
    })),
    answers:passage.answers.map((choice,i)=>answerView(passage.questions[i],choice)),
    wordReview:passage.wordReview&&{total:passage.wordReview.checks.length,
      answers:passage.wordReview.answers.map((choice,i)=>answerView(passage.wordReview!.checks[i],choice))}};
}

function recommendation(state:State){
  if(state.imported){
    const {minimum,level}=state.imported;
    return {minimum,level};
  }
  return state.rounds?quickEstimate(state.rounds):estimate(state.history,state.opening!);
}

function view(state:State){
  const {phase,revision,passage}=state;
  const words=passage?.wordReview;
  const check=phase==='word'?words?.checks[words.answers.length]:phase==='questions'?passage?.questions[passage.answers.length]:undefined;
  return {phase,revision,quick:!!state.rounds,imported:!!state.imported,
    grid:phase==='quick'?state.rounds!.at(-1)!.cards.map(({text,selected})=>({text,selected})):undefined,
    round:state.rounds?.length,chapter:(state.history?.length??0)+1,
    title:passage?.title,passage:passage&&passageView(passage),
    chapters:phase==='done'?[]:(state.history??[]).map(h=>h.review??null),
    totalQuestions:passage?.questions.length,
    check:check&&{prompt:check.prompt,options:check.options,...('languages' in check&&{languages:check.languages}),
      readings:phase==='questions'&&passage!.level<=2?check.readings??[check.prompt,...check.options].map(line=>
        dictionaryTokens({chapters:[{title:passage!.title,paragraphs:passage!.paragraphs??[]}]},line)
          .map(({text,pinyin})=>({text,pinyin}))):undefined},
    result:phase==='result'?recommendation(state):undefined};
}
async function load(db:LearnerDatabase):Promise<State>{
  const row=await db.prepare('SELECT placement FROM reader_preferences WHERE id=1').get();
  const state:State=JSON.parse(row!.placement);
  if(state.phase==='done')return state;
  if(state.phase==='choose-level')state.phase='welcome';
  if(state.word&&state.passage){
    state.passage.wordReview={checks:[state.word],answers:[]};
    delete state.word;
  }
  for(const entry of state.history.filter(h=>!h.review)){
    // Older placements saved a catalog key and grade only. Recover the reading
    // when it is still available, without inferring which answers were chosen.
    const split=entry.key.lastIndexOf(':');
    const saved=await db.prepare("SELECT content->'chapters'->$2::integer AS chapter FROM stories WHERE id=$1")
      .get(entry.key.slice(0,split),Number(entry.key.slice(split+1))-1);
    if(!saved?.chapter)continue;
    const chapter=JSON.parse(saved.chapter) as Story['chapters'][number];
    entry.review=passageView({...chapter,key:entry.key,level:entry.level,questions:[],answers:[]});
    entry.review.answersRecorded=false;
  }
  return state;
}
export async function placementView(db:LearnerDatabase){return view(await load(db));}

async function confirm(db:LearnerDatabase,state:State,step:number,choice?:string){
  let scores:Score[];
  let target=step/10;
  if(state.phase==='result'&&(state.rounds||state.imported)){
    const result=state.imported??quickEstimate(state.rounds!);
    if(choice==='recommended')target=result.level;
    else if(choice==='minimum')target=result.minimum;
    else if(!Number.isInteger(step)||step>60||target<result.minimum-1e-10)
      throw new HttpError(400,'Choose a level within the available range.');
    const evidence=state.imported?.scores??recognized(state.rounds!);
    const missed=new Set(state.rounds?.flatMap(r=>r.cards.filter(c=>!c.selected).map(c=>c.text)));
    scores=state.imported&&target===state.imported.level?evidence:fitScores(target,evidence,placementScores(60),missed);
    if(Math.abs(progressForScores(scores)-target)>1e-8)
      throw new HttpError(409,'Unable to match this level to your scores. Choose a different starting level.');
  }else scores=placementScores(step);
  if(scores.length)await db.prepare(`INSERT INTO reading_strength(kind,text,score,estimated)
    SELECT kind,text,score,coalesce(estimated,false) FROM jsonb_to_recordset($1::jsonb)
      AS entries(kind text,text text,score numeric,estimated boolean)`).run(JSON.stringify(scores));
  await db.prepare('UPDATE reader_preferences SET placement_milestone=$1 WHERE id=1').run(Math.floor(target+1e-10));
  await db.prepare(`UPDATE reader_preferences SET tutorial=$1
    WHERE id=1 AND tutorial->>'status'='eligible'`).run(target<0.5?JSON.stringify({status:'welcome'}):null);
  state.phase='done';
  delete state.imported;
  delete state.rounds;
}

function makeWordReview(passage:Passage):WordReview{
  const level=Math.ceil(passage.level);
  const missed=passage.questions.filter((q,i)=>q.correct!==passage.answers[i]).map(q=>q.word);
  const pool=catalog.libraryItems('word',level).map(item=>item.text);
  const offset=Math.floor(Math.random()*pool.length);
  const characters=catalog.libraryItems('character',level);
  const character=characters[Math.floor(Math.random()*characters.length)].text;
  const targets=new Set([...missed.slice(0,1),character,...pool.slice(offset),...pool.slice(0,offset)]);
  const checks:Check[]=[];
  for(const text of targets){
    const exercise=placementWordCheck(text,level);
    if(!exercise||exercise.options.length<2)continue;
    const target=exercise.targets[0];
    checks.push({prompt:text,options:exercise.options,correct:exercise.options.indexOf(target.meaning),word:text});
    if(checks.length===3)break;
  }
  return {checks,answers:[]};
}

function accuracy(checks:Check[],answers:number[]){
  return checks.filter((q,i)=>q.correct===answers[i]).length/checks.length;
}

function submitAnswer(state:State,choice:number){
  const p=state.passage!;
  const words=state.phase==='word'?p.wordReview:undefined;
  const answers=words?.answers??p.answers;
  const check=(words?.checks??p.questions)[answers.length];
  if(!check||!Number.isInteger(choice)||choice<0||choice>=check.options.length)throw new HttpError(400,'Choose an available answer.');
  answers.push(choice);
  if(state.phase==='questions'&&answers.length===p.questions.length){
    const reading=accuracy(p.questions,answers);
    if(!state.history.some(h=>h.review?.wordReview)||(reading>0&&reading<1)){
      const review=makeWordReview(p);
      if(review.checks.length)p.wordReview=review;
    }
  }
}

async function continueSection(db:LearnerDatabase,state:State){
  const p=state.passage!,words=p.wordReview;
  if(p.answers.length!==p.questions.length)throw new HttpError(409,'Finish the chapter questions first.');
  if(state.phase==='questions'&&words){state.phase='word';return;}
  if(words&&words.answers.length!==words.checks.length)throw new HttpError(409,'Finish the word review first.');
  const reading=accuracy(p.questions,p.answers);
  const score=words?(reading+accuracy(words.checks,words.answers))/2:reading;
  await finishChapter(db,state,score>=0.8?'comfortable':score<=0.35?'hard':'mixed');
}

export function advancePlacement(db:LearnerDatabase,input:{revision:number;action:string;value?:number;choice?:string;entries?:unknown}){
  return db.transaction(async()=>{
    const state=await load(db);
    if(!input||!Number.isInteger(input.revision))throw new HttpError(400,'Missing placement step.');
    if(state.phase==='done'||state.revision!==input.revision)return view(state);
    const {action,value=NaN}=input;
    if(action==='back'){
      const fresh:State={phase:'welcome',revision:state.revision+1,history:[]};
      await db.prepare('UPDATE reader_preferences SET placement=$1 WHERE id=1').run(JSON.stringify(fresh));
      return view(fresh);
    }
    if(state.phase==='welcome'&&action==='beginner')await confirm(db,state,0);
    else if(state.phase==='welcome'&&action==='continue')state.phase='experience';
    else if(state.phase==='welcome'&&action==='quick'){state.rounds=[];state.phase='experience';}
    else if(state.phase==='welcome'&&action==='import')state.phase='import';
    else if(state.phase==='import'&&action==='preview'){
      const {entries}=importScores({entries:input.entries,includeEstimates:true});
      const plan=planKnowledgeImport([],entries,new Set(),1);
      if(!plan.changes.length)throw new HttpError(400,'No eligible scores to import.');
      state.imported={scores:plan.changes,minimum:plan.directlySupported,level:plan.progress.projected};
      state.phase='result';
    }else if(state.phase==='quick'&&(action==='select'||action==='continue')){
      if(!Number.isInteger(value)||value<0||value>65535)throw new HttpError(400,'Invalid selection.');
      const rounds=state.rounds!;
      rounds.at(-1)!.cards.forEach((card,i)=>card.selected=!!(value&(1<<i)));
      if(action==='continue'){
        if(quickComplete(rounds))state.phase='result';
        else rounds.push(quickRound(rounds));
      }
    }else if(state.phase==='experience'&&action==='experience'&&Number.isInteger(value)&&value>=0&&value<=4){
      if(value===0)await confirm(db,state,0);
      else if(state.rounds){
        state.rounds.push(quickRound([], [0,1,2,4,5][value]));
        state.phase='quick';
      }else {state.opening=[0,1,2,3.5,5][value];await nextChapter(db,state,state.opening);}
    }else if(state.phase==='reading'&&action==='hard')await finishChapter(db,state,'hard');
    else if(state.phase==='reading'&&action==='questions')state.phase='questions';
    else if((state.phase==='questions'||state.phase==='word')&&action==='answer')submitAnswer(state,value);
    else if((state.phase==='questions'||state.phase==='word')&&action==='continue')await continueSection(db,state);
    else if(state.phase==='result'&&action==='confirm')await confirm(db,state,value,input.choice);
    else throw new HttpError(400,'This placement step is unavailable.');
    state.revision++;
    await db.prepare('UPDATE reader_preferences SET placement=$1 WHERE id=1').run(JSON.stringify(state));
    return view(state);
  });
}
