import { strength,recordedStrengths } from './strength.ts';
import { catalog } from './catalog.ts';
import { dictionaryTokens } from './cover-text.ts';
import { ReadingStore,HttpError,type Story,type Token } from './store.ts';
import { completionFor,finishChapter } from './completion.ts';
import { recordAnswer } from './story-scoring.ts';
import { sentenceText } from './word-actions.ts';
import { displayedQuestionWords,readingItems,seeItem } from './encounters.ts';

import {questionLanguages} from './question-language.ts';
import {includesQuestion,openScoring,storyScoring} from './scoring-preferences.ts';

const libraryForms=new Set([...catalog.list('character'),...catalog.list('word')].map(item=>item.text));

export async function readingStatusFor(store:ReadingStore){
  const scores=new Map((await recordedStrengths(store.db)).map(item=>[item.text,item.score]));
  return (tokens:Token[])=>{
    const forms=readingItems(tokens.filter(token=>!token.cast).map(token=>token.text));
    const unseenItems:string[]=[],strugglingCharacters:string[]=[],strugglingWords:string[]=[],learningItems:string[]=[];
    for(const text of forms){
      if(!libraryForms.has(text))continue;
      const color=strength(scores.get(text)??null).color;
      if(color==='gray')unseenItems.push(text);
      else if(color==='yellow')learningItems.push(text);
      else if(color==='red'){
        if(Array.from(text).length===1)strugglingCharacters.push(text);
        else strugglingWords.push(text);
      }
    }
    return {unseenItems,strugglingCharacters,strugglingWords,learningItems};
  };
}

export async function readerChapters(store:ReadingStore,story:Story,statusFor?:Awaited<ReturnType<typeof readingStatusFor>>){
  const scoring=await storyScoring(store.db,story.id);

  const answered=new Set((await store.db.prepare('SELECT chapter,question FROM quiz_attempts WHERE story_id=$1 AND choice IS NOT NULL')
    .all(story.id)).map(row=>row.chapter+'/'+row.question));
  const completed=story.questionVersion?new Set((await completionFor(store,story.id)).chapters):new Set<number>();
  const classify=statusFor??await readingStatusFor(store);
  return story.chapters.map( ({questions,...chapter},index)=>{
    const hasCheck=!!questions?.some(q=>includesQuestion(scoring,q));
    const readingDone=completed.has(index) || hasCheck && (scoring.comprehension
      ?questions!.every((q,i)=>q.reviewRound || answered.has(index+'/'+i))
      :questions!.some((q,i)=>q.reviewRound && answered.has(index+'/'+i)));
    const rounds=[...new Set(questions?.flatMap(q=>scoring.wordReview && q.reviewRound?[q.reviewRound]:[]))];
    let available=!scoring.comprehension || readingDone;
    const reviews=rounds.map(round=>{
      const done=questions!.every((q,i)=>q.reviewRound!==round || answered.has(index+'/'+i));
      const item={round,done,available};
      available=available && done;
      return item;
    });
    return {...chapter,...classify(chapter.paragraphs.flat()),hasCheck,skipComprehension:!scoring.comprehension,readingDone,reviews};
  });
}

export async function chapterCheck(store:ReadingStore,id:string,index:number,instant=false) {
  const story=await store.story(id),chapter=story.chapters[index];
  if(!chapter?.questions)throw new HttpError(404,'This chapter has no comprehension check.');
  const completion=await completionFor(store,id);
  const scoring=await storyScoring(store.db,id);
  const rows=await store.db.prepare('SELECT * FROM quiz_attempts WHERE story_id=$1 AND chapter=$2').all(id,index);
  const questions=chapter.questions.map((q,i)=>{
    if(!includesQuestion(scoring,q))return null;
    const row=rows.find(r=>r.question===i);
    const answered=typeof row?.choice==='number';
    const english=Boolean(row?.english);
    const languages=questionLanguages(story.storyLevel,q);
    const display=(item:typeof q.prompt,lang:'en'|'zh')=>lang==='en'?{lang,en:item.en}:
      {lang,zh:item.zh,tokens:dictionaryTokens(story,item.zh,item.words),en:english?item.en:undefined};
    if(q.reviewRound){
      const source=story.chapters[q.sourceChapter??index]?.paragraphs[q.paragraph]?.[q.token];
      const pinyin=(source?.text===q.word?source.pinyin:undefined)??catalog.get('word',q.word,String(q.sense))?.senses.find(s=>s.id===q.sense)?.pinyin
        ??catalog.get('word',q.word)?.senses[0]?.pinyin;
      return {questionIndex:i,reviewRound:q.reviewRound,prompt:{zh:q.word,pinyin},choices:q.choices.map(c=>({en:c.en})),
        choice:row?.choice??null,correct:answered||instant?q.correct:undefined};
    }
    return {questionIndex:i,prompt:display(q.prompt,languages.prompt),choices:q.choices.map(c=>display(c,languages.choices)),english,choice:row?.choice??null,
      correct:answered||instant?q.correct:undefined,evidence:answered||instant?sentenceText(chapter.paragraphs[q.paragraph],q.token):undefined};
  }).filter(q=>q!==null);
  return {questionVersion:story.questionVersion,reviewVersion:story.reviewVersion,title:chapter.title,questions,completion,next:story.chapters.findIndex((_,i)=>!completion.chapters.includes(i))};
}

