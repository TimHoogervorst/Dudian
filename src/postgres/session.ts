import { readerOrigin } from '../reader-origin.ts';
import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Pool, PoolClient } from 'pg';
import { accountEmail, accountName, accountPassword, createAccount, passwordHash, verifyPassword } from './accounts.ts';
import { transaction } from './database.ts';
import { HttpError } from '../store.ts';

export async function initializeAccount(client: PoolClient, id: string) {
  await client.query("SELECT set_config('dudian.account_id',$1,true)",[id]);
  await client.query('INSERT INTO reader_preferences(account_id,id,pinyin) VALUES($1,1,0) ON CONFLICT DO NOTHING',[id]);
  await client.query('INSERT INTO score_tracking(account_id,id,started_at) VALUES($1,1,$2) ON CONFLICT DO NOTHING',[id,Date.now()]);
  await client.query('INSERT INTO milestone_progress(account_id,id,reached,last_change) VALUES($1,1,0,0) ON CONFLICT DO NOTHING',[id]);
}

const cookieName = 'dudian_session';
const lifetime = 30 * 86400;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
function token(req: IncomingMessage) {
  return req.headers.cookie?.match(/(?:^|;\s*)dudian_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}
function cookie(res: ServerResponse, value: string, seconds: number) {
  const secure=readerOrigin.startsWith('https:') ? '; Secure' : '';
  res.setHeader('Set-Cookie',cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+seconds+secure);
}
export async function sessionAccount(pool: Pool|PoolClient, req: IncomingMessage) {
  const value = token(req);
  if (!value) return null;
  return (await pool.query(`SELECT a.id,a.username FROM sessions s JOIN accounts a ON a.id=s.account_id
    WHERE s.token_hash=$1 AND s.expires_at>now()`,[digest(value)])).rows[0] ?? null;
}
export async function authenticate(pool: Pool, path: string, req: IncomingMessage, res: ServerResponse, input: any) {
  if (path==='/api/logout') {
    const value=token(req);
    if (value) await pool.query('DELETE FROM sessions WHERE token_hash=$1',[digest(value)]);
    cookie(res,'',0);
    return {ok:true};
  }
  const setup=path==='/api/setup';
  if(setup && await sessionAccount(pool,req))throw new HttpError(409,'Sign out before setting up this account.');
  const username=typeof input?.username==='string'?input.username.trim():'';
  const password=accountPassword(input?.password);
  const raw=randomBytes(32).toString('hex');
  const account=await transaction(pool,async client=>{
    let account;
    if(setup){
      const target=await setupAccount(client,input?.token,true);
      const hash=await passwordHash(password);
      await client.query('UPDATE accounts SET password_hash=$1 WHERE id=$2',[hash,target.id]);
      await client.query('DELETE FROM password_setup WHERE account_id=$1',[target.id]);
      account=target;
    }else if (path==='/api/register') {
      const setting=await client.query('SELECT enabled FROM reader_registration WHERE id=1 FOR SHARE');
      if(!setting.rows[0]?.enabled)throw new HttpError(403,'Registration is closed.');
      account={id:await createAccount(client,username,input.email,password),username};
      await initializeAccount(client,account.id);
    } else {
      const row=(await client.query(`SELECT id,username,password_hash FROM accounts
        WHERE lower(username)=lower($1) OR lower(email)=lower($1) FOR SHARE`,[username])).rows[0];
      if (!row?.password_hash || !await verifyPassword(password,row.password_hash)) throw new HttpError(401,'Incorrect sign-in details.');
      account={id:row.id,username:row.username};
    }
    await client.query("DELETE FROM sessions WHERE account_id=$1 AND expires_at<=now()",[account.id]);
    await client.query("INSERT INTO sessions VALUES ($1,$2,now()+interval '30 days')",[digest(raw),account.id]);
    await client.query("SELECT set_config('dudian.account_id',$1,true)",[account.id]);
    const preference=await client.query('SELECT appearance FROM reader_preferences WHERE account_id=$1 AND id=1',[account.id]);
    return {username:account.username,appearance:preference.rows[0]?.appearance??'dark'};
  });
  cookie(res,raw,lifetime);
  return account;
}

export async function updateAccount(pool:Pool,req:IncomingMessage,id:string,input:any){
  const username=input?.username===undefined?null:accountName(input.username);
  const email=input?.email===undefined?null:accountEmail(input.email);
  const password=input?.password===undefined?null:accountPassword(input.password);
  if(password!==null && password!==input.confirmPassword)throw new HttpError(400,'The new passwords must match.');
  const raw=token(req);
  if(!raw)throw new HttpError(401,'Sign in to update your account.');
  const session=digest(raw);
  return transaction(pool,async client=>{
    const account=(await client.query('SELECT password_hash FROM accounts WHERE id=$1 FOR UPDATE',[id])).rows[0];
    const active=await client.query('SELECT 1 FROM sessions WHERE account_id=$1 AND token_hash=$2 AND expires_at>now()',[id,session]);
    if(!active.rowCount)throw new HttpError(401,'Sign in to update your account.');
    if(typeof input?.currentPassword!=='string' || input.currentPassword.length>256 ||
      !account?.password_hash || !await verifyPassword(input.currentPassword,account.password_hash))
      throw new HttpError(403,'Enter your current password to save changes.');
    const hash=password===null?null:await passwordHash(password);
    try{
      const saved=await client.query(`UPDATE accounts SET username=COALESCE($2,username),email=COALESCE($3,email),
        password_hash=COALESCE($4,password_hash) WHERE id=$1 RETURNING username,email`,[id,username,email,hash]);
      if(hash)await client.query('DELETE FROM sessions WHERE account_id=$1 AND token_hash<>$2',[id,session]);
      return saved.rows[0];
    }catch(error){
      if((error as {code?:string}).code==='23505')throw new HttpError(409,'That username or email is already in use.');
      throw error;
    }
  });
}

export async function setupAccount(client:Pool|PoolClient,raw:unknown,lock=false){
  if(typeof raw!=='string' || !/^[a-f0-9]{64}$/.test(raw))throw new HttpError(410,'This setup link is invalid or expired.');
  const query=`SELECT a.id,a.username FROM accounts a JOIN password_setup s ON s.account_id=a.id
    WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND a.password_hash IS NULL`;
  const result=await client.query(query+(lock?' FOR UPDATE OF a,s':''),[digest(raw)]);
  if(!result.rowCount)throw new HttpError(410,'This setup link is invalid or expired.');
  return result.rows[0];
}

export async function manageAccount(pool:Pool,operation:string,input:any){
  if(operation==='registration'){
    if(typeof input?.enabled!=='boolean')throw new HttpError(400,'Choose a registration setting.');
    await pool.query('UPDATE reader_registration SET enabled=$1 WHERE id=1',[input.enabled]);
    return {enabled:input.enabled};
  }
  return transaction(pool,async client=>{
    let id;
    if(operation==='reset-password'){
      const password=accountPassword(input?.password);
      if(typeof input?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(input.id))
        throw new HttpError(400,'Choose a learner account.');
      const result=await client.query('UPDATE accounts SET password_hash=$1 WHERE id=$2 AND password_hash IS NOT NULL',
        [await passwordHash(password),input.id]);
      if(!result.rowCount)throw new HttpError(404,'Active learner account unavailable.');
      await client.query('DELETE FROM sessions WHERE account_id=$1',[input.id]);
      return {ok:true};
    }
    if(operation==='create'){
      id=await createAccount(client,input?.username,input?.email,null);
      await initializeAccount(client,id);
    }else if(operation==='replace'){
      const row=await client.query('SELECT id FROM accounts WHERE username=$1 AND password_hash IS NULL FOR UPDATE',[input?.username]);
      if(!row.rowCount)throw new HttpError(409,'This account is unavailable for setup.');
      id=row.rows[0].id;
    }else throw new HttpError(404,'Unknown account operation.');
    const raw=randomBytes(32).toString('hex');
    await client.query(`INSERT INTO password_setup VALUES($1,$2,now()+interval '7 days')
      ON CONFLICT(account_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at`,[id,digest(raw)]);
    return {id,username:input.username.trim(),setupLink:readerOrigin+'/setup#'+raw};
  });
}
