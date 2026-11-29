import { type ReadingStore } from './store.ts';
import { storyFocusEntries } from './story-focus.ts';

export async function openStory(store:ReadingStore,id:string,at=Date.now()) {
  await store.story(id);

  await store.db.prepare('INSERT INTO opened_stories(story_id,at) VALUES($1,$2) ON CONFLICT(account_id,story_id) DO UPDATE SET at=excluded.at').run(id,at);
}

// Use exact-band shares, so HSK 1 vocabulary never contributes to a higher tag.
function storyTags(counts:number[]){
  const total=counts.reduce((sum,count)=>sum+count,0);
  return counts.flatMap((count,index)=>count>0 && count*10>=total?[index+1]:[]);
}

export async function history(store:ReadingStore,includeFocus=false) {

  const rows=await store.db.prepare(`
    SELECT s.id,s.title,s.created_at,l.counts,s.content->>'targetBand' target_band,s.content->>'difficulty' difficulty,(s.content->'cover') IS NOT NULL AS has_cover,coalesce(p.chapter,0) chapter,coalesce(p.paragraph,0) paragraph,
      s.content->'chapters'->coalesce(p.chapter,0)->>'title' chapter_title,
      ${includeFocus?"s.content->'preview' preview,":''}
      jsonb_array_length(s.content->'chapters') chapter_count,
      coalesce(o.at,p.updated_at) opened, c.story_id IS NOT NULL finished,a.status AS art_status
    FROM stories s
    LEFT JOIN story_levels l ON l.id=s.id
    LEFT JOIN opened_stories o ON o.story_id=s.id
    LEFT JOIN positions p ON p.story_id=s.id
    LEFT JOIN story_completions c ON c.story_id=s.id
    LEFT JOIN story_art a ON a.id=s.id
    ORDER BY greatest(s.created_at,coalesce(o.at,0),coalesce(p.updated_at,0),coalesce(c.at,0)) DESC,s.id
  `).all();
  const stories=rows.map(row=>{
    const hskTags=row.target_band!=null?[Number(row.target_band)]:storyTags(JSON.parse(row.counts??'[]'));
    return {
    ...(includeFocus?{focus:storyFocusEntries(row.preview?JSON.parse(row.preview):undefined)}:{}),
    id:String(row.id),createdAt:Number(row.created_at),title:String(row.title),hskTags,hskLevel:hskTags.at(-1)??null,difficulty:row.difficulty,hasCover:Boolean(row.has_cover),artStatus:row.art_status,chapter:Number(row.chapter),chapterTitle:String(row.chapter_title),
    paragraph:Number(row.paragraph),chapterCount:Number(row.chapter_count),finished:Boolean(row.finished),opened:row.opened!==null
    };
  });
  return {current:stories.filter(story=>story.opened&&!story.finished).sort((a,b)=>b.createdAt-a.createdAt)[0]??null,stories};
}
