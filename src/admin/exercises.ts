import {randomUUID} from 'node:crypto';
import type {Story,Token} from '../store.ts';
import type {CandidateWriter} from '../story-generation.ts';
import {generateQuestions} from '../quiz-generation.ts';
import {catalogWordReviews,wordReviewCards} from '../word-review.ts';
import {storyDifficulty} from '../story-difficulty.ts';

export const catalogBackground=['我','是','你','好','吗'];

function exercisePlan(story:Story){
  return {chapterCount:story.chapters.length,difficulty:story.difficulty??'easy' as const,
    storyLevel:story.storyLevel,hskLimit:story.targetBand,
    newCharacters:story.reviewTeachingCharacters??story.preview?.characters.map(c=>c.text)??story.chapters.flatMap(c=>c.focus??[]),
    reviewCharacters:story.preview?.reviewCharacters,newWords:story.preview?.words?.map(w=>w.text)??[],
    reviewWords:story.preview?.review.map(w=>w.text)??[],compound:story.preview?.compound?.text};
}

export async function chapterQuestions(story:Story,index:number,write:CandidateWriter){
  const chapter=story.chapters[index],plan=exercisePlan(story);
  const allowed=new Set([...catalogBackground,...chapter.names??[],
    ...chapter.paragraphs.flatMap(p=>p.flatMap(t=>t.cast?[t.text]:t.entry?[t.entry]:[]))]);
  return generateQuestions(chapter,plan,[...allowed],write,undefined,
    plan.storyLevel===0?1:storyDifficulty[plan.difficulty].questions);
}

// Build the complete replacement off-draft. No partial set should overwrite an editor's work.
export async function buildExercises(source:Story,write:CandidateWriter,progress:(message:string)=>Promise<void>,bandOnly=false){
  const story=structuredClone(source),plan=exercisePlan(story);
  for(const [index,chapter] of story.chapters.entries()){
    await progress('Generating questions · Chapter '+(index+1));
    chapter.questions=await chapterQuestions(story,index,write);
  }
  await progress('Generating word practice');
  const practiced=new Map<string,Token>();
  for(const [index,{chapter,words}] of catalogWordReviews(bandOnly?{...plan,storyLevel:undefined}:plan,story.chapters).entries()){
    const cards=wordReviewCards(story.chapters,chapter,words,index+1);
    story.chapters[chapter].questions!.push(...cards);
    for(const q of cards)practiced.set(q.word,story.chapters[q.sourceChapter??chapter].paragraphs[q.paragraph][q.token]);
  }
  const preview=story.preview??={characters:[],review:[]};
  preview.wordReview=[...practiced.values()].map(({text,pinyin,meaning})=>({text,pinyin,meaning}));
  story.questionVersion=randomUUID();
  story.reviewVersion=randomUUID();
  return story;
}