export async function updateCheck(store:ReadingStore,id:string,index:number,input:any) {
  const {db}=store;
  await db.transaction(async () => {
    await db.prepare("SELECT pg_advisory_xact_lock_shared(128015,hashtext($1))").get(id);
    // Load the content under the same story lock used when replacing either set of cards.
    const story=await store.story(id),chapter=story.chapters[index];
    const question=chapter?.questions?.[input?.question];
    if(!Number.isInteger(input?.question)||!question)throw new HttpError(400,'Choose a chapter question.');
    const now=Date.now();
    const scoring=await openScoring(db,id,now);
    if(!includesQuestion(scoring,question))throw new HttpError(409,'This activity is disabled for this story.');
    if(question.reviewRound && input.action==='english')throw new HttpError(400,'Choose the English meaning.');
    if(input.action!=='english' && (input.action!=='answer'||!Number.isInteger(input.choice)||!question.choices[input.choice]))
      throw new HttpError(400,'Choose a valid answer.');
    if(!question.reviewRound && (story.questionVersion??null)!==(input.questionVersion??null))throw new HttpError(409,'Questions have changed. Reopen this chapter.');
    const completion=await completionFor(store,id);
    const key=[id,index,input.question];
    if(question.reviewRound){
      if((story.reviewVersion??null)!==(input.reviewVersion??null))
        throw new HttpError(409,'Word practice has changed. Reopen this review.');
      const first=chapter.questions!.findIndex(q=>q.reviewRound===question.reviewRound);
      const prior=await db.prepare('SELECT count(choice) AS n FROM quiz_attempts WHERE story_id=$1 AND chapter=$2 AND question<$3').get(id,index,first);
      const required=chapter.questions!.slice(0,first).filter(q=>includesQuestion(scoring,q)).length;
      if(Number(prior?.n)!==required && !(story.questionVersion && completion.finished))throw new HttpError(409,'Finish the preceding cards first.');
    }
    if(input.action==='english' && questionLanguages(story.storyLevel,question).prompt==='en')return;
    await db.prepare('INSERT INTO quiz_attempts(story_id,chapter,question) VALUES($1,$2,$3) ON CONFLICT DO NOTHING').run(...key);
    if(input.action==='english'){
      await db.prepare('UPDATE quiz_attempts SET english=1 WHERE story_id=$1 AND chapter=$2 AND question=$3 AND choice IS NULL').run(...key);
    }else{
      const row=await db.prepare('UPDATE quiz_attempts SET choice=$1 WHERE story_id=$2 AND chapter=$3 AND question=$4 AND choice IS NULL RETURNING english')
        .get(input.choice,...key);
      if(row && !completion.finished){
        await recordAnswer(db,story,index,input.question,input.choice===question.correct,Boolean(row.english),now,scoring);
        for(const text of readingItems(displayedQuestionWords(story.storyLevel,question,input.choice)))
          await seeItem(db,text,now);
        const answered=await db.prepare('SELECT count(choice) AS total FROM quiz_attempts WHERE story_id=$1 AND chapter=$2').get(id,index);
        if(answered?.total===chapter.questions!.filter(q=>includesQuestion(scoring,q)).length)await finishChapter(store,id,index,now,input.zone);
      }
    }

  });
  return await chapterCheck(store,id,index,true);
}
