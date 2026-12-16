import {createHash} from 'node:crypto';
import {catalog} from '../catalog.ts';
import {storyTags} from '../history.ts';
import {nextTestLevel} from '../milestone-progress.ts';
import {readerFeature} from '../reader-feature.ts';
import {HttpError,type ReadingStore} from '../store.ts';
import {progressForScores,recordedStrengths} from '../strength.ts';

export async function resetProgress(store:ReadingStore,input:any,confirm:boolean){
  const level=input?.level,type=input?.type;
  if(level!=='all' && !(Number.isInteger(level) && level>=1 && level<=6))
    throw new HttpError(400,'Choose an HSK level.');
  if(!['library','dictionary','both'].includes(type))throw new HttpError(400,'Choose a reset type.');
  const db=store.db;
  const work=async()=>{
    const now=Date.now();
    const kinds=['character','word'] as const;
    const texts=level==='all'?null:Array.from(new Set(kinds.flatMap(kind=>
      catalog.libraryItems(kind,level).map(item=>item.text))));
    const scope=new Set(texts);
    const scores=type==='library'?[]:await recordedStrengths(db);
    const remaining=scores.filter(item=>texts!==null && !scope.has(item.text));
    const entries=scores.length-remaining.length;
    const cap=type==='library'?0:await nextTestLevel(db);
    const current=Math.min(cap,progressForScores(scores)),projected=Math.min(cap,progressForScores(remaining));
    const stories=type==='dictionary'?[]:await db.prepare(`WITH active AS (
      SELECT story_id FROM positions UNION SELECT story_id FROM opened_stories
      UNION SELECT story_id FROM quiz_attempts UNION SELECT story_id FROM pending_story_points
      UNION SELECT story_id FROM word_actions WHERE current_reading
      UNION SELECT story_id FROM chapter_completions WHERE current_reading
      UNION SELECT story_id FROM story_completions WHERE current_reading)
      SELECT s.id,s.content->>'targetBand' band,l.counts,c.current_reading AS finished
      FROM active JOIN stories s ON s.id=active.story_id LEFT JOIN story_levels l ON l.id=s.id
      LEFT JOIN story_completions c ON c.story_id=s.id ORDER BY s.id`).all();
    const selected=stories.filter(row=>level==='all' || level===(row.band==null?
      storyTags(JSON.parse(row.counts??'[]')).at(-1):Number(row.band)));
    const ids=selected.map(row=>String(row.id));
    const finished=selected.filter(row=>row.finished).length;
    const preview={finished,inProgress:ids.length-finished,entries,current,projected};
    const revision=createHash('sha256').update(JSON.stringify([level,type,ids,preview])).digest('hex');
    if(confirm){
      if(input.revision!==revision)throw new HttpError(409,'Your progress changed. Open the reset preview again.');
      if(level==='all' && type==='both'){
        await db.prepare(`UPDATE reader_preferences SET tutorial='{"status":"welcome"}' WHERE id=1`).run();
        await db.prepare("DELETE FROM reading_versions WHERE story_id LIKE 'first-story-%'").run();
      }
      // A stale device must never replay a save into a reset reading.
      await db.prepare(`UPDATE reader_preferences SET sync_revision=sync_revision+1,
        sync_resets=sync_resets || coalesce((SELECT jsonb_object_agg(scope,sync_revision+1)
          FROM unnest($1::text[]) AS scope),'{}'::jsonb) WHERE id=1`).run([
        ...ids.map(id=>'story:'+id),...(type==='library'?[]:['scores:'+level])
      ]);
      if(ids.length){
        await db.prepare('UPDATE story_completions SET current_reading=false,reset_at=$2 WHERE story_id=ANY($1) AND current_reading').run(ids,now);
        for(const table of ['chapter_completions','word_actions'])
          await db.prepare(`UPDATE ${table} SET current_reading=false WHERE story_id=ANY($1) AND current_reading`).run(ids);
        for(const table of ['reading_versions','positions','opened_stories','quiz_attempts','pending_story_points'])
          await db.prepare(`DELETE FROM ${table} WHERE story_id=ANY($1)`).run(ids);
      }
      if(type!=='library'){
        const filter='WHERE $1::text[] IS NULL OR text=ANY($1)';
        await db.prepare(`INSERT INTO score_changes(kind,text,before_score,after_score,at,manual)
          SELECT kind,text,score,0,$2,1 FROM reading_strength ${filter}`).run(texts,now);
        for(const table of ['reading_strength','item_encounters','pending_story_points','milestone_characters'])
          await db.prepare(`DELETE FROM ${table} ${filter}`).run(texts);
      }
    }
    return {...preview,revision};
  };
  return confirm?db.transaction(work):db.readSnapshot(work);
}

export default readerFeature(store=>({reset:resetProgress.bind(null,store)}),async({req,url,body,json},operations)=>{
  if(req.method!=='POST' || !['/api/progress-reset/preview','/api/progress-reset/confirm'].includes(url.pathname))return false;
  json(200,await operations.reset(await body(),url.pathname.endsWith('/confirm')));
  return true;
});
