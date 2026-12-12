import {formatRules} from '../reading-format.ts';
import {readingSize} from '../story-plan.ts';
import {questionLanguages} from '../question-language.ts';
import {dictionaryTokens} from '../cover-text.ts';
import {generateQuestions} from '../quiz-generation.ts';
import {isTranslation} from '../paragraph-translation.ts';
import {validDocumentSections} from '../scenarios.ts';
import {createHash} from 'node:crypto';
import type {Pool} from 'pg';
import {HttpError,type Story} from '../store.ts';
import {untranslated} from '../paragraph-translation.ts';
import type {CandidateWriter} from '../story-generation.ts';
import type {StoryPlan} from '../story-plan.ts';

type Finding={problem:string;chapter?:number;paragraph?:number;question?:number;evidence?:string;replacement?:string};
type Result={hash:string;findings:Finding[];error?:string;attempts:string[]};
type Draft={content:Story;plan?:string;illustrated:boolean;checks:Record<string,Result>};
const guides={
  book:'Follow the setting, motivations, arc and resolution. Check book stage and Bāobāo cast rules.',
  dialogue:'Check speaker identities, relationships, participation, conversational goal and natural turn progression.',
  scenario:'Check documents, writers, practical decisions, cross-document facts and authentic document conventions.'
};
const digest=(input:unknown)=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
export function writingGuidance(story:Story){
  const difficulty=story.difficulty??'easy';
  return formatRules({...readingSize(difficulty,story.chapters.length),difficulty,format:story.format,
    storyLevel:story.storyLevel,scenarioOutline:story.scenarioOutline,characters:{beginner:story.storyLevel===0}});
}
export async function planStory(write:CandidateWriter,source:Story|StoryPlan){
  const existing='chapters' in source;
  const context=existing?source:{subject:source.subject,level:source.storyLevel,difficulty:source.difficulty,
    focus:source.newCharacters,names:source.chapterPlan?.names,chapters:source.chapterCount,format:source.format,outline:source.scenarioOutline};
  const reply=JSON.parse(await write((existing?'Reconstruct the plan accurately from this existing story. Preserve its facts.':'Plan the requested Chinese reading before writing it.')+
    ' '+guides[source.format?.type??'book']+(existing?'':' '+formatRules(source))+' Return JSON {"plan":"plain text with subject, level, difficulty, eligible names, learning goals and one intention for every chapter"}.\n'+JSON.stringify(context)));
  if(typeof reply?.plan!=='string'||!reply.plan.trim())throw Error('Missing story plan. Retry planning.');
  return reply.plan.trim() as string;
}
export function checkList(row:Draft,art:boolean){
  const {content:s,plan}=row;
  const checks:{key:string;label:string;instruction:string;hash:string;status:string;findings:Finding[];attempts:string[];error?:string;input?:unknown}[]=[];
  function local(key:string,label:string,instruction:string,findings:Finding[]){
    checks.push({key,label,instruction,hash:'',status:findings.length?'Failed':'Passed',findings,attempts:[]});
  }
  function review(key:string,label:string,instruction:string,input:unknown){
    const hash=digest([instruction,input]),old=row.checks[key];
    const status=!old?'Waiting':old.hash!==hash?'Outdated':old.error?'Unavailable':old.findings.length?'Failed':'Passed';
    checks.push({key,label,instruction,input,hash,status,findings:old?.findings??[],attempts:old?.attempts??[],error:old?.error});
  }
  const structure:Finding[]=[],translations:Finding[]=[],questions:Finding[]=[],focus:Finding[]=[];
  const practice:Finding[]=[],lexicon:Finding[]=[];
  const chapters=s.chapters.map(({questions:cards,...c},chapter)=>{
    if(!c.paragraphs.length||c.paragraphs.some(p=>!p.length))structure.push({chapter,problem:'Complete the chapter text.'});
    if(s.format?.type==='dialogue'&&(!c.speakers||!c.names||c.speakers.length!==c.paragraphs.length||
        new Set(c.speakers).size!==s.format.people||JSON.stringify(c.names)!==JSON.stringify(s.chapters[0].names)))
      structure.push({chapter,problem:'Check the speaker order and participation.'});
    const layout=s.scenarioOutline?.scenes[chapter]?.layout;
    if(layout&&!validDocumentSections(layout,c.sections,c.paragraphs.length))structure.push({chapter,problem:'Restore the planned document sections.'});
    c.paragraphs.forEach((tokens,paragraph)=>{
      if(!tokens.some(t=>/\p{Script=Han}/u.test(t.text)))structure.push({chapter,paragraph,problem:'Enter a Chinese passage.'});
      if(tokens.filter(t=>t.entry||t.cast).length>60)structure.push({chapter,paragraph,problem:'Shorten this paragraph to 60 words.'});
      for(const token of tokens)if(!token.cast&&!token.entry&&!token.meaning&&/\p{Script=Han}/u.test(token.text))
        lexicon.push({chapter,paragraph,problem:'No dictionary entry for '+token.text});
    });
    for(const paragraph of untranslated(c))translations.push({chapter,paragraph,problem:'Supply an English translation.'});
    for(const char of c.focus??[])if(!c.paragraphs.flat().some(t=>t.text.includes(char)))focus.push({chapter,problem:'Restore focus '+char+' or revise the focus.'});
    if(!cards?.some(q=>!q.reviewRound))questions.push({chapter,problem:'Generate comprehension questions.'});
    cards?.forEach((q,question)=>{
      const token=s.chapters[q.sourceChapter??chapter]?.paragraphs[q.paragraph]?.[q.token];
      const lang=questionLanguages(s.storyLevel,q);
      if(!q.reviewRound&&(!q.prompt[lang.prompt]?.trim()||q.choices.some(t=>!t[lang.choices]?.trim())||
        new Set(q.choices.map(t=>t[lang.choices]?.toLowerCase().trim())).size!==q.choices.length))
        questions.push({chapter,question,problem:'Provide the prompt and distinct answer options in the reader language.'});
      if(!Number.isInteger(q.correct)||!q.choices[q.correct]||q.choices.length!==3||!token||(token.entry??token.text)!==q.word||
        [q.prompt,...q.choices].some(t=>!t.en?.trim()&&!t.zh?.trim())||
        new Set(q.choices.map(t=>t.zh||t.en)).size!==q.choices.length)
        (q.reviewRound?practice:questions).push({chapter,question,problem:'Check the prompt, distinct options, answer key and cited word.'});
    });
    return {...c,paragraphs:c.paragraphs.map(p=>p.map(t=>t.text).join(''))};
  });
  local('structure','Story structure','Check usable chapters and plan.',[...structure,...(!plan?.trim()||!s.chapters.length?[{problem:'Complete the plan and chapters.'}]:[])]);
  for(const item of s.preview?.characters??[])if(!chapters.some(c=>c.paragraphs.some(p=>p.includes(item.text))))
    focus.push({problem:'Missing teaching target '+item.text});
  local('focus','Focus coverage','Check teaching targets against chapter text.',focus);
  local('lexicon','Dictionary','Require Chinese words to have dictionary entries or named roles.',lexicon);
  local('practice','Word practice','Verify each practice card still cites its word.',practice);
  local('translations','Translations','Check every paragraph has an English translation.',translations);
  local('questions','Question structure','Check choices, keys and cited tokens.',questions);
  if(art)local('art','Artwork','Require the light and dark cover pair.',row.illustrated?[]:[{problem:'Generate both cover illustrations.'}]);
  const context={plan,title:s.title,teaser:s.cover?.teaser,format:s.format,level:s.storyLevel,chapters:chapters.map(({translations,...chapter})=>chapter)};
  review('coherence','Story coherence','Check subject adherence, names, causal and factual continuity across chapters. '+guides[s.format?.type??'book'],context);
  s.chapters.forEach((c,i)=>{
    review('language-'+i,'Language · Chapter '+(i+1),'Check HSK vocabulary, senses, names, natural Chinese, translation accuracy and word practice.',
      {chapter:i,level:s.storyLevel,format:s.format,focus:c.focus,names:c.names,paragraphs:c.paragraphs,translations:c.translations,practice:c.questions?.filter(q=>q.reviewRound)});
    review('answers-'+i,'Answers · Chapter '+(i+1),'Verify every cited passage and answer key. Exactly one answer must follow from this chapter. Flag ambiguity, duplicate questions and unsupported options.'+
      (s.format?.type==='scenario'?' Require reading the Chinese document to decide.':''),{chapter:i,section:{
        title:c.title,situation:c.situation,paragraphs:c.paragraphs,speakers:c.speakers,names:c.names,
        questions:c.questions?.filter(q=>!q.reviewRound)}});
  });
  return checks;
}
export const ready=(checks:ReturnType<typeof checkList>)=>checks.length>0&&checks.every(c=>c.status==='Passed');
// Repairs are restricted to initial generation and compare against the original draft revision.
async function repair(story:Story,results:Record<string,Result>,write:CandidateWriter){
  let changed=false;
  for(const [key,result] of Object.entries(results)){
    for(const f of result.findings){
      const section=story.chapters[f.chapter??-1];
      if(!section)continue;
      if(key==='coherence'&&typeof f.replacement==='string'&&f.paragraph!==undefined&&section.paragraphs[f.paragraph]){
        const before=section.paragraphs[f.paragraph];
        if(before.map(t=>t.text).join('')===f.replacement||!/^.{1,1200}$/u.test(f.replacement))continue;
        const tokens=dictionaryTokens(story,f.replacement);
        if(!tokens.some(t=>t.entry)||tokens.some(t=>!t.entry&&!t.cast&&/\p{Script=Han}/u.test(t.text)))continue;
        section.paragraphs[f.paragraph]=tokens;
        (section.translations??=[])[f.paragraph]=null;
        changed=true;
      }
      if(key.startsWith('answers-')&&f.question!==undefined&&section.questions?.[f.question]&&!section.questions[f.question].reviewRound){
        const words=section.paragraphs.flat().flatMap(t=>t.entry?[t.entry]:[]);
        const [q]=await generateQuestions(section,{storyLevel:story.storyLevel,difficulty:story.difficulty??'easy',
          newCharacters:section.focus??[],newWords:[],reviewWords:[]},[...new Set([...words,...section.names??[]])],
          prompt=>write(prompt+'\nCorrect this issue: '+f.problem),undefined,1);
        section.questions[f.question]=q;
        changed=true;
      }
    }
  }
  return changed;
}

