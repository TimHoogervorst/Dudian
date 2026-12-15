import {buildExercises,chapterQuestions} from './exercises.ts';
import {reviewBatch,runChecks} from './review-batch.ts';
import {arbitrate,reviewerInstructions,type Report} from './editorial.ts';
import {catalog} from '../catalog.ts';
import {formatRules} from '../reading-format.ts';
import {readingSize} from '../story-plan.ts';
import {questionLanguages} from '../question-language.ts';
import {correctChapter} from './story-editor.ts';
import {replacePractice} from './practice.ts';
import {validDocumentSections} from '../scenarios.ts';
import {createHash} from 'node:crypto';
import type {Pool} from 'pg';
import {HttpError,type Story} from '../store.ts';
import {untranslated} from '../paragraph-translation.ts';
import type {CandidateWriter} from '../story-generation.ts';
import type {StoryPlan} from '../story-plan.ts';

export type Exception={key:string;category:string;subject:string;problem:string};
export type Finding={findingId?:string;pending?:boolean;severity?:'critical'|'warning';impact?:string;fix?:string;history?:string[];category?:string;subject?:string;rule?:Exception;reports?:string[];round?:number;problem:string;chapter?:number;paragraph?:number;question?:number;evidence?:string;replacement?:string};
type Result={hash:string;findings:Finding[];error?:string;attempts:string[];resolved?:Finding[]};
type Draft={rules?:Exception[];content:Story;plan?:string;illustrated:boolean;checks:Record<string,Result>};
const guides={
  book:'Follow the setting, motivations, arc and resolution. Check book stage and Bāobāo cast rules.',
  dialogue:'Check speaker identities, relationships, participation, conversational goal and natural turn progression.',
  scenario:'Check documents, writers, practical decisions, cross-document times, quantities, names and locations and authentic document conventions.'
};
// PostgreSQL jsonb can reorder object keys between the in-memory review and the next read.
function digest(input:unknown){
  const json=JSON.stringify(input,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
    ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
  return createHash('sha256').update(json).digest('hex');
}
function editorial(f:Finding):Exception{
  const category=(f.category||'editorial').trim().toLowerCase();
  const subject=(f.subject?.trim()||f.problem).toLowerCase();
  return {category,subject,key:digest([category,subject]),problem:f.problem};
}
function identity(f:Finding){
  return digest([f.rule?.key??f.problem,f.chapter,f.paragraph,f.question,f.round]).slice(0,16);
}
function grouped(items:Finding[]){
  const groups=new Map<string,Finding>();
  for(const item of items){
    const id=identity(item),match=groups.get(id);
    if(!match)groups.set(id,{...item,reports:[...item.reports??[]]});
    else {
      match.reports!.push(...item.reports??[]);
      if(item.severity==='critical')match.severity='critical';
    }
  }
  return [...groups.values()];
}
// Keep the original reports for the next verification, including every reviewer
// behind a grouped finding. Acceptance changes their display, never their verdict.
export function acceptPassageFindings(checks:Draft['checks'],before:Story,after:Story,ids:string[]){
  if(!Array.isArray(ids))throw new HttpError(400,'Invalid proposal findings.');
  const selected=new Set(ids);
  for(const result of Object.values(checks)){
    for(const f of result.findings){
      if(f.pending||!f.rule||f.chapter==null||f.paragraph==null||f.round||f.question!=null||!selected.has(identity(f)))continue;
      const paragraph=f.paragraph,chapter=f.chapter;
      const passage=(story:Story)=>digest([story.chapters[chapter]?.paragraphs[paragraph],story.chapters[chapter]?.translations?.[paragraph]]);
      if(passage(before)===passage(after))continue;
      f.pending=true;
      (f.history??=[]).push('Accepted passage revision.');
      result.hash='';
    }
  }
}

export function writingGuidance(story:Story){
  const difficulty=story.difficulty??'easy';
  return formatRules({...readingSize(difficulty,story.chapters.length),difficulty,format:story.format,
    storyLevel:story.storyLevel,scenarioOutline:story.scenarioOutline,characters:{beginner:story.storyLevel===0}});
}
export async function planStory(write:CandidateWriter,source:Story|StoryPlan){
  const existing='chapters' in source;
  const context=existing?{...source,chapters:source.chapters.map(({questions,...chapter})=>chapter),
    preview:{...source.preview,wordReview:undefined}}:{subject:source.subject,level:source.storyLevel,difficulty:source.difficulty,
    focus:source.newCharacters,names:source.chapterPlan?.names,chapters:source.chapterCount,format:source.format,outline:source.scenarioOutline};
  const reply=JSON.parse(await write((existing?'Reconstruct the plan accurately from this existing story. Preserve its facts.':'Plan the requested Chinese reading before writing it.')+
    ' '+guides[source.format?.type??'book']+(existing?'':' '+formatRules(source))+' Return JSON {"plan":"plain text with subject, level, difficulty, eligible names, learning goals and one intention for every chapter"}.\n'+JSON.stringify(context)));
  if(typeof reply?.plan!=='string'||!reply.plan.trim())throw Error('Missing story plan. Retry planning.');
  return reply.plan.trim() as string;
}
export function checkList(row:Draft,art:boolean){
  const {content:s,plan}=row;
  const checks:{key:string;label:string;instruction:string;hash:string;status:string;shared?:string[];findings:Finding[];attempts:string[];resolved?:Finding[];ignored?:Finding[];error?:string;input?:unknown}[]=[];
  function local(key:string,label:string,instruction:string,findings:Finding[]){
    for(const f of findings)f.severity='critical';
    checks.push({key,label,instruction,hash:'',status:findings.length?'Failed':'Passed',findings,attempts:[]});
  }
  function review(key:string,label:string,instruction:string,input:unknown){
    instruction+=reviewerInstructions;
    const hash=digest([instruction,input]),old=row.checks[key];
    const reports=grouped((old?.findings??[]).map(f=>({...f,findingId:identity(f),rule:f.rule??editorial(f),reports:[label+' · '+f.problem+' '+(f.evidence??'')]})));
    const ignored=reports.filter(f=>row.rules?.some(r=>r.key===f.rule?.key));
    const visible=reports.filter(f=>!ignored.includes(f));
    const findings=visible.filter(f=>!f.pending);
    const resolved=[...visible.filter(f=>f.pending),...old?.resolved??[]];
    const status=!old?'Waiting':old.hash!==hash?'Outdated':old.error?'Unavailable':findings.some(f=>f.severity!=='warning')?'Failed':'Passed';
    checks.push({key,label,instruction,input,hash,status,findings,ignored,resolved,attempts:old?.attempts??[],error:old?.error});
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
      for(const token of tokens)if(!token.cast&&(
        !token.entry&&!token.meaning&&/\p{Script=Han}/u.test(token.text)||
        token.entry&&!catalog.get('word',token.entry)?.senses.some(s=>typeof token.sense!=='string'||s.id===token.sense)))
        lexicon.push({chapter,paragraph,problem:'No dictionary entry for '+token.text});
    });
    for(const paragraph of untranslated(c))translations.push({chapter,paragraph,problem:'Supply an English translation.'});
    for(const char of c.focus??[])if(!c.paragraphs.flat().some(t=>t.text.includes(char)))focus.push({chapter,problem:'Restore focus '+char+' or revise the focus.'});
    if(!cards?.some(q=>!q.reviewRound))questions.push({chapter,problem:'Generate comprehension questions.'});
    const prompts=new Set<string>();
    cards?.forEach((q,question)=>{
      if(q.reviewRound&&(q.sourceChapter??chapter)>chapter)
        practice.push({chapter,question,problem:'Use a word encountered before this round.'});
      const token=s.chapters[q.sourceChapter??chapter]?.paragraphs[q.paragraph]?.[q.token];
      if(q.reviewRound&&token?.sense&&q.sense!==token.sense)
        practice.push({chapter,question,problem:'Regenerate word practice to use the corrected meaning of '+q.word+'.'});
      const lang=questionLanguages(s.storyLevel,q);
      if(!q.reviewRound){
        const prompt=q.prompt[lang.prompt]?.toLowerCase().replace(/[\p{P}\s]/gu,'');
        if(prompt&&prompts.has(prompt))questions.push({chapter,question,problem:'Ask about a different detail. This question repeats an earlier prompt.'});
        if(prompt)prompts.add(prompt);
      }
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

  local('translations','Translations','Check every paragraph has an English translation.',translations);
  local('questions','Question structure','Check choices, keys and cited tokens.',questions);
  if(art)local('art','Artwork','Require the light and dark cover pair.',row.illustrated?[]:[{problem:'Generate both cover illustrations.'}]);
  const context={plan,outline:s.scenarioOutline,title:s.title,teaser:s.cover?.teaser,format:s.format,level:s.storyLevel,chapters:chapters.map(({translations,...chapter})=>chapter)};
  review('coherence','Story coherence','Check subject adherence, names, causal and factual continuity across chapters. '+guides[s.format?.type??'book'],context);
  s.chapters.forEach((c,i)=>{
    review('language-'+i,'Language · Chapter '+(i+1),'Check HSK vocabulary, segmentation, contextual meanings, pinyin, names, natural Chinese, translation accuracy, paragraph length, local coherence and focus. Explain problems and suggested fixes in English. Use category level and the exact Chinese word as subject for HSK exceptions.',
      {chapter:i,level:s.storyLevel,format:s.format,focus:c.focus,names:c.names,paragraphs:c.paragraphs,translations:c.translations,plan});
    review('answers-'+i,'Answers · Chapter '+(i+1),'Verify every cited passage and answer key. Exactly one answer must follow from this chapter. Flag ambiguity, duplicate questions and unsupported options. The learner can consult the passage to fill blanks. Assess only exercises, never rewrite or grade the approved reading. Explain corrections in English.'+
      (s.format?.type==='scenario'?' Require reading the Chinese document to decide.':''),{chapter:i,section:{
        title:c.title,situation:c.situation,paragraphs:c.paragraphs,speakers:c.speakers,names:c.names,
        questions:c.questions?.map((q,question)=>({...q,question})).filter(q=>!q.reviewRound)}});
    const cards=c.questions?.flatMap((q,question)=>q.reviewRound?[{...q,question,source:s.chapters[q.sourceChapter??i]?.paragraphs[q.paragraph]}]:[])??[];
    for(const round of new Set(cards.map(q=>q.reviewRound!))){
      const selected=cards.filter(q=>q.reviewRound===round);
      local('cards-'+round,'Card structure · Round '+round,'Check cited words and answer keys.',
        practice.filter(f=>f.chapter===i&&selected.some(q=>q.question===f.question)).map(f=>({...f,round})));
      review('practice-'+round,'Word practice '+round,'Check contextual meanings and ambiguity of the practice cards only. Cite the supplied question index. Explain fixes in English and preserve the approved reading.',
        {round,chapter:i,cards:selected});
    }
  });
  for(const c of checks)if(!c.input)c.resolved=row.checks[c.key]?.resolved;
  const seen=new Map<string,{finding:Finding;label:string}>();
  // Prefer current chapter evidence when the same issue also appears in a broader review.
  const priority=(c:typeof checks[number])=>Number(c.status!=='Failed')*2+Number(c.key==='coherence');
  for(const check of [...checks].sort((a,b)=>priority(a)-priority(b))){
    check.findings=check.findings.filter(f=>{
      const prior=seen.get(identity(f));
      if(!prior){seen.set(identity(f),{finding:f,label:check.label});return true;}
      if(!check.shared?.includes(prior.label))(check.shared??=[]).push(prior.label);
      if(f.severity==='critical'&&check.status==='Failed')prior.finding.severity='critical';
      (prior.finding.reports??=[]).push(...f.reports??[]);
      return false;
    });
  }
  const archived=new Set<string>();
  for(const c of checks)c.resolved=c.resolved?.filter(f=>{
    const key=identity(f);
    if(seen.has(key)||archived.has(key)||row.rules?.some(r=>r.key===f.rule?.key))return false;
    archived.add(key);return true;
  });
  return checks;
}
export const ready=(checks:ReturnType<typeof checkList>)=>checks.length>0&&checks.every(c=>c.status==='Passed');

export function reviewStage(key:string){
  if(key==='coherence')return 'coherence';
  if(key==='art')return 'final';
  return /^(questions$|answers-|practice-|cards-)/.test(key)?'exercises':'text';
}
export function textApproved(checks:{key:string;status:string}[]){
  const text=checks.filter(c=>['text','coherence'].includes(reviewStage(c.key)));
  return text.some(c=>c.key==='coherence')&&text.every(c=>c.status==='Passed');
}
type Target={bandOnly?:boolean;staged?:boolean;exercises?:'keep'|'fresh';revision?:string;action?:string;retry?:boolean;chapter?:number;paragraph?:number;question?:number;round?:number;word?:string};
type Check=ReturnType<typeof checkList>[number];
export const undoKey=(story:Story,plan:string)=>digest([story,plan]);

function record(old:Result|undefined,result:Result){
  const past=new Map(old?.resolved?.map(f=>[identity(f),f]));
  for(const finding of result.findings){
    const previous=past.get(identity(finding))??old?.findings.find(f=>identity(f)===identity(finding));
    if(previous)finding.history=[...previous.history??[],...(past.has(identity(finding))||previous.pending&&!finding.pending?['Reopened after verification.']:[])];
  }
  const current=new Set(result.findings.map(identity));
  result.resolved=grouped([...(old?.resolved??[]),...(old?.findings??[])]).filter(f=>!current.has(identity(f)));
  for(const f of result.resolved)delete f.pending;
  return result;
}

export async function runReview(pool:Pool,id:string,job:string,write:CandidateWriter,only?:string,repairs=0,expected?:string,target:Target={},slots=1):Promise<void>{
  const row:Draft&{revision:string}=(await pool.query(`SELECT revision,content,plan,checks,image IS NOT NULL AND dark_image IS NOT NULL AS illustrated,
    (SELECT rules FROM story_exceptions WHERE id=$1) rules FROM story_drafts WHERE id=$1`,[id])).rows[0];
  if(!row)throw new HttpError(409,'Draft no longer available.');
  if(expected&&expected!==row.revision)throw Error('Draft changed before automatic repair.');
  const changed=()=>Error('Draft changed during review. Review again.');
  if(!row.plan?.trim()){
    row.plan=await planStory(write,row.content);
    row.revision=(await pool.query('UPDATE story_drafts SET plan=$3 WHERE id=$1 AND revision=$2 RETURNING revision',[id,row.revision,JSON.stringify(row.plan)])).rows[0]?.revision;
    if(!row.revision)throw changed();
  }
  const plan=row.plan;
  const improve=target.action==='improve';
  if(improve&&target.chapter===undefined)throw new HttpError(400,'Choose a chapter to improve.');
  const fixing=improve||repairs>0||target.action==='fix',full=target.chapter===undefined&&!only;
  if(target.chapter!==undefined&&(!row.content.chapters[target.chapter]||
    target.paragraph!==undefined&&!row.content.chapters[target.chapter].paragraphs[target.paragraph]))
    throw new HttpError(400,'Unknown chapter or paragraph.');
  if(only&&!checkList(row,false).some(c=>c.input&&c.key===only))throw new HttpError(400,'Unknown reviewer.');
  if(only?.startsWith('answers-')&&target.question!==undefined){
    const q=row.content.chapters[Number(only.slice(8))]?.questions?.[target.question];
    if(!q||q.reviewRound)throw new HttpError(400,'Unknown question.');
  }
  if(target.exercises&&target.revision!==row.revision)throw changed();
  const staged=target.staged===true;
  const workflow=staged&&full;
  let phase=staged?reviewStage(only??'structure'):undefined;
  const approved=()=>textApproved(checkList(row,false));
  if(staged&&(phase==='exercises'||target.exercises)&&!approved())throw new HttpError(409,'Approve the text before working on exercises.');
  if(staged&&only==='coherence'&&checkList(row,false).some(c=>reviewStage(c.key)==='text'&&c.status!=='Passed'))
    throw new HttpError(409,'Verify the chapters before checking cohesion.');
  const original=structuredClone(row.content);
  // A scoped fix must also recheck a story-level report attached to this passage.
  // A plain chapter verification never runs the story reviewer.
  const checkCoherence=fixing&&!full&&row.checks.coherence?.findings.some(f=>f.chapter===target.chapter&&
    (target.paragraph===undefined||target.paragraph===f.paragraph));
  const inPhase=(c:Check)=>!phase||reviewStage(c.key)===phase||
    phase==='coherence'&&fixing&&reviewStage(c.key)==='text';
  const scope=(c:Check)=>!inPhase(c)?false:only?c.key===only:full||checkCoherence&&c.key==='coherence'||
    ['language-'+target.chapter,'answers-'+target.chapter].includes(c.key);
  async function progress(detail:string){
    if(!(await pool.query("UPDATE catalog_jobs SET stage='checking',detail=$2 WHERE id=$1 AND stage<>'deleted'",[job,detail])).rowCount)
      throw Error('Review cancelled.');
  }
  async function save(content=false){
    const undo=content?{content:original,key:undoKey(row.content,plan)}:undefined;
    const saved=await pool.query('UPDATE story_drafts SET checks=$3'+(content?',content=$4,undo=$5':'')+
      ' WHERE id=$1 AND revision=$2 RETURNING revision',[id,row.revision,JSON.stringify(row.checks),...(content?[JSON.stringify(row.content),JSON.stringify(undo)]:[])]);
    if(!saved.rowCount)throw changed();
    row.revision=saved.rows[0].revision;
  }
  let reviewSummary:string|null=null;
  async function verify(draft:Draft,candidate=false){
    const list=checkList(draft,false);
    for(const c of list.filter(c=>!c.input&&inPhase(c))){
      draft.checks[c.key]=record(draft.checks[c.key],{hash:'',findings:c.findings,attempts:[]});
    }
    const reviewers=list.filter(c=>c.input&&scope(c));
    // A grouped blocker can belong to two reviewers even though it appears only once
    // in the editor. Recheck both sources when a change affects their shared finding.
    const affected=new Set(reviewers.filter(c=>c.status==='Outdated').flatMap(c=>
      draft.checks[c.key].findings.filter(f=>f.severity!=='warning').map(identity)));
    const tasks=reviewers.filter(c=>{
      if(only)return true; // Explicit single-check requests bypass reuse.
      if(c.status==='Passed')return false;
      if(c.status==='Failed')return target.retry===true||draft.checks[c.key].findings.some(f=>f.severity!=='warning'&&affected.has(identity(f)));
      return true;
    });
    if(!fixing&&!only){
      const reused=reviewers.length-tasks.length;
      reviewSummary=tasks.length?'Ran '+tasks.length+' AI '+(tasks.length===1?'check':'checks')+' · '+reused+' reused':
        'All AI checks in this review were up to date. No AI calls made.';
    }
    let unavailable=false;
    const batch=!candidate&&!fixing&&!only&&tasks.length?
      await reviewBatch(pool,id,job,row.revision,tasks):undefined;
    const pending=new Map<string,Result>();
    const byReviewer=new Map<string,Report[]>();
    async function finish(key:string,result:Result){
      result.attempts.push(result.error||result.findings.map(f=>(f.severity??'critical')+' · '+f.problem).join(' · ')||'Passed');
      draft.checks[key]=record(draft.checks[key],result);
      if(batch){
        const check=checkList(draft,false).find(c=>c.key===key)!;
        const critical=check.findings.filter(f=>f.severity!=='warning').length;
        const detail=check.status==='Failed'?(critical?critical+' critical':'Shared critical finding'):check.status;
        await batch.finish(key,result,detail,result.error);
      }
    }
    const ignored=(f:Finding)=>draft.rules?.some(r=>r.key===f.rule?.key);
    async function run(c:Check){
      if(batch)await batch.stage(c.key,'checking','Verifying');
      else await progress((candidate?'Rechecking ':'Verifying ')+c.label);
      const old=draft.checks[c.key];
      const result:Result={hash:c.hash,findings:[],attempts:[...c.attempts]};
      try{
        const input=c.input as {chapter?:number;round?:number};
        const question=only?.startsWith('answers-')?target.question:undefined;
        const previous=grouped((old?.findings??[]).filter(f=>!ignored(f)&&(question===undefined||f.question===question)));
        const answer=JSON.parse(await write(c.instruction+
          (question===undefined?'':' Only assess question '+question+'.')+'\n'+JSON.stringify({...input,exceptions:draft.rules??[],
            previous:previous.map(f=>({...f,id:identity(f)}))})));
        if(!Array.isArray(answer?.findings)||answer.findings.some((f:Finding)=>typeof f?.problem!=='string'||!f.problem.trim()||
          [f.chapter,f.paragraph,f.question].some(n=>n!=null&&(!Number.isInteger(n)||n<0))||
          [f.subject,f.category,f.replacement,f.evidence,f.impact,f.fix].some(t=>t!=null&&typeof t!=='string')))throw Error('Invalid review response.');
        result.findings=answer.findings.map((f:Finding)=>{
          const item:Finding={severity:f.severity==='warning'?'warning':'critical',impact:f.impact,fix:f.fix,problem:f.problem,category:f.category,subject:f.subject,evidence:f.evidence,replacement:f.replacement,
            chapter:input.chapter??f.chapter,paragraph:f.paragraph,question:question??f.question,round:input.round};
          item.rule=editorial(item);
          return item;
        });
        const resolved=answer.resolvedIds??[];
        if(!Array.isArray(resolved)||resolved.some(id=>!previous.some(f=>identity(f)===id)))throw Error('Unknown resolution.');
        for(const prior of previous)if(!resolved.includes(identity(prior))&&!result.findings.some(f=>identity(f)===identity(prior)))
          result.findings.push({...structuredClone(prior),pending:false});
        const reports=result.findings.filter(f=>!ignored(f)).map(finding=>({reviewer:c.key,finding}));
        if(reports.length&&!staged)byReviewer.set(c.key,reports);
        if(question!==undefined){
          result.findings.push(...(old?.findings??[]).filter(f=>f.question!==question));
          if(old?.hash!==c.hash||old.error)result.hash='';
        }
      }catch(error){result.error=(error as Error).message;result.findings=old?.findings??[];unavailable=true;}
      if(!byReviewer.has(c.key))await finish(c.key,result);
      else {
        pending.set(c.key,result);
        await batch?.stage(c.key,'editorial','Awaiting editorial review');
      }
    }
    async function adjudicate(){
      const reports=tasks.flatMap(c=>byReviewer.get(c.key)??[]);
      if(!reports.length)return;
      await progress('Editorial review');
      try{
        const dismissed=await arbitrate(write,draft.content,plan,draft.rules??[],reports);
        for(const result of pending.values())result.findings=result.findings.filter(f=>!dismissed.has(f));
      }catch(error){
        unavailable=true;
        for(const {reviewer} of reports){
          const result=pending.get(reviewer)!;
          result.error=(error as Error).message;
          result.findings=draft.checks[reviewer]?.findings??[];
        }
      }
    }
    try{
      if(batch)await progress('Reviewing '+tasks.length+' checks');
      await runChecks(tasks,batch?slots:1,run);
      await adjudicate();
      for(const [key,result] of pending)await finish(key,result);
      if(!candidate)await save();
    }catch(error){
      await batch?.stop();
      throw error;
    }
    if(unavailable)throw Error('Some reviewers were unavailable. Retry the incomplete checks.');
  }
  if(target.action==='regenerate-practice'&&target.round){
    replacePractice(row.content,target.round,target.question,target.word);
    await save(true);
  }
  let outcome:string|null=null;
  async function reviewPhase(){
    await verify(row);
    outcome=reviewSummary;
    if(!fixing||phase==='exercises')return;
    const findings=(draft:Draft)=>checkList(draft,false).filter(c=>inPhase(c)&&(!c.input||scope(c))).flatMap(c=>c.findings);
    const open=(draft:Draft)=>findings(draft).filter(f=>f.severity!=='warning');
    const selected=(f:Finding)=>full||!f.round&&f.chapter===target.chapter&&
      (target.paragraph===undefined||f.paragraph===target.paragraph&&f.question===undefined);
    const initial=open(row).filter(selected).length;
    let rejected=false;
    const global=()=>phase==='text'?[]:checkList(row,false).find(c=>c.key==='coherence')!.findings.filter(f=>f.severity!=='warning');
    const chapters=target.chapter===undefined?[...row.content.chapters.keys()]:[target.chapter];
    const priority=new Set(global().map(f=>f.chapter??0));
    if(full)chapters.sort((a,b)=>Number(priority.has(b))-Number(priority.has(a)));
    for(const chapter of chapters){
      for(let attempt=0;attempt<(improve?1:3);attempt++){
        const before=open(row);
        const issues=(improve?findings(row).filter(f=>f.severity==='warning'):before).filter(f=>!f.round&&(f.chapter??0)===chapter&&
          (target.paragraph===undefined||f.paragraph===target.paragraph&&f.question===undefined));
        if(!improve&&!issues.length)break;
        // A missing question set needs generation, not a patch to an existing question.
        if(!phase&&!improve&&!row.content.chapters[chapter].questions?.some(q=>!q.reviewRound)&&
          issues.every(f=>row.checks.questions.findings.some(q=>identity(q)===identity(f))))break;
        await progress(improve?'Improving chapter '+(chapter+1):'Fixing chapter '+(chapter+1)+' · attempt '+(attempt+1)+' of 3');
        const candidate=structuredClone(row);
        try{
          const changes=await correctChapter(candidate.content,chapter,target.paragraph,plan,
            {issues:issues.map(f=>({...f,id:identity(f)})),global:full?global():[],exceptions:row.rules??[]},write,improve,staged);
          for(const result of Object.values(candidate.checks))for(const finding of result.findings){
            if(issues.some(issue=>identity(issue)===identity(finding)))
              (finding.history??=[]).push(changes.get(identity(finding))??'Correction attempted in chapter '+(chapter+1)+'.');
          }
        }catch(error){
          if(!repairs)throw error;
          row.checks['language-'+chapter].attempts.push('Correction skipped. '+(error as Error).message);
          await save();break;
        }
        if(digest(candidate.content)===digest(row.content)){
          row.checks['language-'+chapter].attempts.push('Correction returned no changes.');
          await save();break;
        }
        if(full&&!staged)for(const c of checkList(candidate,false))if(c.key.startsWith('cards-')&&c.findings.length){
          try{replacePractice(candidate.content,Number(c.key.slice(6)));}
          catch(error){if(!(error instanceof HttpError))throw error;}
        }
        await verify(candidate,true);
        const after=open(candidate);
        const added=after.filter(f=>!before.some(b=>identity(f)===identity(b)));
        if(added.length||after.length>before.length){
          rejected=true;
          row.checks['language-'+chapter].attempts.push('Kept previous draft. Regression: '+added.map(f=>f.problem).join(' · '));
          await save();
          break;
        }
        row.content=candidate.content;row.checks=candidate.checks;
        await save(true);
        if(after.length>=before.length)break;
      }
    }
    if(full&&!staged){
      for(const round of new Set(open(row).flatMap(f=>f.round?[f.round]:[]))){
        const candidate=structuredClone(row);
        await progress('Fixing word practice '+round);
        try{replacePractice(candidate.content,round);}
        catch(error){if(error instanceof HttpError)continue;throw error;}
        await verify(candidate,true);
        const before=open(row),after=open(candidate);
        if(after.length>=before.length||after.some(f=>!before.some(b=>identity(f)===identity(b))))continue;
        row.content=candidate.content;row.checks=candidate.checks;
        await save(true);
      }
    }
    if(!repairs){
      const remaining=open(row).filter(selected).length;
      const changed=digest(original)!==digest(row.content);
      outcome=improve?(changed?'Writing improved and rechecked.':'Writing unchanged.'):
        initial===0?'No critical issues to fix.':(initial-remaining)+' of '+initial+' critical '+(initial===1?'issue':'issues')+' cleared. '+remaining+' remaining.';
      if(rejected)outcome+=' A proposed edit introduced a critical issue and was discarded.';
    }
  }
  // Only newly generated exercises may be automatically rewritten. A keep decision
  // is a read-only assessment of the existing questions and cards.
  async function repairExercises(){
    for(let attempt=0;attempt<3;attempt++){
      const failed=checkList(row,false).filter(c=>reviewStage(c.key)==='exercises'&&c.status==='Failed');
      if(!failed.length)return;
      const candidate=structuredClone(row);
      const chapters=new Set<number>(),rounds=new Set<number>();
      for(const check of failed){
        if(check.key.startsWith('answers-'))chapters.add(Number(check.key.slice(8)));
        else if(check.key==='questions'){
          for(const f of check.findings)if(f.chapter!==undefined)chapters.add(f.chapter);
        }else rounds.add(Number(check.key.split('-')[1]));
      }
      for(const index of chapters){
        const chapter=candidate.content.chapters[index];
        const feedback=failed.flatMap(c=>c.findings.filter(f=>f.chapter===index&&!f.round&&f.severity!=='warning'));
        await progress('Revising questions for chapter '+(index+1));
        const questions=await chapterQuestions(candidate.content,index,p=>write(p+'\nAvoid these previous exercise problems: '+JSON.stringify(feedback)));
        chapter.questions=[...questions,...(chapter.questions??[]).filter(q=>q.reviewRound)];
        delete candidate.checks['answers-'+index];
      }
      for(const round of rounds){
        try{replacePractice(candidate.content,round);}
        catch(error){if(error instanceof HttpError)continue;throw error;}
        delete candidate.checks['practice-'+round];
      }
      if(digest(candidate.content.chapters)===digest(row.content.chapters))return;
      await verify(candidate,true);
      const remaining=checkList(candidate,false).filter(c=>reviewStage(c.key)==='exercises'&&c.status!=='Passed');
      if(remaining.length>=failed.length||remaining.some(c=>!failed.some(old=>old.key===c.key)))return;
      row.content=candidate.content;row.checks=candidate.checks;
      await save(true);
    }
  }
  if(!target.exercises)await reviewPhase();
  if(workflow){
    const passed=(stage:string)=>checkList(row,false).filter(c=>reviewStage(c.key)===stage).every(c=>c.status==='Passed');
    if(passed('text')&&!target.exercises){
      phase='coherence';
      await reviewPhase();
    }
    if(!approved()){
      outcome=passed('text')?'Story cohesion needs attention.':'Chapter text needs attention.';
    }else{
      const existing=row.content.chapters.some(c=>c.questions?.length);
      phase='exercises';
      if(existing&&!target.exercises){
        outcome=passed('exercises')?'Text and exercises verified.':'Text approved. Choose how to handle existing exercises.';
      }else if(target.exercises==='keep'){
        await verify(row);
        outcome=passed('exercises')?'Exercises verified.':'Exercises need attention.';
      }else{
        let replacement:Story|undefined;
        try{replacement=await buildExercises(row.content,write,progress,target.bandOnly);}
        catch(error){
          if(existing)throw error;
          outcome='Exercise generation stopped. '+(error as Error).message;
        }
        if(replacement){
          row.content=replacement;
          for(const key of Object.keys(row.checks))if(reviewStage(key)==='exercises')delete row.checks[key];
          // A failed reviewer must not overwrite an existing exercise set. For
          // first generation save the work so unavailable checks can be retried.
          if(existing)await verify(row,true);
          await save(true);
          if(!existing)await verify(row);
          await repairExercises();
          outcome=passed('exercises')?'Exercises verified.':'Exercises need attention.';
        }
      }
    }
  }
  await pool.query("UPDATE catalog_jobs SET stage='completed',detail=$2,checkpoint=NULL WHERE id=$1 AND stage<>'deleted'",[job,outcome]);
}
