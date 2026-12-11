import {generateText} from '../provider.ts';
import {generateQuestions} from '../quiz-generation.ts';
import {storyDifficulty} from '../story-difficulty.ts';
import {catalogBackground} from './jobs.ts';
import {isTranslation,untranslated} from '../paragraph-translation.ts';
import {randomUUID,createHash} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {catalog} from '../catalog.ts';
import {transaction} from '../postgres/database.ts';
import {HttpError,type Story,type Token} from '../store.ts';
import {catalogWordReviews,wordReviewCards} from '../word-review.ts';
import {teaSenses} from '../word-actions.ts';
import {storyVocabulary} from '../story-levels.ts';

type Cards=NonNullable<Story['chapters'][number]['questions']>;
async function chapterWork(pool:Pool,jobId:string|undefined,story:Story){
  const source=createHash('sha256').update(JSON.stringify(story)).digest('hex');
  const saved=jobId?(await pool.query('SELECT checkpoint FROM catalog_jobs WHERE id=$1',[jobId])).rows[0]?.checkpoint:null;
  const chapters:Cards[]=saved?.source===source?saved.chapters:[];
  return async(index:number,stage:string,generate:()=>Promise<Cards>|Cards)=>{
    if(chapters[index])return chapters[index];
    if(jobId)await pool.query('UPDATE catalog_jobs SET stage=$2,detail=$3 WHERE id=$1 AND stage<>\'deleted\'',
      [jobId,stage,'Chapter '+(index+1)+' of '+story.chapters.length]);
    chapters[index]=await generate();
    if(jobId)await pool.query('UPDATE catalog_jobs SET checkpoint=$2 WHERE id=$1 AND stage<>\'deleted\'',[jobId,JSON.stringify({source,chapters})]);
    return chapters[index];
  };
}
async function finishAction(db:PoolClient,jobId?:string){
  if(jobId)await db.query("UPDATE catalog_jobs SET stage='completed',detail=NULL,checkpoint=NULL WHERE id=$1",[jobId]);
}

export async function regeneratePractice(pool:Pool,id:string,jobId?:string){
  const row=(await pool.query('SELECT content FROM stories WHERE id=$1',[id])).rows[0];
  if(!row)throw new HttpError(404,'Story not found.');
  const story:Story=row.content;
  const original=JSON.stringify(story);
  const work=await chapterWork(pool,jobId,story);
  const removed:{chapter:number,first:number}[]=[];
  const request=(await pool.query("SELECT request FROM catalog_jobs WHERE story_id=$1 AND NOT (request ? 'action') LIMIT 1",[id])).rows[0]?.request;
  const savedFocus=[...new Set([...(story.preview?.characters??[]).map(c=>c.text),
    ...story.chapters.flatMap(c=>c.focus??[]).filter(c=>[...c].length===1)])];
  const teaching:string[]=story.reviewTeachingCharacters??request?.plannedCharacters??
    (savedFocus.length?savedFocus:request?.characters??(request?.character?[request.character]:[]));
  const tokens=story.chapters.flatMap(c=>c.paragraphs.flat());
  // The bundled reading predates inline dictionary IDs.
  if(id==='tea-shop')for(const t of tokens){
    if(teaSenses[t.text] && !t.entry){t.entry=t.text;t.sense=teaSenses[t.text];}
  }
  const band=story.targetBand??(story.storyLevel===undefined?undefined:storyVocabulary(story.storyLevel)?.band)
    ??Math.max(1,...tokens.flatMap(t=>[...(t.entry??'')].map(c=>catalog.characterLevel(c)??0)));
  const rounds=catalogWordReviews({difficulty:story.difficulty??'easy',chapterCount:story.chapters.length,
    newCharacters:teaching,storyLevel:story.storyLevel,hskLimit:band},story.chapters);
  const practiced=new Map<string,Token>();
  for(const [chapter,section] of story.chapters.entries()){
    const previous=section.questions??[];
    const first=previous.findIndex(q=>q.reviewRound);
    if(first>=0)removed.push({chapter,first});
    const questions=previous.filter(q=>!q.reviewRound);
    const round=rounds.findIndex(r=>r.chapter===chapter);
    if(round>=0){
      for(const card of await work(chapter,'word practice',()=>wordReviewCards(story.chapters,chapter,rounds[round].words,round+1))){
        questions.push(card);
        practiced.set(card.word,story.chapters[card.sourceChapter!].paragraphs[card.paragraph][card.token]);
      }
    }
    if(section.questions||questions.length)section.questions=questions;
  }
  // A supporting review word does not expand the catalog's planned teaching budget.
  const focus=new Set(story.reviewTeachingCharacters!==undefined||teaching.length||request?.focusCount===0?teaching:
    [...practiced.keys()].flatMap(w=>[...w].filter(c=>catalog.characterLevel(c)===band)));
  const evidence=new Map<string,Token>();
  for(const c of story.chapters){
    const found=new Set<string>();
    for(const t of c.paragraphs.flat())for(const char of t.entry??''){
      if(focus.has(char)){found.add(char);if(!evidence.has(char))evidence.set(char,t);}
    }
    c.focus=[...found];
  }
  story.preview={...story.preview,review:story.preview?.review??[],characters:[...evidence].map(([text,t])=>{
    const old=story.preview?.characters.find(c=>c.text===text);
    const sense=catalog.studySense(text);
    return {...(old??{text,pinyin:sense?.pinyin,meaning:sense?.meaning}),example:t.text};
  }),wordReview:[...practiced.values()].map(({text,pinyin,meaning})=>({text,pinyin,meaning}))};
  story.reviewTeachingCharacters=teaching;
  story.reviewVersion=randomUUID();
  return transaction(pool,async db=>{
    await db.query('SELECT pg_advisory_xact_lock(128015,hashtext($1))',[id]);
    const updated=await db.query('UPDATE stories SET content=$2 WHERE id=$1 AND content=$3::jsonb',[id,JSON.stringify(story),original]);
    if(!updated.rowCount)throw new HttpError(409,'The story changed. Retry with the current story.');
    for(const {chapter,first} of removed)await db.query('DELETE FROM quiz_attempts WHERE story_id=$1 AND chapter=$2 AND question >= $3',[id,chapter,first]);
    await finishAction(db,jobId);
    return {cards:rounds.reduce((n,r)=>n+r.words.length,0),focus:[...evidence.keys()]};
  });
}

