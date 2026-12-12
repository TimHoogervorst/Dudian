import { randomUUID,randomInt } from 'node:crypto';
import type { LearnerDatabase } from './postgres/learner-database.ts';
import { HttpError } from './store.ts';
import { milestoneProgress } from './milestone-progress.ts';
import {avatarCollection} from './avatars.ts';
import { exerciseView,planMilestoneWordPractice,type Exercise } from './practice-exercises.ts';

import { dictionaryTokens } from './cover-text.ts';
import type { QuizText,Token,Story } from './store.ts';

import {questionLanguages} from './question-language.ts';
import {prepareScenarioPaper} from './scenarios.ts';

type Word=Pick<Token,'text'|'pinyin'>;
type Line=Word & {tokens?:Word[];lang?:'en-US'};
type Question={prompt:Line;choices:Line[];correct:number};
type Section={title:string;kind:string;lines:Line[];questions:Question[];exercises:Exercise[];
  situation?:string;paper?:Story['chapters'][number]['paper'];names?:string[];speakers?:number[];sections?:string[]};
type Submitted={section:number;task:number;answers:number[]};

function readingLine(tokens:Word[]):Line{
  return {text:tokens.map(t=>t.text).join(''),tokens:tokens.map(({text,pinyin})=>({text,pinyin}))};
}

function passageKinds(level:number){
  return ['book','dialogue',level===1?'book':level===2?'dialogue':'scenario','book','dialogue'];
}

type Candidate={kind:string;chapter:number;content?:string};

async function eligibleChapters(db:LearnerDatabase,level:number,selectPassages=false):Promise<Candidate[]>{
  if(!Number.isInteger(level)||level<1||level>6)throw new HttpError(400,'Choose an HSK level from 1 to 6.');
  // Coverage and assembly use the same eligibility rules. Only assembly reads passage text.
  const order=selectPassages?'random()':'s.id,c.n';
  return db.prepare(`WITH candidates AS (
    SELECT s.id,s.content#>>'{format,type}' AS kind,c.n-1 AS chapter,
      row_number() OVER (PARTITION BY s.content#>>'{format,type}' ORDER BY ${order}) AS rank
    FROM stories s CROSS JOIN LATERAL jsonb_array_elements(content->'chapters') WITH ORDINALITY c(value,n)
    WHERE NOT s.archived AND content->'storyLevel' IN (to_jsonb($1::numeric),to_jsonb($2::numeric))
      AND content#>>'{format,type}' IN ('book','scenario','dialogue')
      AND jsonb_array_length(c.value->'paragraphs')>0
      AND (SELECT count(*) FROM jsonb_array_elements(c.value->'questions') q
           WHERE q->>'reviewRound' IS NULL)>=2)
    SELECT kind,chapter${selectPassages?',s.content':''} FROM candidates
    ${selectPassages?'JOIN stories s USING(id)':''}
    WHERE rank<=CASE kind WHEN 'book' THEN $3::int WHEN 'dialogue' THEN $4::int ELSE $5::int END ORDER BY kind,rank`).all((level*10-2)/10,(level*10-1)/10,...['book','dialogue','scenario'].map(kind=>passageKinds(level).filter(k=>k===kind).length)) as Promise<Candidate[]>;
}

function covered(chapters:Candidate[],level:number){
  return chapters.length===passageKinds(level).length;
}

function draw<T>(items:T[]):T{
  return items.splice(randomInt(items.length),1)[0];
}

function displayLine(line:Line){
  // Earlier attempts stored a sentence-wide pronunciation. Recover ordinary reader word boundaries.
  if(line.tokens||line.lang==='en-US')return line;
  const words=dictionaryTokens({chapters:[]},line.text);
  // Preserve the original tones (including neutral particles) when the saved
  // pronunciation aligns with the recovered words, even if its spacing differs.
  const letters=(s:string)=>s.normalize('NFC').match(/\p{L}/gu)??[];
  const base=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const original=letters(line.pinyin??'');
  const readings=words.map(w=>letters(w.pinyin??'').join(''));
  if(base(readings.join(''))===base(original.join(''))){
    let offset=0;
    words.forEach((w,i)=>{
      const end=offset+readings[i].length;
      if(end>offset)w.pinyin=original.slice(offset,end).join('');
      offset=end;
    });
  }
  return readingLine(words);
}

