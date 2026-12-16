import { type ReadingStore } from './store.ts';
import { storyFocusEntries } from './story-focus.ts';
import {bandAt,compareFit,fitProfile,homePicks,homeShelfSize,startedStoryIds,storyFit} from './story-fit.ts';
import {recordedStrengths} from './strength.ts';
import {openScoring} from './scoring-preferences.ts';

export async function openStory(store:ReadingStore,id:string,at=Date.now()) {
  await store.startReading(id);

  await store.db.transaction(()=>openScoring(store.db,id,at));
}

// Use exact-band shares, so HSK 1 vocabulary never contributes to a higher tag.
export function storyTags(counts:number[]){
  const total=counts.reduce((sum,count)=>sum+count,0);
  return counts.flatMap((count,index)=>count>0 && count*10>=total?[index+1]:[]);
}

export async function history(store:ReadingStore,includeFocus=false,home=false) {
  // The banner, cached picks and cards must agree about which stories are open.
  if(home)return store.db.readSnapshot(()=>readHistory(store,includeFocus,true));
  return readHistory(store,includeFocus,false);
}

async function readHistory(store:ReadingStore,includeFocus:boolean,home:boolean) {
  const shortlist=home?await homePicks(store.db):undefined;
  const profile=shortlist?undefined:fitProfile(await recordedStrengths(store.db));
  const picks=shortlist?.ids??[];
  const band=bandAt(shortlist?.step??profile!.step);
  const recent=await store.db.prepare(`WITH started AS (${startedStoryIds}), activity AS (
    SELECT story_id,0 AS at FROM started UNION ALL
    SELECT story_id,at FROM opened_stories UNION ALL SELECT story_id,updated_at FROM positions
    UNION ALL SELECT story_id,at FROM word_actions UNION ALL SELECT story_id,"end" FROM reading_intervals
    UNION ALL SELECT story_id,at FROM chapter_completions
  ) SELECT story_id FROM activity JOIN stories ON stories.id=story_id
    WHERE NOT EXISTS (SELECT FROM story_completions c WHERE c.story_id=activity.story_id AND c.current_reading)
    AND story_id IN (SELECT story_id FROM started)
    AND coalesce((content->>'storyLevel')::numeric,0)<$1
    ORDER BY at DESC,story_id LIMIT 1`).get(band===6?7:band);

  return storyCards(store.db,{includeFocus,home,picks,band,profile,recentId:recent?.story_id});
}

// Only the tutorial can select an unpublished day for display before review.
// Opening its text still requires a reading version.
export function tutorialCards(db:ReadingStore['db'],ids:string[]){
  return storyCards(db,{includeFocus:true,home:true,picks:ids,band:1,tutorial:true});
}

type CardSelection={
  includeFocus:boolean;home:boolean;picks:string[];band:number;
  profile?:ReturnType<typeof fitProfile>;recentId?:string;tutorial?:boolean;
};
async function storyCards(db:ReadingStore['db'],selection:CardSelection){
  const {includeFocus,home,picks,band,profile,recentId,tutorial}=selection;
  const rows=await db.prepare(`
    SELECT s.id,coalesce(v.version,s.publication) AS edition,coalesce(v.xmin,a.xmin)::text art_revision,coalesce(v.content->>'title',s.title) title,s.created_at,l.counts,s.focus_characters,(s.content->>'storyLevel')::numeric AS level,s.content->>'targetBand' target_band,s.content#>>'{format,type}' reading_type,s.content->>'difficulty' difficulty,(s.content->'cover') IS NOT NULL AS has_cover,coalesce(p.chapter,0) chapter,coalesce(p.paragraph,0) paragraph,
      coalesce(v.content,s.content)->'chapters'->coalesce(p.chapter,0)->>'title' chapter_title,
      ${includeFocus?"s.content->'preview' preview,":''}
      jsonb_array_length(coalesce(v.content,s.content)->'chapters') chapter_count,
      s.id IN (${startedStoryIds}) AS started, c.story_id IS NOT NULL finished,a.status AS art_status,a.dark_job IS NOT NULL AS drawing_dark
    FROM stories s
    LEFT JOIN reading_versions r ON r.story_id=s.id
    LEFT JOIN story_versions v ON v.id=s.id AND v.version=r.version AND r.version<>s.publication
    LEFT JOIN story_levels l ON l.id=s.id
    LEFT JOIN positions p ON p.story_id=s.id
    LEFT JOIN story_completions c ON c.story_id=s.id AND c.current_reading
    LEFT JOIN story_art a ON a.id=s.id
    WHERE ${tutorial?'TRUE':'(NOT s.archived OR r.story_id IS NOT NULL)'}
    ${home?'AND s.id=ANY($1::text[])':''}
  `).all(...(home?[[...picks,...(recentId?[recentId]:[])]]:[]));
  const ranked=rows.map(row=>{
    const hskTags=row.target_band!=null?[Number(row.target_band)]:storyTags(JSON.parse(row.counts??'[]'));
    const fit=profile && !row.finished?storyFit(profile,Number(row.level),row.focus_characters):undefined;
    const locked=bandAt(Math.round(Number(row.level)*10))>band;
    const card={
      fit:locked?'Locked':fit?.label??(picks.includes(row.id)?'Recommended':undefined),
      ...(includeFocus?{focus:storyFocusEntries(row.preview?JSON.parse(row.preview):undefined)}:{}),
      id:String(row.id),createdAt:Number(row.created_at),title:String(row.title),hskTags,
      hskLevel:hskTags.at(-1)??null,readingType:row.reading_type??'book',difficulty:row.difficulty,hasCover:Boolean(row.has_cover),
      version:row.edition,artRevision:row.art_revision,artStatus:row.art_status,drawingDark:row.drawing_dark,chapter:Number(row.chapter),chapterTitle:String(row.chapter_title),
      paragraph:Number(row.paragraph),chapterCount:Number(row.chapter_count),finished:Boolean(row.finished),started:Boolean(row.started)
    };
    return {id:card.id,fit,card};
  }).sort((a,b)=>{
    if(home)return picks.indexOf(a.id)-picks.indexOf(b.id);
    const lockOrder=Number(a.card.fit==='Locked')-Number(b.card.fit==='Locked');
    if(lockOrder)return lockOrder;
    if(a.fit && b.fit)return compareFit({id:a.id,fit:a.fit},{id:b.id,fit:b.fit});
    return Number(a.card.finished)-Number(b.card.finished) || a.id.localeCompare(b.id);
  });
  const cards=ranked.map(row=>row.card);
  if(tutorial){
    const [main,...others]=cards;
    const current=main?.started&&!main.finished?main:null;
    return {current,stories:current?others:cards};
  }
  const current=cards.find(card=>card.id===recentId)??null;
  return {current,stories:home?cards.filter(card=>picks.includes(card.id) && card.id!==current?.id && !card.finished && card.fit==='Recommended').slice(0,homeShelfSize):cards};
}
