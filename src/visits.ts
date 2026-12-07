import {randomUUID} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Pool} from 'pg';
import {sessionAccount} from './postgres/session.ts';
import {readerOrigin} from './reader-origin.ts';
import {transaction} from './postgres/database.ts';

export async function recordVisit(pool:Pool,req:IncomingMessage,res:ServerResponse,input:any){
  const cookie=req.headers.cookie?.match(/(?:^|;\s*)dudian_visit=([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:;|$)/)?.[1];
  const ua=String(req.headers['user-agent']??'');
  const browser=/Edg\//.test(ua)?'Edge':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'Other';
  const screen=['phone','tablet','desktop'].includes(input?.screen)?input.screen:'unknown';
  const ip=String(req.headers['x-reader-client-ip']??req.socket.remoteAddress??'');
  const row=await transaction(pool,async db=>{
    // Serialize check-ins from tabs sharing a cookie across identity transitions.
    if(cookie)await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))',[cookie]);
    const account=await sessionAccount(db,req);
    const prior=cookie && (await db.query(`SELECT id,account,account_id,last_seen>now()-interval '30 minutes' AS recent
      FROM reader_visits WHERE browser_session=$1`,[cookie])).rows[0];
    const events=[input?.event==='explore',input?.event==='story',Boolean(account)&&input?.event==='signin',Boolean(account)&&input?.event==='register'];
    if(prior?.recent && prior.account===Boolean(account) && prior.account_id===(account?.id??null)){
      return (await db.query(`UPDATE reader_visits SET last_seen=clock_timestamp(),browser=$1,screen=$2,ip=$3,
        explored=explored OR $4,opened=opened OR $5,signed_in=signed_in OR $6,registered=registered OR $7
        WHERE id=$8 RETURNING browser_session`,[browser,screen,ip,...events,prior.id])).rows[0];
    }
    if(prior)await db.query('UPDATE reader_visits SET browser_session=NULL WHERE id=$1',[prior.id]);
    const session=prior?.recent?cookie:randomUUID();
    return (await db.query(`INSERT INTO reader_visits(id,browser_session,account_id,username,account,browser,screen,ip,
      explored,opened,signed_in,registered,first_seen,last_seen)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,statement_timestamp(),statement_timestamp())
      RETURNING browser_session`,
      [randomUUID(),session,account?.id??null,account?.username??null,Boolean(account),browser,screen,ip,...events])).rows[0];
  });
  res.setHeader('Set-Cookie','dudian_visit='+row.browser_session+'; Path=/; HttpOnly; SameSite=Lax; Max-Age=1800'+(readerOrigin.startsWith('https:')?'; Secure':''));
}

export async function visitReport(pool:Pool,page:number){
  const [live,history]=await Promise.all([
    pool.query(`SELECT username,ip,browser,screen,first_seen,last_seen FROM reader_visits
      WHERE browser_session IS NOT NULL AND ip IS NOT NULL AND last_seen>now()-interval '90 seconds'
      ORDER BY last_seen DESC,id DESC`),
    pool.query(`SELECT first_seen,last_seen,browser,screen,account,username,ip,explored,opened,signed_in,registered
      FROM reader_visits ORDER BY first_seen DESC,id DESC LIMIT 51 OFFSET $1`,[page*50])
  ]);
  return {current:live.rows,history:history.rows.slice(0,50),more:history.rows.length>50};
}
