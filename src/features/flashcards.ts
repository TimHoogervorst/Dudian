import {readerFeature} from '../reader-feature.ts';
import {finishTutorialSet} from '../tutorial.ts';
import { gradeCard,readSession,startSession } from '../flashcards.ts';
import { flashcardExample } from '../flashcard-example.ts';

import { startPractice,extendPractice,submitPractice,showPractice } from '../library-practice.ts';

export default readerFeature(store=>({
  startPractice:startPractice.bind(null,store.db),
  showPractice:showPractice.bind(null,store.db),
  extendPractice:extendPractice.bind(null,store.db),
  submitPractice:(id:string,index:number,answers:number[],zone:string,tapPairs:boolean)=>store.db.transaction(async()=>{
    const result=await submitPractice(store.db,id,index,answers,zone,tapPairs);
    if(!result.next.exercise)await finishTutorialSet(store.db,id);
    return result;
  }),
  startSession:startSession.bind(null,store.db),
  flashcardExample:flashcardExample.bind(null,store.db),
  readSession:readSession.bind(null,store.db),
  gradeCard:gradeCard.bind(null,store.db)
}),async function flashcards({req,url,body,json},operations){
  const sets='/api/practice/sets';
  if(url.pathname===sets&&req.method==='POST'){
    const {zone,...request}=(await body())??{};
    const session=await operations.startPractice(request,zone);
    json('emptyMessage' in session?200:201,session);
    return true;
  }
  const set=url.pathname.match(/^\/api\/practice\/sets\/([a-f0-9-]+)(?:\/(submit|extend|show))?$/);
  if(set){
    if(!set[2]&&req.method==='GET')json(200,await operations.showPractice(set[1],url.searchParams.get('zone')??'UTC'));
    else if(set[2]==='show'&&req.method==='POST')json(200,await operations.showPractice(set[1],(await body()).zone));
    else if(set[2]==='extend'&&req.method==='POST')json(201,await operations.extendPractice(set[1],(await body()).zone));
    else if(set[2]==='submit'&&req.method==='POST'){
      const {index,answers,zone,tapPairs}=await body();
      json(200,await operations.submitPractice(set[1],index,answers,zone,tapPairs===true));
    }else return false;
    return true;
  }
  const base = '/api/flashcards/sessions';
  if (url.pathname===base && req.method==='POST') {
    const deck = await body();
    json(201,await operations.startSession(deck ?? {}));
    return true;
  }
  const match = url.pathname.match(/^\/api\/flashcards\/sessions\/([a-f0-9-]+)(\/grade|\/example)?$/);
  if (!match) return false;
  if(req.method==='POST' && match[2]==='/example'){
    json(200,await operations.flashcardExample(match[1],(await body()).index));
    return true;
  }
  if (req.method==='GET' && !match[2]) {
    json(200,await operations.readSession(match[1]));
    return true;
  }
  if (req.method==='POST' && match[2]) {
    const {index,grade,zone} = await body();
    json(200,await operations.gradeCard(match[1],index,grade,Date.now(),zone));
    return true;
  }
  return false;
});
