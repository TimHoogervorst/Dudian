import type {LearnerDatabase} from './postgres/learner-database.ts';
import {HttpError,type ChapterQuestion} from './store.ts';

export const defaultScoring={
  enabled:false,confirmed:false,storyLoss:1,storyGain:1,practiceLoss:1,practiceGain:1,
  comprehension:true,wordReview:true
};
export type Scoring=typeof defaultScoring;

export function decodeScoring(json:string):Scoring{
  return {...defaultScoring,...JSON.parse(json)};
}

export async function scoringPreferences(db:LearnerDatabase){
  const row=await db.prepare('SELECT scoring FROM reader_preferences WHERE id=1').get();
  return decodeScoring(row?.scoring??'{}');
}

export async function changeScoring(db:LearnerDatabase,patch:Record<string,unknown>){
  return db.transaction(async()=>{
    const saved=await scoringPreferences(db);
    if(!patch || typeof patch!=='object' || Object.keys(patch).length!==1)
      throw new HttpError(400,'Choose one scoring preference.');
    const [key,value]=Object.entries(patch)[0];
    if(key==='reset' && value===true)Object.assign(saved,defaultScoring,{confirmed:saved.confirmed});
    else if(key==='enabled' && typeof value==='boolean'){
      saved.enabled=value;
      if(value)saved.confirmed=true;
    }else if(!saved.enabled)throw new HttpError(409,'Enable custom scoring first.');
    else if((key==='comprehension'||key==='wordReview') && typeof value==='boolean')saved[key]=value;
    else if((key==='storyGain'||key==='practiceGain') && typeof value==='number' && [0.5,1,1.5,2].includes(value))saved[key]=value;
    else if((key==='storyLoss'||key==='practiceLoss') && typeof value==='number' && [0,1,1.5,2].includes(value))saved[key]=value;
    else throw new HttpError(400,'Choose a valid scoring preference.');
    await db.prepare('UPDATE reader_preferences SET scoring=$1 WHERE id=1').run(JSON.stringify(saved));
    return saved;
  });
}

export async function effectiveScoring(db:LearnerDatabase){
  const saved=await scoringPreferences(db);
  return saved.enabled?saved:defaultScoring;
}

export async function openScoring(db:LearnerDatabase,id:string,at:number){
  const scoring=await effectiveScoring(db);
  const row=await db.prepare(`INSERT INTO opened_stories(story_id,at,scoring) VALUES($1,$2,$3)
    ON CONFLICT(account_id,story_id) DO UPDATE SET at=greatest(opened_stories.at,excluded.at)
    RETURNING scoring`).get(id,at,JSON.stringify(scoring));
  return decodeScoring(row!.scoring);
}

export async function storyScoring(db:LearnerDatabase,id:string){
  const row=await db.prepare('SELECT scoring FROM opened_stories WHERE story_id=$1').get(id);
  return row?decodeScoring(row.scoring):effectiveScoring(db);
}

export function includesQuestion(scoring:Scoring,q:ChapterQuestion){
  return q.reviewRound?scoring.wordReview:scoring.comprehension;
}