async function active(db:LearnerDatabase,level:number){
  return db.prepare("SELECT id,status FROM milestone_tests WHERE level=$1 AND status IN ('ready','active')").get(level);
}
export function generateTest(db:LearnerDatabase,level:number){
  return db.transaction(async()=>{
    const progress=await milestoneProgress(db);
    if(level>progress.passed&&progress.milestone!==level)throw new HttpError(409,'Complete the milestone requirements first.');
    const current=await active(db,level);
    if(current)return String(current.id);
    const candidates=await eligibleChapters(db,level,true);
    if(!covered(candidates,level))throw new HttpError(409,'Waiting for more milestone reading material.');
    const sections:Section[]=[];
    const practice=planMilestoneWordPractice(level);
    for(const kind of passageKinds(level)){
      const [selected]=candidates.splice(candidates.findIndex(c=>c.kind===kind),1);
      const story:Story=JSON.parse(selected.content!);
      prepareScenarioPaper(story);
      const chapter=story.chapters[selected.chapter];
      const questions=chapter.questions!.filter(q=>!q.reviewRound);
      const display=(part:QuizText,lang:'zh'|'en'):Line=>lang==='en'?{text:part.en,lang:'en-US'}:readingLine(dictionaryTokens(story,part.zh,part.words));
      sections.push({title:chapter.title,kind:kind[0].toUpperCase()+kind.slice(1),lines:chapter.paragraphs.map(readingLine),
        situation:chapter.situation,paper:chapter.paper,names:chapter.names,speakers:chapter.speakers,sections:chapter.sections,
        questions:[draw(questions),draw(questions)].map(q=>{
          const languages=questionLanguages(story.storyLevel,q);
          return {prompt:display(q.prompt,languages.prompt),choices:q.choices.map(c=>display(c,languages.choices)),correct:q.correct};
        }),exercises:[]});
      sections.push({title:'Word practice',kind:'Practice',lines:[],questions:[],exercises:practice()});
    }
    const id=randomUUID();
    await db.prepare("INSERT INTO milestone_tests(id,level,status,sections) VALUES($1,$2,'ready',$3)").run(id,level,JSON.stringify(sections));
    return id;
  });
}
export async function preparation(db:LearnerDatabase,level:number){
  const attempt=await active(db,level);
  return {attempt,available:!!attempt||covered(await eligibleChapters(db,level),level)};
}
async function load(db:LearnerDatabase,id:string){
  const row=await db.prepare('SELECT * FROM milestone_tests WHERE id=$1').get(id);
  if(!row)throw new HttpError(404,'Milestone test not found.');
  return {id,level:Number(row.level),status:String(row.status),position:Number(row.position),
    sections:JSON.parse(String(row.sections)) as Section[],answers:JSON.parse(String(row.answers)) as Submitted[]};
}
function items(section:Section,task:number){
  const q=section.questions[task];
  if(q)return [{text:q.prompt.text,options:q.choices.map(c=>c.text),meaning:q.choices[q.correct].text}];
  const e=section.exercises[task];
  return e.targets.map(t=>({text:t.text,options:e.options,meaning:t.meaning}));
}
function grade(a:Awaited<ReturnType<typeof load>>){
  const review=a.sections.flatMap((s,section)=>Array.from({length:s.questions.length+s.exercises.length},(_,task)=>{
    const draft=a.answers.find(d=>d.section===section&&d.task===task);
    return items(s,task).flatMap(({text,options,meaning},i)=>{
      const chosen=options[draft?.answers[i]??-1]??null;
      return chosen===meaning?[]:[{section,task,text,chosen,meaning}];
    });
  }).flat());
  const reading={mistakes:0,unanswered:0},practice={mistakes:0,unanswered:0};
  for(const item of review){
    const counts=a.sections[item.section].questions.length?reading:practice;
    if(item.chosen===null)counts.unanswered++;
    else counts.mistakes++;
  }
  return {review,reading,practice,unanswered:reading.unanswered+practice.unanswered,mistakes:reading.mistakes+practice.mistakes};
}
export async function testView(db:LearnerDatabase,id:string){
  const a=await load(db,id);
  const view={id,level:a.level,status:a.status,position:a.position,answers:a.answers,
    practiceRetake:a.status==='active'&&!!await db.prepare('SELECT 1 FROM milestone_passes WHERE level=$1').get(a.level),
    sections:await Promise.all(a.sections.map(async s=>({kind:s.kind,title:s.title,lines:s.lines.map(displayLine),situation:s.situation,paper:s.paper,names:s.names,speakers:s.speakers,sections:s.sections,
      tasks:[...s.questions.map(q=>({prompt:displayLine(q.prompt),targets:[],options:q.choices.map(displayLine)})),
        ...await Promise.all(s.exercises.map(async e=>({prompt:null,...await exerciseView(db,e,a.level)})))]})))};
  if(a.status==='failed'||a.status==='passed')return {...view,...grade(a)};
  return view;
}
export async function startTest(db:LearnerDatabase,id:string){
  await db.prepare("UPDATE milestone_tests SET status='active',position=-1 WHERE id=$1 AND status='ready'").run(id);
  return await testView(db,id);
}
export async function saveDraft(db:LearnerDatabase,id:string,section:number,task?:number,answers?:number[]){
  return db.transaction(async()=>{
    const a=await load(db,id);
    if(a.status!=='active')throw new HttpError(409,'This test is closed.');
    if(!Number.isInteger(section)||section< -1||section>a.sections.length)throw new HttpError(400,'Unknown section.');
    if(task!==undefined){
      const s=a.sections[section];
      if(!s||!Number.isInteger(task)||task<0||task>=s.questions.length+s.exercises.length)throw new HttpError(400,'Unknown question.');
      const rows=items(s,task);
      if(!Array.isArray(answers)||answers.length!==rows.length||answers.some((v,i)=>!Number.isInteger(v)||v< -1||v>=rows[i].options.length))
        throw new HttpError(400,'Invalid answer.');
      const filled=answers.filter(v=>v>=0);
      if(new Set(filled).size!==filled.length)throw new HttpError(400,'Choose a distinct meaning for each word.');
      a.answers=a.answers.filter(d=>d.section!==section||d.task!==task);
      a.answers.push({section,task,answers});
      if(filled.length)await db.prepare('UPDATE score_tracking SET last_milestone_practice=$1 WHERE id=1').run(Date.now());
    }
    await db.prepare('UPDATE milestone_tests SET position=$1,answers=$2 WHERE id=$3').run(section,JSON.stringify(a.answers),id);
  });
}
export async function submitTest(db:LearnerDatabase,id:string){
  return db.transaction(async()=>{
    const a=await load(db,id);
    if(a.status==='ready')throw new HttpError(409,'Start this test first.');
    if(a.status==='active'){
      const {reading,practice,mistakes,unanswered}=grade(a);
      const passed=unanswered===0&&reading.mistakes<=3&&practice.mistakes<=3;
      // Settle score history under the old gate before opening the next band.
      if(passed)await avatarCollection(db);
      await db.prepare('UPDATE milestone_tests SET status=$1,mistakes=$2 WHERE id=$3').run(passed?'passed':'failed',mistakes,id);
      if(passed)await avatarCollection(db);
    }
    return await testView(db,id);
  });
}
export async function discardTest(db:LearnerDatabase,id:string){
  await db.prepare('DELETE FROM milestone_tests WHERE id=$1').run(id);
}
