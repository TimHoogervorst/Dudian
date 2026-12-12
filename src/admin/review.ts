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
type Finding={history?:string[];category?:string;subject?:string;rule?:Exception;reports?:string[];round?:number;problem:string;chapter?:number;paragraph?:number;question?:number;evidence?:string;replacement?:string};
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
  return digest([f.rule?.key??f.problem,f.chapter,f.paragraph,f.question,f.round]);
}
function grouped(items:Finding[]){
  const groups=new Map<string,Finding>();
  for(const item of items){
    const id=identity(item),match=groups.get(id);
    if(!match)groups.set(id,{...item,reports:[...item.reports??[]]});
    else match.reports!.push(...item.reports??[]);
  }
  return [...groups.values()];
}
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
  const checks:{key:string;label:string;instruction:string;hash:string;status:string;findings:Finding[];attempts:string[];resolved?:Finding[];ignored?:Finding[];error?:string;input?:unknown}[]=[];
  function local(key:string,label:string,instruction:string,findings:Finding[]){
    checks.push({key,label,instruction,hash:'',status:findings.length?'Failed':'Passed',findings,attempts:[]});
  }
  function review(key:string,label:string,instruction:string,input:unknown){
    const hash=digest([instruction,input]),old=row.checks[key];
    const reports=grouped((old?.findings??[]).map(f=>({...f,rule:editorial(f),reports:[label+' · '+f.problem+' '+(f.evidence??'')]})));
    const ignored=reports.filter(f=>row.rules?.some(r=>r.key===f.rule?.key));
    const findings=reports.filter(f=>!ignored.includes(f));
    const status=!old?'Waiting':old.hash!==hash?'Outdated':old.error?'Unavailable':findings.length?'Failed':'Passed';
    checks.push({key,label,instruction,input,hash,status,findings,ignored,resolved:old?.resolved,attempts:old?.attempts??[],error:old?.error});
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
    cards?.forEach((q,question)=>{
      if(q.reviewRound&&(q.sourceChapter??chapter)>chapter)
        practice.push({chapter,question,problem:'Use a word encountered before this round.'});
      const token=s.chapters[q.sourceChapter??chapter]?.paragraphs[q.paragraph]?.[q.token];
      if(q.reviewRound&&token?.sense&&q.sense!==token.sense)
        practice.push({chapter,question,problem:'Regenerate word practice to use the corrected meaning of '+q.word+'.'});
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

  local('translations','Translations','Check every paragraph has an English translation.',translations);
  local('questions','Question structure','Check choices, keys and cited tokens.',questions);
  if(art)local('art','Artwork','Require the light and dark cover pair.',row.illustrated?[]:[{problem:'Generate both cover illustrations.'}]);
  const context={plan,outline:s.scenarioOutline,title:s.title,teaser:s.cover?.teaser,format:s.format,level:s.storyLevel,chapters:chapters.map(({translations,...chapter})=>chapter)};
  review('coherence','Story coherence','Check subject adherence, names, causal and factual continuity across chapters. '+guides[s.format?.type??'book'],context);
  s.chapters.forEach((c,i)=>{
    review('language-'+i,'Language · Chapter '+(i+1),'Check HSK vocabulary, senses, names, natural Chinese, translation accuracy, local coherence and focus. Use category level and the exact Chinese word as subject for HSK exceptions.',
      {chapter:i,level:s.storyLevel,format:s.format,focus:c.focus,names:c.names,paragraphs:c.paragraphs,translations:c.translations,plan});
    review('answers-'+i,'Answers · Chapter '+(i+1),'Verify every cited passage and answer key. Exactly one answer must follow from this chapter. Flag ambiguity, duplicate questions and unsupported options.'+
      (s.format?.type==='scenario'?' Require reading the Chinese document to decide.':''),{chapter:i,section:{
        title:c.title,situation:c.situation,paragraphs:c.paragraphs,speakers:c.speakers,names:c.names,
        questions:c.questions?.map((q,question)=>({...q,question})).filter(q=>!q.reviewRound)}});
    const cards=c.questions?.flatMap((q,question)=>q.reviewRound?[{...q,question,source:s.chapters[q.sourceChapter??i]?.paragraphs[q.paragraph]}]:[])??[];
    for(const round of new Set(cards.map(q=>q.reviewRound!))){
      const selected=cards.filter(q=>q.reviewRound===round);
      local('cards-'+round,'Card structure · Round '+round,'Check cited words and answer keys.',
        practice.filter(f=>f.chapter===i&&selected.some(q=>q.question===f.question)).map(f=>({...f,round})));
      review('practice-'+round,'Word practice '+round,'Check contextual meanings and ambiguity only. Cite the supplied question index.',
        {round,chapter:i,cards:selected});
    }
  });
  for(const c of checks)if(!c.input)c.resolved=row.checks[c.key]?.resolved;
  const seen=new Map<string,Finding>();
  // Prefer current chapter evidence when the same issue also appears in a broader review.
  const priority=(c:typeof checks[number])=>Number(c.status!=='Failed')*2+Number(c.key==='coherence');
  for(const check of [...checks].sort((a,b)=>priority(a)-priority(b))){
    check.findings=check.findings.filter(f=>{
      const prior=seen.get(identity(f));
      if(!prior){seen.set(identity(f),f);return true;}
      (prior.reports??=[]).push(...f.reports??[]);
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

type Target={action?:string;chapter?:number;paragraph?:number;question?:number;round?:number;word?:string};
type Check=ReturnType<typeof checkList>[number];
export const undoKey=(story:Story,plan:string)=>digest([story,plan]);

function record(old:Result|undefined,result:Result){
  const past=new Map(old?.resolved?.map(f=>[identity(f),f]));
  for(const finding of result.findings){
    const previous=past.get(identity(finding))??old?.findings.find(f=>identity(f)===identity(finding));
    if(previous)finding.history=[...previous.history??[],...(past.has(identity(finding))?['Reopened after verification.']:[])];
  }
  const current=new Set(result.findings.map(identity));
  result.resolved=grouped([...(old?.resolved??[]),...(old?.findings??[])]).filter(f=>!current.has(identity(f)));
  return result;
}

export async function runReview(pool:Pool,id:string,job:string,write:CandidateWriter,only?:string,repairs=0,expected?:string,target:Target={}):Promise<void>{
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
  const fixing=repairs>0||target.action==='fix',full=target.chapter===undefined&&!only;
  if(target.chapter!==undefined&&(!row.content.chapters[target.chapter]||
    target.paragraph!==undefined&&!row.content.chapters[target.chapter].paragraphs[target.paragraph]))
    throw new HttpError(400,'Unknown chapter or paragraph.');
  if(only&&!checkList(row,false).some(c=>c.input&&c.key===only))throw new HttpError(400,'Unknown reviewer.');
  if(only?.startsWith('answers-')&&target.question!==undefined){
    const q=row.content.chapters[Number(only.slice(8))]?.questions?.[target.question];
    if(!q||q.reviewRound)throw new HttpError(400,'Unknown question.');
  }
  const original=structuredClone(row.content);
  // A scoped fix must also recheck a story-level report attached to this passage.
  // A plain chapter verification never runs the story reviewer.
  const checkCoherence=fixing&&!full&&row.checks.coherence?.findings.some(f=>f.chapter===target.chapter&&
    (target.paragraph===undefined||target.paragraph===f.paragraph));
  const scope=(c:Check)=>only?c.key===only:full||checkCoherence&&c.key==='coherence'||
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
  async function verify(draft:Draft,candidate=false){
    const list=checkList(draft,false);
    for(const c of list.filter(c=>!c.input)){
      draft.checks[c.key]=record(draft.checks[c.key],{hash:'',findings:c.findings,attempts:[]});
    }
    const tasks=list.filter(c=>c.input&&scope(c)&&(candidate?c.status==='Outdated'||c.status==='Waiting':
      fixing?!['Passed','Failed'].includes(c.status):only||!full||c.status!=='Passed'));
    let unavailable=false;
    for(const c of tasks){
      await progress((candidate?'Rechecking ':'Verifying ')+c.label);
      const old=draft.checks[c.key];
      const result:Result={hash:c.hash,findings:[],attempts:[...c.attempts]};
      try{
        const input=c.input as {chapter?:number;round?:number};
        const question=only?.startsWith('answers-')?target.question:undefined;
        const answer=JSON.parse(await write(c.instruction+
          ' Report ALL independent issues. Return JSON {"findings":[{"category":"level|sense|translation|language|coherence|answer|ambiguity","subject":"specific word or disputed claim","problem":"reason","chapter":0,"paragraph":0,"question":0,"evidence":"quote","replacement":"complete corrected Chinese paragraph"}]}. Use stable category and precise subject for matching issues. Use supplied zero-based indices, omit irrelevant fields. Only supply replacement for text problems. Return an empty findings array if valid. Respect story exceptions only for the same issue and subject.'+
          (question===undefined?'':' Only assess question '+question+'.')+'\n'+JSON.stringify({...input,exceptions:draft.rules??[]})));
        if(!Array.isArray(answer?.findings)||answer.findings.some((f:Finding)=>typeof f?.problem!=='string'||!f.problem.trim()||
          [f.chapter,f.paragraph,f.question].some(n=>n!=null&&(!Number.isInteger(n)||n<0))||
          [f.subject,f.category,f.replacement,f.evidence].some(t=>t!=null&&typeof t!=='string')))throw Error('Invalid review response.');
        result.findings=answer.findings.map((f:Finding)=>{
          const item:Finding={problem:f.problem,category:f.category,subject:f.subject,evidence:f.evidence,replacement:f.replacement,
            chapter:input.chapter??f.chapter,paragraph:f.paragraph,question:question??f.question,round:input.round};
          item.rule=editorial(item);
          return item;
        });
        if(question!==undefined){
          result.findings.push(...(old?.findings??[]).filter(f=>f.question!==question));
          if(old?.hash!==c.hash||old.error)result.hash='';
        }
      }catch(error){result.error=(error as Error).message;result.findings=old?.findings??[];unavailable=true;}
      result.attempts.push(result.error||result.findings.map(f=>f.problem).join(' · ')||'Passed');
      draft.checks[c.key]=record(old,result);
    }
    if(!candidate)await save();
    if(unavailable)throw Error('Some reviewers were unavailable. Retry the incomplete checks.');
  }
  if(target.action==='regenerate-practice'&&target.round){
    replacePractice(row.content,target.round,target.question,target.word);
    await save(true);
  }
  await verify(row);
  if(fixing){
    const open=(draft:Draft)=>checkList(draft,false).filter(c=>!c.input||scope(c)).flatMap(c=>c.findings);
    const global=()=>checkList(row,false).find(c=>c.key==='coherence')!.findings;
    const chapters=target.chapter===undefined?[...row.content.chapters.keys()]:[target.chapter];
    const priority=new Set(global().map(f=>f.chapter??0));
    if(full)chapters.sort((a,b)=>Number(priority.has(b))-Number(priority.has(a)));
    for(const chapter of chapters){
      let regressions:unknown;
      for(let attempt=0;attempt<Math.max(1,repairs);attempt++){
        const before=open(row);
        const issues=before.filter(f=>!f.round&&(f.chapter??0)===chapter&&
          (target.paragraph===undefined||f.paragraph===target.paragraph&&f.question===undefined));
        if(!issues.length)break;
        // A missing question set needs generation, not a patch to an existing question.
        if(!row.content.chapters[chapter].questions?.some(q=>!q.reviewRound)&&
          issues.every(f=>row.checks.questions.findings.some(q=>identity(q)===identity(f))))break;
        await progress('Fixing chapter '+(chapter+1));
        const candidate=structuredClone(row);
        try{
          await correctChapter(candidate.content,chapter,target.paragraph,plan,
            {issues,global:full?global():[],exceptions:row.rules??[],regressions},write);
        }catch(error){
          if(!repairs)throw error;
          row.checks['language-'+chapter].attempts.push('Correction skipped. '+(error as Error).message);
          await save();break;
        }
        if(digest(candidate.content)===digest(row.content)){
          row.checks['language-'+chapter].attempts.push('Correction returned no changes.');
          await save();break;
        }
        for(const result of Object.values(candidate.checks))for(const finding of result.findings){
          if(issues.some(issue=>identity(issue)===identity(finding)))
            (finding.history??=[]).push('Correction attempted in chapter '+(chapter+1)+'.');
        }
        if(full)for(const c of checkList(candidate,false))if(c.key.startsWith('cards-')&&c.findings.length){
          try{replacePractice(candidate.content,Number(c.key.slice(6)));}
          catch(error){if(!(error instanceof HttpError))throw error;}
        }
        await verify(candidate,true);
        const after=open(candidate);
        const added=after.filter(f=>!before.some(b=>identity(f)===identity(b)));
        if(after.length>before.length||added.some(f=>!f.rule)){
          regressions=added;
          row.checks['language-'+chapter].attempts.push('Kept previous draft. Regression: '+added.map(f=>f.problem).join(' · '));
          await save();
          if(attempt>0)break;
          continue;
        }
        row.content=candidate.content;row.checks=candidate.checks;
        await save(true);
        if(after.length>=before.length)break;
      }
    }
    if(full){
      for(const round of new Set(open(row).flatMap(f=>f.round?[f.round]:[]))){
        const candidate=structuredClone(row);
        await progress('Fixing word practice '+round);
        try{replacePractice(candidate.content,round);}
        catch(error){if(error instanceof HttpError)continue;throw error;}
        await verify(candidate,true);
        const before=open(row),after=open(candidate);
        if(after.length>=before.length||after.some(f=>!f.rule&&!before.some(b=>identity(f)===identity(b))))continue;
        row.content=candidate.content;row.checks=candidate.checks;
        await save(true);
      }
    }
  }
  await pool.query("UPDATE catalog_jobs SET stage='completed',detail=NULL,checkpoint=NULL WHERE id=$1 AND stage<>'deleted'",[job]);
}
