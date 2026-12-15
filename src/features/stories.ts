import {readerFeature} from '../reader-feature.ts';
import { readerChapters,readingStatusFor } from '../chapter-check.ts';
import { strengthFor } from '../strength.ts';
import { storyFocusEntries } from '../story-focus.ts';
import { markAdvance } from '../activity.ts';

export default readerFeature(store=>({
  list:()=>store.stories(),
  read:async(id:string,focus:boolean)=>{
    const story=await store.startReading(id);
    const ordered=focus?storyFocusEntries(story.preview):[];
    const strengths=await Promise.all(ordered.map(async item=>({...item,color:(await strengthFor(store.db,'word',item.text)).color})));
    const art=story.cover?await store.db.prepare('SELECT status AS "artStatus",dark_job IS NOT NULL AS "drawingDark" FROM story_art WHERE id=$1').get(id):undefined;
    const classify=await readingStatusFor(store);
    const cover=focus&&story.cover?.tokens?{...story.cover,...classify(story.cover.tokens)}:story.cover;
    return {...(focus?{focus:strengths}:{}),story:{...story,cover,...art,chapters:await readerChapters(store,story,classify)},position:await store.position(id)};
  },
  savePosition:(id:string,chapter:number,paragraph:number)=>store.db.transaction(async()=>{
    const previous=await store.position(id);
    const position=await store.move(id,chapter,paragraph);
    if(previous.chapter!==chapter||previous.paragraph!==paragraph)await markAdvance(store,id,chapter);
    return position;
  })
}),async function stories({url,req,json,body},operations){
  if(url.pathname==='/api/stories'&&req.method==='GET'){
    json(200,await operations.list());return true;
  }
  const match=url.pathname.match(/^\/api\/stories\/([^/]+)(\/position)?$/);
  if(!match)return false;
  const id=decodeURIComponent(match[1]);
  if(!match[2]&&req.method==='GET')json(200,await operations.read(id,url.searchParams.has('focus')));
  else if(match[2]&&req.method==='POST'){
    const {chapter,paragraph}=await body();
    json(200,await operations.savePosition(id,chapter,paragraph));
  }else return false;
  return true;
});