export async function runReview(pool:Pool,id:string,job:string,write:CandidateWriter,only?:string,repairs=0,expected?:string):Promise<void>{
  const row=(await pool.query(`SELECT revision,content,plan,checks,image IS NOT NULL AND dark_image IS NOT NULL AS illustrated
    FROM story_drafts WHERE id=$1`,[id])).rows[0];
  if(!row)throw new HttpError(409,'Draft no longer available.');
  if(expected&&expected!==row.revision)throw Error('Draft changed before automatic repair.');
  if(!row.plan?.trim()){
    row.plan=await planStory(write,row.content);
    row.revision=(await pool.query('UPDATE story_drafts SET plan=$3 WHERE id=$1 AND revision=$2 RETURNING revision',[id,row.revision,JSON.stringify(row.plan)])).rows[0]?.revision;
    if(!row.revision)
      throw Error('Draft changed during planning.');
  }
  const story:Story=row.content;
  let translated=false,unavailable=false;
  if(!only)for(const chapter of story.chapters){
    for(const i of untranslated(chapter)){
      if(!chapter.paragraphs[i].length)continue;
      try{
        const english=JSON.parse(await write('Translate the indicated paragraph into natural English. Return a JSON string.\n'+
          JSON.stringify({paragraph:i,chapter:chapter.paragraphs.map(p=>p.map(t=>t.text).join(''))})));
        if(!isTranslation(english))throw Error('Missing translation.');
        (chapter.translations??=[])[i]=english;
        translated=true;
      }catch{unavailable=true;}
    }
  }
  async function save(){
    const saved=await pool.query('UPDATE story_drafts SET content=$3 WHERE id=$1 AND revision=$2 RETURNING revision',
      [id,row.revision,JSON.stringify(story)]);
    if(!saved.rowCount)throw Error('Draft changed during review. Review again.');
    row.revision=saved.rows[0].revision;
  }
  if(translated)await save();
  const tasks=checkList(row,false).filter(c=>c.input&&(only?c.key===only:c.status!=='Passed'));
  const results:Record<string,Result>={};
  for(const [index,c] of tasks.entries()){
    if(!(await pool.query("UPDATE catalog_jobs SET stage='checking',detail=$2 WHERE id=$1 AND stage<>'deleted'",[job,(index+1)+'/'+tasks.length+' '+c.label])).rowCount)return;
    const result:Result={hash:c.hash,findings:[],attempts:[...c.attempts]};
    try{
      const answer=JSON.parse(await write(c.instruction+
        ' Report ALL independent issues. Return JSON {"findings":[{"problem":"reason","chapter":0,"paragraph":0,"question":0,"evidence":"quote","replacement":"complete corrected Chinese paragraph"}]}. Use zero-based indices, omit irrelevant fields. Only supply replacement for text problems. Return an empty findings array if valid.\n'+JSON.stringify(c.input)));
      if(!Array.isArray(answer?.findings)||answer.findings.some((f:any)=>typeof f?.problem!=='string'||!f.problem.trim()||
        [f.chapter,f.paragraph,f.question].some(n=>n!=null&&(!Number.isInteger(n)||n<0))||
        [f.replacement,f.evidence].some(t=>t!=null&&typeof t!=='string')))throw Error('Invalid review response.');
      result.findings=answer.findings.map((f:Finding)=>({...f,chapter:(c.input as {chapter?:number}).chapter??f.chapter}));
    }catch(error){result.error=(error as Error).message;result.findings=c.findings;unavailable=true;}
    results[c.key]=result;
    result.attempts.push(result.error||result.findings.map(f=>f.problem).join(' · ')||'Passed');
    const saved=await pool.query('UPDATE story_drafts SET checks=jsonb_set(checks,ARRAY[$3::text],$4) WHERE id=$1 AND revision=$2',
      [id,row.revision,c.key,JSON.stringify(result)]);
    if(!saved.rowCount)throw Error('Draft changed during review. Review again.');
  }
  if(repairs>0&&!unavailable&&await repair(story,results,write).catch(()=>false)){
    await save();
    return runReview(pool,id,job,write,undefined,repairs-1,row.revision);
  }
  if(unavailable)throw Error('Some reviewers were unavailable. Retry the incomplete checks.');
  await pool.query("UPDATE catalog_jobs SET stage='completed',detail=NULL,checkpoint=NULL WHERE id=$1 AND stage<>'deleted'",[job]);
}
