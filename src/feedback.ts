import {createHmac} from 'node:crypto';
import type {IncomingMessage} from 'node:http';
import type {Pool} from 'pg';
import {sessionAccount} from './postgres/session.ts';
import {HttpError} from './store.ts';

function field(value:unknown,limit:number){
  if(value==null)return '';
  if(typeof value!=='string'||value.length>limit)throw new HttpError(400,'Check the feedback fields.');
  return value.trim();
}

export async function submitFeedback(pool:Pool,input:any){
  const kind=input?.kind,message=field(input?.message,4000);
  if(!['app','story','feature'].includes(kind)||!message)throw new HttpError(400,'Choose a feedback type and write a comment.');
  const source=input.context??{};
  const storyId=field(source.storyId,256)||null;
  if(kind==='story'&&!storyId)throw new HttpError(400,'Choose a story.');
  const context:Record<string,string|number>={};
  for(const name of ['paragraph','quoteOffset','paragraphOffset']){
    if(Number.isSafeInteger(source[name])&&source[name]>=0)context[name]=source[name];
  }
  for(const name of ['page','title','chapter','quote','sentence','pinyin']){
    context[name]=field(source[name],name==='page'?120:12000);
  }
  if(storyId){
    const row=(await pool.query(`SELECT coalesce(v.content->>'title',s.title) title,coalesce(v.version,s.publication) version
      FROM stories s LEFT JOIN story_versions v ON v.id=s.id AND v.version=$2 WHERE s.id=$1`,[storyId,Number.isSafeInteger(source.version)?source.version:null])).rows[0];
    if(!row)throw new HttpError(404,'Story no longer available.');
    context.title=row.title;context.version=row.version;
  }
  const id=input.requestId;
  if(typeof id!=='string'||!/^[a-f0-9]{32}$/i.test(id))throw new HttpError(400,'Open the feedback form and try again.');
  await pool.query('INSERT INTO reader_feedback(id,kind,message,context,story_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[id,kind,message,context,storyId]);
}

export async function storyActivity(pool:Pool,req:IncomingMessage,input:any){
  const storyId=field(input?.storyId,256),event=input?.event;
  if(!storyId||!['open','start','answer','finish','rating','status'].includes(event))throw new HttpError(400,'Unknown story activity.');
  const account=await sessionAccount(pool,req);
  if(account && event==='answer')return {};
  if(account && !['open','start'].includes(event))throw new HttpError(400,'Use the learner story controls.');
  const {rows}=await pool.query('SELECT guest_secret FROM feedback_settings WHERE id=1 AND EXISTS(SELECT FROM stories WHERE id=$1)',[storyId]);
  if(!rows.length)throw new HttpError(404,'Story no longer available.');
  const address=String(req.headers['x-reader-client-ip']??req.socket.remoteAddress??'');
  const key=account?.id??createHmac('sha256',rows[0].guest_secret).update(JSON.stringify([storyId,address])).digest('hex');
  if(event==='rating'){
    if(!['up','down'].includes(input.rating))throw new HttpError(400,'Choose a rating.');
    const saved=await pool.query('UPDATE story_activity SET rating=$3 WHERE story_id=$1 AND reader_key=$2 AND finished',[storyId,key,input.rating]);
    if(!saved.rowCount)throw new HttpError(409,'Finish the story to rate it.');
    return {rating:input.rating};
  }
  if(event==='status')return (await pool.query('SELECT finished,rating FROM story_activity WHERE story_id=$1 AND reader_key=$2',[storyId,key])).rows[0]??{};
  if(event==='finish'){
    const saved=await pool.query('UPDATE story_activity SET finished=true WHERE story_id=$1 AND reader_key=$2 AND started',[storyId,key]);
    if(!saved.rowCount)throw new HttpError(409,'Start reading the story first.');
    return {};
  }
  await pool.query(`INSERT INTO story_activity(story_id,reader_key,guest,account_id,started,answered)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(story_id,reader_key) DO UPDATE SET
    started=story_activity.started OR excluded.started, answered=story_activity.answered OR excluded.answered`,
    [storyId,key,!account,account?.id,event!=='open',event==='answer']);
  return {};
}
