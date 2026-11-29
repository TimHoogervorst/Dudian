import {generateText} from '../provider.ts';
import {isTranslation,untranslated} from '../paragraph-translation.ts';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {catalog} from '../catalog.ts';
import {transaction} from '../postgres/database.ts';
import {HttpError,type Story,type Token} from '../store.ts';
import {catalogWordReviews,wordReviewCards} from '../word-review.ts';
import {teaSenses} from '../word-actions.ts';
import {storyVocabulary} from '../story-levels.ts';

export async function regeneratePractice(pool:Pool,id:string){
  return transaction(pool,async db=>{
    await db.query("SELECT pg_advisory_xact_lock(128015,hashtext($1))",[id]);
    const row=(await db.query('SELECT content FROM stories WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!row)throw new HttpError(404,'Story not found.');
    const story:Story=row.content;
    const request=(await db.query('SELECT request FROM catalog_jobs WHERE story_id=$1 LIMIT 1',[id])).rows[0]?.request;
    const savedFocus=[...new Set([...(story.preview?.characters??[]).map(c=>c.text),
      ...story.chapters.flatMap(c=>c.focus??[]).filter(c=>[...c].length===1)])];
    const teaching:string[]=request?.plannedCharacters??story.reviewTeachingCharacters??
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
      if(first>=0)await db.query('DELETE FROM quiz_attempts WHERE story_id=$1 AND chapter=$2 AND question >= $3',[id,chapter,first]);
      const questions=previous.filter(q=>!q.reviewRound);
      const round=rounds.findIndex(r=>r.chapter===chapter);
      if(round>=0){
        for(const card of wordReviewCards(story.chapters,chapter,rounds[round].words,round+1)){
          questions.push(card);
          practiced.set(card.word,story.chapters[card.sourceChapter!].paragraphs[card.paragraph][card.token]);
        }
      }
      if(section.questions||questions.length)section.questions=questions;
    }
    // A supporting review word does not expand the catalog's planned teaching budget.
    const focus=new Set(teaching.length?teaching:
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
    await db.query('UPDATE stories SET content=$2 WHERE id=$1',[id,JSON.stringify(story)]);
    return {cards:rounds.reduce((n,r)=>n+r.words.length,0),focus:[...evidence.keys()]};
  });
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
    await db.query("UPDATE catalog_jobs SET stage='deleted',story_id=NULL WHERE story_id=$1",[id]);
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
