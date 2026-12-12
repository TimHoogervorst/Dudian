import {randomUUID} from 'node:crypto';
import {HttpError,type Story} from '../store.ts';
import {catalogWordReviews,wordReviewCards} from '../word-review.ts';

export function eligible(story:Story,chapter:number){
  return catalogWordReviews({chapterCount:story.chapters.length,difficulty:story.difficulty??'easy',
    newCharacters:story.reviewTeachingCharacters??story.preview?.characters.map(c=>c.text)??[],
    storyLevel:story.storyLevel,hskLimit:story.targetBand},story.chapters,chapter).find(r=>r.chapter===chapter)?.words??[];
}

export function replacePractice(story:Story,round:number,question?:number,word?:string){
  const chapter=story.chapters.findIndex(c=>c.questions?.some(q=>q.reviewRound===round));
  const cards=story.chapters[chapter]?.questions;
  if(!cards||question!==undefined&&cards[question]?.reviewRound!==round)throw new HttpError(400,'Unknown practice card.');
  const slots=cards.flatMap((q,i)=>q.reviewRound===round?[i]:[]);
  const ranked=eligible(story,chapter);
  if(question!==undefined){
    const choices=ranked.filter(w=>!slots.some(i=>cards[i].word===w));
    const selected=word??choices[0];
    if(!choices.includes(selected))throw new HttpError(400,'No eligible replacement. Regenerate the round instead.');
    cards[question]=wordReviewCards(story.chapters,chapter,[selected],round)[0];
  }else{
    if(!ranked.length)throw new HttpError(400,'No eligible words for this round.');
    const fresh=wordReviewCards(story.chapters,chapter,ranked.slice(0,slots.length),round);
    story.chapters[chapter].questions=[...cards.filter(q=>q.reviewRound!==round),...fresh];
  }
  story.reviewVersion=randomUUID();
  const words=new Map(story.chapters.flatMap((c,i)=>c.questions?.flatMap(q=>q.reviewRound?
    [[q.word,story.chapters[q.sourceChapter??i]?.paragraphs[q.paragraph]?.[q.token]] as const]:[])??[]));
  if(story.preview)story.preview.wordReview=[...words.values()].flatMap(t=>t?[{text:t.text,pinyin:t.pinyin,meaning:t.meaning}]:[]);
}
