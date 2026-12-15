import {catalog} from './catalog.ts';
import {HttpError,type ReadingStore} from './store.ts';
import {actionParagraph} from './word-actions.ts';

export const queuedWrite=/^\/api\/(?:stories\/[^/]+\/(?:position|complete|check\/\d+)|practice\/sets\/[a-f0-9-]+\/submit|word-action|reading-interval)$/;

// Called inside the learner write transaction, after taking the account lock.
export async function verifyProgress(store:ReadingStore,revision:string,path:string,input:any){
  const [owner,sequence]=revision.split(':');
  const row=await store.db.prepare('SELECT sync_owner,sync_revision,sync_resets FROM reader_preferences WHERE id=1').get();
  if(!row || owner!==row.sync_owner)throw new HttpError(412,'Sign back in to save this progress.');
  const previous=Number(sequence);
  const stale=new HttpError(409,'Progress changed. Reopen this activity.');
  if(!Number.isSafeInteger(previous)||previous<0||previous>row.sync_revision)throw stale;
  if(previous===row.sync_revision)return;

  const storyId=path.startsWith('/api/stories/')?path.split('/')[3]:input?.storyId;
  const resets:Record<string,number>=JSON.parse(row.sync_resets);
  if(storyId && resets['story:'+storyId]>previous)throw stale;
  if(path.endsWith('/position')||path==='/api/reading-interval')return;
  if(resets['scores:all']>previous)throw stale;
  const levels=[1,2,3,4,5,6].filter(n=>resets['scores:'+n]>previous);
  if(!levels.length)return;

  // Only inspect content on the uncommon path of replay after a partial reset.
  // Completing a story can settle points from all its chapters.
  let affected:string;
  if(path.startsWith('/api/practice/sets/')){
    const set=await store.db.prepare('SELECT exercises FROM practice_sets WHERE id=$1').get(path.split('/')[4]);
    affected=JSON.stringify(JSON.parse(set?.exercises??'[]')[input?.index]?.targets??[]);
  }else{
    const story=await store.story(storyId);
    affected=path==='/api/word-action'
      ?actionParagraph(story,input.chapter,input.paragraph)?.[input.token]?.text??''
      :JSON.stringify(story);
  }
  for(const level of levels)for(const kind of ['character','word'] as const){
    if(catalog.libraryItems(kind,level).some(item=>affected.includes(item.text)))throw stale;
  }
}