export async function regenerateQuestions(pool:Pool,id:string,write=generateText,jobId?:string){
  const row=(await pool.query('SELECT content FROM stories WHERE id=$1',[id])).rows[0];
  if(!row)throw new HttpError(404,'Story not found.');
  const story:Story=row.content;
  const original=JSON.stringify(story);
  const plan={difficulty:story.difficulty??'easy' as const,storyLevel:story.storyLevel,
    newCharacters:story.preview?.characters.map(c=>c.text)??[],reviewCharacters:story.preview?.reviewCharacters,
    newWords:story.preview?.words?.map(w=>w.text)??[],reviewWords:story.preview?.review.map(w=>w.text)??[],
    compound:story.preview?.compound?.text};
  let total=0;
  const counts:{oldCount:number;count:number}[]=[];
  const work=await chapterWork(pool,jobId,story);
  for(const [index,chapter] of story.chapters.entries()){
    const previous=chapter.questions??[];
    const reviews=previous.filter(q=>q.reviewRound);
    const oldCount=previous.length-reviews.length;
    const count=oldCount||(story.storyLevel===0?1:storyDifficulty[plan.difficulty].questions);
    // The bundled story stores its vocabulary senses separately from its passage tokens.
    const source=id==='tea-shop'?{...chapter,paragraphs:chapter.paragraphs.map(p=>p.map(t=>
      !t.entry && teaSenses[t.text]?{...t,entry:t.text,sense:teaSenses[t.text]}:t))}:chapter;
    const tokens=source.paragraphs.flat();
    const allowed=new Set([...catalogBackground,...chapter.names??[],...tokens.flatMap(t=>t.cast?[t.text]:t.entry?[t.entry]:[]),
      ...previous.filter(q=>!q.reviewRound).flatMap(q=>[q.prompt,...q.choices].flatMap(part=>part.words??[]))]);
    const questions=await work(index,'questions',()=>generateQuestions(source,plan,[...allowed],write,undefined,count));
    chapter.questions=[...questions,...reviews];
    counts.push({oldCount,count});
    total+=count;
  }
  story.questionVersion=randomUUID();
  if(counts.some(({oldCount,count})=>oldCount!==count))story.reviewVersion=randomUUID();
  await transaction(pool,async db=>{
    await db.query('SELECT pg_advisory_xact_lock(128015,hashtext($1))',[id]);
    const updated=await db.query('UPDATE stories SET content=$2 WHERE id=$1 AND content=$3::jsonb',[id,JSON.stringify(story),original]);
    if(!updated.rowCount)throw new HttpError(409,'The story changed while questions were being generated. Retry with the current story.');
    // Preserve completed learners' original quiz accuracy before replacing indexed answers.
    await db.query(`UPDATE story_completions c SET quiz_result=(
      SELECT jsonb_build_object('total',count(*),'correct',count(*) FILTER (WHERE a.choice=(q.value->>'correct')::int))
      FROM quiz_attempts a CROSS JOIN LATERAL
        (SELECT ($2::jsonb->'chapters'->a.chapter->'questions'->a.question) AS value) q
      WHERE a.story_id=c.story_id AND a.account_id=c.account_id AND a.choice IS NOT NULL
        AND q.value IS NOT NULL AND q.value->>'reviewRound' IS NULL
    ) WHERE c.story_id=$1 AND c.quiz_result IS NULL`,[id,original]);
    for(const [chapter,{oldCount,count}] of counts.entries()){
      await db.query('DELETE FROM quiz_attempts WHERE story_id=$1 AND chapter=$2 AND question<$3',[id,chapter,oldCount]);
      if(oldCount!==count){
        await db.query(`WITH moved AS (DELETE FROM quiz_attempts WHERE story_id=$1 AND chapter=$2 RETURNING *)
          INSERT INTO quiz_attempts(account_id,story_id,chapter,question,english,choice)
          SELECT account_id,story_id,chapter,question+$3,english,choice FROM moved`,[id,chapter,count-oldCount]);
      }
    }
    await finishAction(db,jobId);
  });
  return {questions:total};
}

