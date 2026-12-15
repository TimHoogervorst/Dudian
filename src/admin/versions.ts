import type {Pool,PoolClient} from 'pg';
import {HttpError,type Story} from '../store.ts';
import {transaction} from '../postgres/database.ts';
import {vocabularyCounts} from '../catalog-metadata.ts';
import {checkList,ready,undoKey,type Exception} from './review.ts';

type DB=Pool|PoolClient;
export async function locked(db:PoolClient,id:string){
  await db.query('SELECT pg_advisory_xact_lock(128015,hashtext($1))',[id]);
}
export async function loadVersion(db:DB,id:string,version?:number){
  const live=(await db.query('SELECT publication,archived FROM stories WHERE id=$1',[id])).rows[0];
  const draft=(await db.query(`SELECT version,content,plan,checks,revision,undo,(SELECT rules FROM story_exceptions WHERE id=$1) rules,image IS NOT NULL AND dark_image IS NOT NULL AS illustrated
    FROM story_drafts WHERE id=$1`,[id])).rows[0];
  const versions=(await db.query('SELECT version FROM story_versions WHERE id=$1 ORDER BY version DESC',[id])).rows.map(r=>Number(r.version));
  const selected=version??draft?.version??live?.publication;
  const editing=!!draft&&selected===draft.version;
  const row=editing?draft:(await db.query(`SELECT v.content,p.plan FROM story_versions v LEFT JOIN story_plans p USING(id,version)
    WHERE v.id=$1 AND v.version=$2`,[id,selected])).rows[0]??(selected===live?.publication?(await db.query('SELECT content FROM stories WHERE id=$1',[id])).rows[0]:null);
  if(!row)throw new HttpError(404,'Story version unavailable.');
  if(live&&!versions.includes(live.publication))versions.push(live.publication);
  const art=!!(await db.query('SELECT enabled FROM art_settings WHERE id=1')).rows[0]?.enabled;
  return {story:row.content as Story,version:selected,versions,draft:draft?.version,live:live?.publication,archived:live?.archived,
    editing,exceptions:(editing?row.rules??[]:[]) as Exception[],canUndo:!!(editing&&row.undo?.key===undoKey(row.content,row.plan)),plan:row.plan??'',revision:row.revision,checks:editing?checkList(row,art):[],art};
}
export async function ensureDraft(db:PoolClient,id:string,source?:number,replace=false){
  await locked(db,id);
  const existing=(await db.query('SELECT version FROM story_drafts WHERE id=$1',[id])).rows[0];
  if(existing&&!replace){
    if(source&&source!==existing.version)throw new HttpError(409,'Open the existing draft or confirm replacement.');
    return;
  }
  const live=(await db.query('SELECT publication FROM stories WHERE id=$1',[id])).rows[0];
  if(!live)throw new HttpError(404,'Story unavailable.');
  await db.query(`INSERT INTO story_versions SELECT s.id,s.publication,s.content,a.image,a.dark_image
    FROM stories s LEFT JOIN story_art a USING(id) WHERE s.id=$1 ON CONFLICT DO NOTHING`,[id]);
  if(existing)await discard(db,id);
  const result=await db.query(`INSERT INTO story_drafts(id,version,content,plan,image,dark_image,created_at)
    SELECT v.id,(SELECT max(version)+1 FROM story_versions WHERE id=$1),v.content,p.plan,v.image,v.dark_image,$3
    FROM story_versions v LEFT JOIN story_plans p USING(id,version) WHERE v.id=$1 AND v.version=$2`,[id,source??live.publication,Date.now()]);
  if(!result.rowCount)throw new HttpError(404,'Unknown source version.');
}
async function discard(db:PoolClient,id:string){
  await db.query("UPDATE catalog_jobs SET stage='deleted',checkpoint=NULL,pending_light=NULL WHERE story_id=$1 AND stage NOT IN ('completed','published','deleted')",[id]);
  await db.query('DELETE FROM story_drafts WHERE id=$1',[id]);
}
export async function versionAction(pool:Pool,id:string,action:string,input:any){
  return transaction(pool,async db=>{
    await locked(db,id);
    if(action==='draft'){
      await ensureDraft(db,id,input.version,input.replace===true);
      return {saved:true};
    }
    if(['publish','ignore','revoke','undo'].includes(action))await db.query('SELECT id FROM story_drafts WHERE id=$1 FOR UPDATE',[id]);
    const row=await loadVersion(db,id,input.version);
    if(['ignore','revoke','undo'].includes(action)){
      if(!row.editing||row.revision!==input.revision)throw new HttpError(409,'Reopen the current draft.');
      if(action==='undo'){
        if(!row.canUndo)throw new HttpError(409,'This correction is no longer current.');
        await db.query("UPDATE story_drafts SET content=undo->'content',undo=NULL WHERE id=$1",[id]);
      }else{
        const rules=row.exceptions.filter(r=>r.key!==input.key);
        if(action==='ignore'){
          const finding=row.checks.filter(c=>c.hash&&['Passed','Failed'].includes(c.status)).flatMap(c=>c.findings).find(f=>f.rule?.key===input.key);
          if(!finding?.rule)throw new HttpError(400,'Only current editorial findings can be ignored.');
          rules.push(finding.rule);
        }else if(rules.length===row.exceptions.length)throw new HttpError(400,'Unknown exception.');
        await db.query('INSERT INTO story_exceptions VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET rules=excluded.rules',[id,JSON.stringify(rules)]);
        // Invalidate in-flight work, and recheck previously suppressed reports on revoke.
        await db.query(`UPDATE story_drafts SET plan=plan,checks=CASE WHEN $2 THEN
          (SELECT coalesce(jsonb_object_agg(key,value || '{"hash":""}'::jsonb),'{}') FROM jsonb_each(checks)) ELSE checks END WHERE id=$1`,[id,action==='revoke']);
      }
      return {saved:true};
    }
    if(action==='discard'||action==='delete'){
      if(!row.editing||!!row.live!==(action==='discard'))throw new HttpError(409,'Only unpublished work can be removed.');
      await discard(db,id);
      if(action==='delete')await db.query('DELETE FROM story_exceptions WHERE id=$1',[id]);
      if(action==='delete')await db.query("UPDATE catalog_jobs SET story_id=NULL,stage='deleted',pending_light=NULL,checkpoint=NULL WHERE story_id=$1",[id]);
      return {saved:true};
    }
    if(action==='archive'||action==='restore'){
      if(!row.live)throw new HttpError(409,'This story has never been published.');
      await db.query('SELECT pg_advisory_xact_lock(128014,44)');
      if(action==='archive'){
        const last=await db.query(`SELECT (s.content->>'storyLevel')::numeric AS level FROM stories s WHERE id=$1 AND
          (s.content->>'storyLevel')::numeric*2 IN (SELECT generate_series(1,12))
          AND NOT EXISTS(SELECT FROM stories t WHERE t.id<>s.id AND NOT t.archived
            AND (t.content->>'storyLevel')::numeric=(s.content->>'storyLevel')::numeric)`,[id]);
        if(last.rowCount)throw new HttpError(409,'Publish another story at level '+last.rows[0].level+' before archiving this one.');
      }
      await db.query('UPDATE stories SET archived=$2 WHERE id=$1',[id,action==='archive']);
      return {saved:true};
    }
    if(action!=='publish'||input.version!==row.version)throw new HttpError(400,'Select a version.');
    if(row.editing){
      if(!input.revision||input.revision!==row.revision||!ready(row.checks))throw new HttpError(409,'Review the current draft before publishing.');
      if((await db.query("SELECT FROM catalog_jobs WHERE story_id=$1 AND stage NOT IN ('published','deleted','completed','failed')",[id])).rowCount)
        throw new HttpError(409,'Wait for pending jobs before publishing.');
    }
    const story=row.story;
    await db.query(`INSERT INTO stories(id,title,content,created_at,publication) VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,content=excluded.content,publication=excluded.publication`,
      [id,story.title,JSON.stringify(story),Date.now(),row.version]);
    if(row.editing){
      await db.query('INSERT INTO story_versions SELECT id,version,content,image,dark_image FROM story_drafts WHERE id=$1',[id]);
      await db.query('INSERT INTO story_plans SELECT id,version,plan FROM story_drafts WHERE id=$1 AND plan IS NOT NULL',[id]);
      await db.query('DELETE FROM story_drafts WHERE id=$1',[id]);
    }
    await db.query('DELETE FROM story_art WHERE id=$1',[id]);
    await db.query(`INSERT INTO story_art(id,status,image,dark_image) SELECT id,'ready',image,dark_image FROM story_versions
      WHERE id=$1 AND version=$2 AND image IS NOT NULL`,[id,row.version]);
    await db.query(`INSERT INTO story_levels(id,counts) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET counts=excluded.counts`,[id,JSON.stringify(vocabularyCounts(story))]);
    return {published:row.version};
  });
}
