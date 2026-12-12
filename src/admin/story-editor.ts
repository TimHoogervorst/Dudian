import {ensureDraft,loadVersion} from './versions.ts';
import {createHash,randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {HttpError,type Story,type Token} from '../store.ts';
import {transaction} from '../postgres/database.ts';
import {catalog} from '../catalog.ts';
import {dictionaryTokens} from '../cover-text.ts';
import {resolveStorySenses} from '../story-senses.ts';
import {storyVocabulary} from '../story-levels.ts';
import {isTranslation} from '../paragraph-translation.ts';
import type {CandidateWriter} from '../story-generation.ts';
import {generateQuestions} from '../quiz-generation.ts';
import {wordReviewCards} from '../word-review.ts';
import {teaSenses} from '../word-actions.ts';
import {coverTemplate} from '../cover-template.ts';

const paragraph=(tokens:Token[])=>tokens.map(t=>t.text).join('');
interface EditorDraft {
  revision?:string;plan?:string;questions?:Record<string,{prompt:{en:string;zh:string};choices:{en:string;zh:string}[];correct:number;paragraph:number;token:number}>;
  edition:string;title:string;teaser:string;focus:string[];
  chapters:{title:string;paragraphs:{text:string;english:string;translate:boolean}[]}[];
  review?:Record<string,'keep'|'revise'>;
  resolutions?:Record<string,boolean>;
  anchors?:Record<string,{chapter:number;first:number;last:number;start:number;end:number}|null>;
}
export const edition=(story:Story)=>createHash('sha256').update(JSON.stringify(story)).digest('hex');
function check(value:unknown,message:string):asserts value{
  if(!value)throw new HttpError(400,message);
}
function wording(value:unknown,max=12000):string{
  check(typeof value==='string' && value.trim() && value.length<=max,'Enter text within the allowed length.');
  return value;
}
async function answer(write:CandidateWriter,instructions:string,context:unknown){
  const response=await write(instructions+'\n'+JSON.stringify(context));
  try{return JSON.parse(response);}catch{throw Error('The model returned an unreadable response. Retry the request.');}
}
export async function editorStory(pool:Pool,id:string){
  return (await loadVersion(pool,id)).story;
}
export async function queueEditorJob(pool:Pool,id:string,action:string,input:any){
  if(action==='check-edits'&&input?.plan!==undefined){
    return transaction(pool,async db=>{
      await ensureDraft(db,id,input.version,input.replace===true);
      const {story}=await loadVersion(db,id);
      if(edition(story)!==input.edition)throw new HttpError(409,'This draft changed. Reopen it before saving.');
      const prepared=await prepare(story,input,changedChapters(story,input),async()=>{throw Error('Save cannot request AI work.');},async()=>{});
      return saveDraft(db,id,prepared);
    });
  }
  if(action==='check-edits')await transaction(pool,db=>ensureDraft(db,id));
  const story=(await loadVersion(pool,id,input?.version)).story;
  if(input?.edition!==edition(story))throw new HttpError(409,'This story changed in another session. Reopen it before saving.');
  const changed=changedChapters(story,input);
  if(action==='check-edits'&&!changed.some(c=>c.length)&&(story.cover?.teaser??'')===input.teaser){
    const prepared=await prepare(story,input,changed,async()=>{throw Error('Unexpected generation request.');},async()=>{});
    return transaction(pool,db=>saveDraft(db,id,prepared));
  }
  const job=randomUUID();
  await pool.query('INSERT INTO catalog_jobs(id,story_id,request,checkpoint) VALUES($1,$2,$3,$4)',
    [job,id,JSON.stringify({action,title:story.title}),JSON.stringify({input})]);
  return {id:job};
}
function evidence(story:Story,t:Token){
  return !t.cast && (t.entry || (story.id==='tea-shop' && teaSenses[t.text]?t.text:''));
}
export function focusWords(story:Story){
  return story.chapters.map(c=>[...new Set(c.paragraphs.flat().flatMap(t=>evidence(story,t)?[t.text]:[]))]);
}
async function tokensFor(story:Story,text:string,english:string,write:CandidateWriter,available:string){
  check(/\p{Script=Han}/u.test(text),'Enter a Chinese passage.');
  const tokens=dictionaryTokens(story,text);
  for(const t of tokens){
    if(t.cast)continue;
    check(t.entry || /^[\p{P}\p{Z}\d]+$/u.test(t.text),'No dictionary entry for '+t.text+'.');
    if(t.entry)for(const char of t.entry)check(available.includes(char),'Character '+char+' is outside this chapter’s vocabulary.');
  }
  const forms=tokens.map(t=>t.entry?t.text:t.cast?t.text+'@name':t.text);
  await resolveStorySenses({chapters:[{paragraphs:[[forms]],translations:[english]}]},
    {available,passed:6,familiar:'',beginner:false},write,true);
  return tokens.map((t,i)=>{
    if(!t.entry)return t;
    const value:unknown=forms[i];
    if(typeof value!=='string'){
      const senses=catalog.get('word',t.text)!.senses;
      const sense=catalog.studySense(t.text)??senses[0];
      return {text:t.text,entry:t.text,sentence:t.sentence,generalMeaning:true,meaning:sense.meaning,
        pinyin:senses.every(s=>s.pinyin===senses[0].pinyin)?senses[0].pinyin:undefined};
    }
    const sense=catalog.get('word',t.text)?.senses[Number(value.split(':')[1])-1];
    check(sense,'Choose a word with a verifiable dictionary meaning for '+t.text+'.');
    return {text:t.text,entry:t.text,sentence:t.sentence,sense:sense.id,pinyin:sense.pinyin,meaning:sense.meaning};
  });
}
function changedChapters(story:Story,input:any){
  check(Array.isArray(input.chapters)&&input.chapters.length===story.chapters.length,'Keep the existing chapters.');
  return story.chapters.map((c,i)=>{
    const edit=input.chapters[i];
    check(Array.isArray(edit?.paragraphs)&&edit.paragraphs.length===c.paragraphs.length,'Keep the existing paragraphs.');
    return c.paragraphs.flatMap((p,j)=>wording(edit.paragraphs[j]?.text)!==paragraph(p)?[j]:[]);
  });
}
export async function runEditorJob(pool:Pool,id:string,storyId:string,action:string,write:CandidateWriter){
  const {input}=(await pool.query('SELECT checkpoint FROM catalog_jobs WHERE id=$1',[id])).rows[0].checkpoint;
  const story=(await loadVersion(pool,storyId,input.version)).story;
  check(edition(story)===input.edition,'This story changed. Reopen it to get the current edition.');
  const progress=async(stage:string,detail:string)=>{await pool.query("UPDATE catalog_jobs SET stage=$2,detail=$3 WHERE id=$1 AND stage<>'deleted'",[id,stage,detail]);};
  let result;
  const changed=changedChapters(story,input);
  if(action==='revise-passage'){
    const {chapter,first,last,start,end}=input.selection??{};
    const paragraphs=input.chapters[chapter]?.paragraphs;
    check([chapter,first,last,start,end].every(Number.isSafeInteger)&&paragraphs?.[first]&&paragraphs[last]&&last>=first&&
      start>=0&&start<paragraphs[first].text.length&&end>0&&end<=paragraphs[last].text.length&&(first!==last||end>start),'Select a passage to revise.');
    const lines:string[]=paragraphs.slice(first,last+1).map((p:any,i:number)=>p.text.slice(i===0?start:0,i===last-first?end:undefined));
    await progress('revising','Chapter '+(chapter+1)+', paragraph '+(first+1));
    result=await answer(write,'Revise only the selected Chinese passage according to the feedback. Keep the same paragraph boundaries, story level, vocabulary, names, focus and surrounding plot. Return JSON {replacements:[one Chinese replacement per selected line],translations:[one English translation of each FULL resulting paragraph]}.',
      {title:input.title,plan:input.plan,teaser:input.teaser,format:story.format,level:story.storyLevel,difficulty:story.difficulty,
        focus:input.focus,chapter,chapters:input.chapters,selection:input.selection,selected:lines,
        chapterContext:story.chapters.map(({focus,names,speakers,situation,sections})=>({focus,names,speakers,situation,sections})),
        familiarCharacters:story.storyLevel===undefined?undefined:storyVocabulary(story.storyLevel)?.available,
        feedback:wording(input.instructions,4000)});
    check(Array.isArray(result?.replacements)&&result.replacements.length===lines.length&&result.replacements.every((s:unknown)=>typeof s==='string'&&s.trim()&&!/[\r\n]/.test(s))&&
      Array.isArray(result.translations)&&result.translations.length===lines.length&&result.translations.every(isTranslation),'The revision needs one replacement and translation per paragraph.');
  }else{
    result=await prepare(story,input,changed,write,progress);
  }
  await pool.query("UPDATE catalog_jobs SET stage='completed',detail=NULL,checkpoint=$2 WHERE id=$1 AND stage<>'deleted'",[id,JSON.stringify({result})]);
}

async function prepare(story:Story,input:EditorDraft,changed:number[][],write:CandidateWriter,progress:(stage:string,detail:string)=>Promise<void>){
  const original=structuredClone(story);
  story.title=wording(input.title,250);
  const oldFocus=new Set([...(story.preview?.characters??[]).map(c=>c.text),...story.chapters.flatMap(c=>c.focus??[]).filter(f=>[...f].length===1)]);
  check(Array.isArray(input.focus)&&input.focus.every((c:unknown)=>typeof c==='string'&&/^\p{Script=Han}$/u.test(c)),'Choose valid focus characters.');
  const focus:string[]=[...new Set<string>(input.focus)];
  const vocabulary=story.storyLevel===undefined?undefined:storyVocabulary(story.storyLevel);
  const familiar=vocabulary?.available??'';
  const historical=story.chapters.flatMap(c=>c.paragraphs.flat().map(t=>t.text)).join('');
  let available=familiar+(vocabulary?'':historical)+focus.join('');
  for(const [i,c] of story.chapters.entries()){
    const section=input.chapters[i];
    c.title=wording(section.title,250);
    available+=original.chapters[i].paragraphs.flat().map(t=>t.text).join('');
    for(const j of c.paragraphs.keys()){
      const edit=section.paragraphs[j],location='Chapter '+(i+1)+', paragraph '+(j+1);
      try{
        const differs=changed[i].includes(j);
        let english=edit.english;
        if(differs && edit.translate && input.plan!==undefined){
          (c.translations??=c.paragraphs.map(()=>null))[j]=null;
        }else if(differs && edit.translate){
          await progress('translating',location);
          english=await answer(write,'Translate the indicated full paragraph into natural English. Return a JSON string.',{paragraph:j,chapter:section.paragraphs.map(v=>v.text)});
        }
        if(!(differs&&edit.translate&&input.plan!==undefined)&&(differs||english!==(c.translations?.[j]??''))){
          check(isTranslation(english),'Enter a complete English translation.');
          (c.translations??=c.paragraphs.map(()=>null))[j]=english.trim();
        }
        if(differs){
          await progress('checking',location);
          c.paragraphs[j]=input.plan!==undefined?dictionaryTokens(original,edit.text):await tokensFor(original,edit.text,english,write,available);
          const tokens=c.paragraphs[j],baby=story.format?.type==='book'&&story.format.stage==='Baby book';
          check(tokens.filter(t=>t.entry||t.cast).length<=(baby?12:60),baby?'Use at most 12 words per page.':'Use at most 60 words per paragraph.');
          if(baby)check(tokens.every(t=>!t.sentence),'Use one sentence per page.');
        }
      }catch(e){throw Error(location+' — '+(e as Error).message);}
    }
    if(changed[i].length)check(c.paragraphs.flat().filter(t=>t.generalMeaning).length<=1,'Chapter '+(i+1)+' has more than one word without a contextual meaning.');
  }
  if(input.teaser!==(story.cover?.teaser??'')){
    const teaser=wording(input.teaser);
    story.cover??={...coverTemplate(story),teaser};
    story.cover.teaser=teaser;
    await progress('checking','Introduction');
    story.cover.tokens=input.plan!==undefined?dictionaryTokens(story,teaser):await tokensFor(story,story.cover.teaser,'',write,available);
    check(!story.cover.tokens.some(t=>t.generalMeaning),'Introduction needs a precise meaning for every word.');
  }
  const words=focusWords(story);
  const focusChanged=focus.length!==oldFocus.size||focus.some(c=>!oldFocus.has(c));
  if(focusChanged||changed.some(c=>c.length)){
    for(const [i,chapter] of story.chapters.entries()){
      const assigned=chapter.focus??[];
      for(const char of assigned)if(input.plan===undefined&&changed[i].length && focus.includes(char))
        check(words[i].some(w=>w.includes(char)),'Chapter '+(i+1)+' needs '+char+'. Restore it or remove it from Character focus.');
      if(focusChanged)chapter.focus=[...assigned.filter(c=>[...c].length!==1||focus.includes(c)),...focus.filter(c=>!oldFocus.has(c)&&words[i].some(w=>w.includes(c)))];
    }
    for(const char of focus)if(input.plan===undefined&&(!oldFocus.has(char)||changed.some(c=>c.length)))
      check(words.some(list=>list.some(w=>w.includes(char))),'Character focus needs '+char+' in an eligible chapter word.');
    if(focusChanged){
      const preview=story.preview??={characters:[],review:[]};
      preview.characters=focus.map(text=>{
        const old=preview.characters.find(c=>c.text===text);
        const sense=catalog.studySense(text);
        return {...(old??{text,pinyin:sense?.pinyin,meaning:sense?.meaning}),example:words.flat().find(w=>w.includes(text))};
      });
      story.reviewTeachingCharacters=focus;
    }
  }
  const replaced:{chapter:number;question:number}[]=[];
  for(const [i,c] of story.chapters.entries()){
    const questions=c.questions??[];
    const checks=questions.filter(q=>!q.reviewRound);
    const redo=changed[i].length && checks.length && input.review?.['chapter-'+i]==='revise';
    if(redo)await progress('questions','Chapter '+(i+1));
    const fresh=redo?await generateQuestions(c,{difficulty:story.difficulty??'easy',storyLevel:story.storyLevel,newCharacters:focus,newWords:[],reviewWords:[]},
      [...new Set([...words.flat(),...c.names??[],...checks.flatMap(q=>[q.prompt,...q.choices].flatMap(p=>p.words??[]))])],write,undefined,checks.length):[];
    if(input.plan===undefined&&changed[i].length&&checks.length)check(['keep','revise'].includes(input.review?.['chapter-'+i]??''),'Review questions in chapter '+(i+1)+'.');
    for(const [k,q] of questions.entries()){
      const source=q.sourceChapter??i;
      if(!q.reviewRound && redo){questions[k]=fresh.shift()!;replaced.push({chapter:i,question:k});continue;}
      if(!changed[source]?.includes(q.paragraph))continue;
      const tokens=story.chapters[source].paragraphs[q.paragraph];
      if(q.reviewRound){
        const decision=input.review?.['card-'+i+'-'+k];
        if(input.plan===undefined)check(['keep','revise'].includes(decision??''),'Review word practice in chapter '+(i+1)+'.');
        if(decision==='revise'){
          const t=tokens.find(t=>t.entry===q.word && t.sense&&!t.generalMeaning)??tokens.find(t=>t.entry&&t.sense&&!t.generalMeaning);
          check(t?.entry,'Chapter '+(source+1)+' needs a dictionary word for practice.');
          questions[k]=wordReviewCards(story.chapters,i,[t.entry],q.reviewRound,{chapter:source,paragraph:q.paragraph})[0];
          replaced.push({chapter:i,question:k});continue;
        }
      }
      const matching=(t:Token)=>t.text===q.word&&!t.generalMeaning&&(t.sense===q.sense||(story.id==='tea-shop'&&!t.sense&&teaSenses[t.text]===q.sense));
      const old=original.chapters[source].paragraphs[q.paragraph];
      const ordinal=old.slice(0,q.token).filter(matching).length;
      const match=tokens.map((t,index)=>matching(t)?index:-1).filter(n=>n>=0)[ordinal];
      if(match===undefined&&input.plan!==undefined)continue;
      check(match!==undefined,'Chapter '+(i+1)+' needs revised '+(q.reviewRound?'word practice':'questions')+' because the evidence for '+q.word+' changed.');
      q.token=match;
    }
  }
  if(replaced.some(x=>!story.chapters[x.chapter].questions![x.question].reviewRound))story.questionVersion=randomUUID();
  if(replaced.some(x=>story.chapters[x.chapter].questions![x.question].reviewRound)){
    story.reviewVersion=randomUUID();
    const practice=new Map<string,Token>();
    for(const [i,c] of story.chapters.entries())for(const q of c.questions??[]){
      if(q.reviewRound){
        const t=story.chapters[q.sourceChapter??i]?.paragraphs[q.paragraph]?.[q.token];
        if(t)practice.set(t.text,t);
      }
    }
    if(story.preview)story.preview.wordReview=[...practice.values()].map(({text,meaning,pinyin})=>({text,meaning,pinyin}));
  }
  for(const [key,edit] of Object.entries(input.questions??{})){
    const [i,k]=key.split('-').map(Number),c=story.chapters[i],q=c?.questions?.[k];
    const t=c?.paragraphs[edit.paragraph]?.[edit.token];
    check(q&&!q.reviewRound&&t&&Number.isInteger(edit.correct)&&q.choices[edit.correct]&&edit.choices.length===q.choices.length,'Choose a valid question, answer and evidence.');
    const part=(v:{zh:string;en:string})=>{
      const zh=v.zh?wording(v.zh):'';
      return {zh,en:wording(v.en),words:dictionaryTokens(story,zh).map(t=>t.text)};
    };
    q.prompt=part(edit.prompt);q.choices=edit.choices.map(part);q.correct=edit.correct;
    q.paragraph=edit.paragraph;q.token=edit.token;q.word=t.entry??t.text;q.sense=t.sense??teaSenses[t.text]??'';
    q.characters=focus.filter(char=>q.word.includes(char));
    story.questionVersion=randomUUID();
  }
  if(input.plan!==undefined)check(typeof input.plan==='string'&&input.plan.length<40000,'Invalid story plan.');
  return {story,revision:input.revision,plan:input.plan,edition:input.edition,resolutions:input.resolutions??{},anchors:input.anchors??{},replaced};
}
export async function commitEditor(pool:Pool,id:string,job:string){
  return transaction(pool,async db=>{
    const row=(await db.query("SELECT checkpoint FROM catalog_jobs WHERE id=$1 AND story_id=$2 AND stage='completed' AND request->>'action'='check-edits' FOR UPDATE",[job,id])).rows[0];
    const prepared=row?.checkpoint?.result;
    if(!prepared)throw new HttpError(409,'Save has expired. Check the draft again.');
    const result=await saveDraft(db,id,prepared);
    await db.query('UPDATE catalog_jobs SET checkpoint=NULL WHERE id=$1',[job]);
    return result;
  });
}
async function saveDraft(db:PoolClient,id:string,prepared:Awaited<ReturnType<typeof prepare>>){
  await db.query('SELECT pg_advisory_xact_lock(128015,hashtext($1))',[id]);
  const row=(await db.query('SELECT content,revision FROM story_drafts WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!row||edition(row.content)!==prepared.edition||prepared.revision&&row.revision!==prepared.revision)
    throw new HttpError(409,'The story changed. Reopen it before saving.');
  await db.query('UPDATE story_drafts SET content=$2,plan=coalesce($3::jsonb,plan) WHERE id=$1',
    [id,JSON.stringify(prepared.story),prepared.plan===undefined?null:JSON.stringify(prepared.plan)]);
  for(const [report,anchor] of Object.entries(prepared.anchors)){
    await db.query("UPDATE reader_feedback SET context=jsonb_set(context,'{editorAnchor}',$3::jsonb) WHERE story_id=$1 AND id=$2",[id,report,JSON.stringify(anchor)]);
  }
  for(const [report,resolved] of Object.entries(prepared.resolutions)){
    check(typeof resolved==='boolean','Choose a valid feedback status.');
    await db.query('UPDATE reader_feedback SET resolved=$3 WHERE story_id=$1 AND id=$2',[id,report,resolved]);
  }
  return {saved:true};
}