export async function deleteCatalogStory(pool:Pool,id:string){
  await transaction(pool,async db=>{
    await db.query("SELECT pg_advisory_xact_lock(128015,hashtext($1))",[id]);
    if(!(await db.query('SELECT id FROM stories WHERE id=$1 FOR UPDATE',[id])).rowCount)throw new HttpError(404,'Story not found.');
    for(const table of ['positions','hidden_stories','opened_stories','story_completions','chapter_completions',
      'pending_story_points','story_awards','story_character_points','story_ratings','quiz_attempts','reading_advances',
      'reading_intervals','word_actions']){
      await db.query('DELETE FROM '+table+' WHERE story_id=$1',[id]);
    }
    await db.query('DELETE FROM story_art WHERE id=$1',[id]);
    await db.query('DELETE FROM story_levels WHERE id=$1',[id]);
    await db.query("UPDATE catalog_jobs SET stage='deleted',story_id=NULL,detail=NULL,pending_light=NULL,checkpoint=NULL WHERE story_id=$1",[id]);
    await db.query('DELETE FROM generation_job WHERE "storyId"=$1',[id]);
    await db.query('DELETE FROM stories WHERE id=$1',[id]);
  });
}

export async function fillTranslations(pool:Pool,id:string,write=generateText){
  const row=(await pool.query('SELECT content FROM stories WHERE id=$1',[id])).rows[0];
  if(!row)throw new HttpError(404,'Story not found.');
  let filled=0;
  const story:Story=row.content;
  for(const [index,chapter] of story.chapters.entries()){
    const missing=untranslated(chapter);
    if(!missing.length)continue;
    const paragraphs=chapter.paragraphs.map(tokens=>tokens.map(t=>t.text).join(''));
    const raw=await write(JSON.stringify({title:chapter.title,paragraphs,missing}),
      'Translate the paragraphs at the given zero-based missing indices into natural English, in that order. Use the chapter for context. Return a JSON array of translation strings.');
    let english;
    try{english=JSON.parse(raw);}catch{throw new HttpError(502,'The translation response was unreadable. Retry this story.');}
    if(!Array.isArray(english)||english.length!==missing.length||!english.every(isTranslation))
      throw new HttpError(502,'The chapter needs one English translation per missing paragraph. Retry this story.');
    filled+=await transaction(pool,async db=>{
      const latest=(await db.query('SELECT content FROM stories WHERE id=$1 FOR UPDATE',[id])).rows[0]?.content as Story|undefined;
      const current=latest?.chapters[index];
      if(!current||JSON.stringify(current.paragraphs.map(tokens=>tokens.map(t=>t.text).join('')))!==JSON.stringify(paragraphs))
        throw new HttpError(409,'The chapter changed. Reopen the story before filling its translations.');
      const translations=current.paragraphs.map((_,i)=>current.translations?.[i]??null);
      let count=0;
      missing.forEach((paragraph,i)=>{
        if(!isTranslation(translations[paragraph])){translations[paragraph]=english[i].trim();count++;}
      });
      if(count)await db.query('UPDATE stories SET content=jsonb_set(content,$1::text[],$2::jsonb) WHERE id=$3',
        [['chapters',String(index),'translations'],JSON.stringify(translations),id]);
      return count;
    });
  }
  return {filled};
}
