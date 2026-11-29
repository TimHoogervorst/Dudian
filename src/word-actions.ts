import { catalog } from './catalog.ts';
import { recordStoryPoints } from './story-scoring.ts';
import { completionFor } from './completion.ts';
import { readingItems,seeItem } from './encounters.ts';
import { ReadingStore,HttpError,type Token,type Story } from './store.ts';
import { hskReadingProgress,strengthFor } from './strength.ts';
import {bandAt,learnerStep} from './story-fit.ts';

// Authored senses for the bundled chapter, including copies already saved by earlier versions.
export const teaSenses: Record<string,string> = {
  今天:'4df075e22a7e4cbb',下午:'bd60c3f80086e1a5',我:'350bfd651845a649',和:'96723babf40888b6',
  朋友:'2a66f321946986b7',去:'5e100133697198bf',喝:'cb94c4ab9b0db262',茶:'d423c3186aee9d3c',
  她:'101344d44bc856d3',问:'11c608013904bfe3',你:'11949d02379b509f',想:'b13e04d8144d766e',
  什么:'beabf219c476c95f',说:'e396111bfae64ee0',一:'1571c09934b19923',杯:'a2fd71b046ab1629',
  好:'acf5ad5a07ff6e8d',这:'83b4ee9ea914942e',是:'35e09f4d22dbd853',的:'d09e6bc994e966fd',
  很:'7a2e9b0d37444d0d',热:'91bd1f3786a1b881',外面:'d2bdafd26a559983',下雨:'8e0db64139667d3c',
  了:'e290b842caa46f45',我们:'55c5dd8b5d75f69a',坐:'dcfa19cda7aefae6',在:'165cd1cc5c39be62',
  这里:'c130517133db07d9',看:'c0ce7d192746ebfe',雨:'ce4db149fe2741b7',明天:'ffe87c9653c8384e',
  来:'9d0fc32ac1dfd1bc',吗:'04944f2f0d92c0f9',再见:'2c2d61f3c7d913f2',
};

export interface WordAction {storyId:string;chapter:number;paragraph:number;token:number;id:string;kind:'lookup'|'difficulty'}
// Covers are outside the numbered chapters and have a single summary paragraph.
export function actionParagraph(story:Story,chapter:number,paragraph:number){
  return chapter===-1 && paragraph===0?story.cover?.tokens:story.chapters[chapter]?.paragraphs[paragraph];
}
export function sentenceText(tokens:Token[],index:number) {
  const sentence=tokens[index].sentence;
  return tokens.filter(t=>t.sentence===sentence).map(t=>t.text).join('');
}
export async function recordAction(store:ReadingStore, action:WordAction, now=Date.now()) {
  const {db}=store;
  if (!action || !['difficulty','lookup'].includes(action.kind) || typeof action.id!=='string' || !action.id.length || action.id.length>100 ||
      typeof action.storyId!=='string' || ![action.chapter,action.paragraph,action.token].every(Number.isInteger)) {
    throw new HttpError(400,'Select a word in this chapter.');
  }
  const story=await store.story(action.storyId);
  const occurrence=actionParagraph(story,action.chapter,action.paragraph)?.[action.token];
  if (!occurrence || !/\p{Script=Han}/u.test(occurrence.text)) throw new HttpError(400,'Select a Chinese word.');
  const {text}=occurrence;
  if(occurrence.cast)return {text,cast:occurrence.cast,personId:occurrence.personId,pinyin:occurrence.pinyin,meaning:occurrence.meaning,sense:undefined};
  const sense=occurrence.sense ?? (story.id==='tea-shop' ? teaSenses[text] : undefined);
  const item=catalog.get('word',occurrence.entry??text);
  const selected=occurrence.generalMeaning?(catalog.studySense(text)??item?.senses[0]):item?.senses.find(candidate=>candidate.id===sense);
  if (!selected) throw new HttpError(422,'The dictionary sense for this word is unavailable.');

  await db.transaction(async () => {
    const result=await db.prepare('INSERT INTO word_actions(id,story_id,chapter,paragraph,token,word,kind,at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING')
      .run(action.id,story.id,action.chapter,action.paragraph,action.token,text,action.kind,now);
    if(result.changes){
      if(action.kind==='difficulty'){
        const progress=await completionFor(store,story.id);
        if(!progress.finished && !progress.chapters.includes(action.chapter))
          await recordStoryPoints(db,story.id,action.chapter,text,-3,now,'incorrect');
      }
      for(const item of readingItems([text]))await seeItem(db,item,now);
    }

  });
  return {text,...(action.kind==='difficulty'?{color:(await strengthFor(db,'word',text)).color}:{}),generalMeaning:occurrence.generalMeaning,sense:occurrence.generalMeaning?undefined:selected.id,pinyin:occurrence.generalMeaning?occurrence.pinyin:selected.pinyin,meaning:selected.meaning};
}

export async function usageHistory(store:ReadingStore,char:string) {
  const rows=await store.db.prepare(`SELECT a.*,s.title,(s.content->>'storyLevel')::numeric AS level,
    CASE WHEN chapter=-1 THEN s.content#>'{cover,tokens}'
      ELSE s.content->'chapters'->chapter->'paragraphs'->paragraph END AS tokens
    FROM word_actions a JOIN stories s ON s.id=a.story_id WHERE kind='difficulty' AND strpos(word,$1)>0
    ORDER BY at DESC`).all(char);
  const band=rows.some(row=>row.level>=1)?bandAt(learnerStep(await hskReadingProgress(store.db))):1;
  return rows.map(row=>{
    const locked=bandAt(Math.round(Number(row.level)*10))>band;
    return {word:String(row.word),at:Number(row.at),storyId:String(row.story_id),title:String(row.title),
      ...(locked?{locked:true}:{}),chapter:Number(row.chapter),sentence:sentenceText(JSON.parse(row.tokens),Number(row.token))};
  });
}
