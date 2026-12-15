import {queuedWrite,verifyProgress} from './reader-sync.ts';
import {recordVisit} from './visits.ts';
import {readReleaseHistory} from './release-history.ts';
import {serveGuest} from './guest.ts';
import {submitFeedback,storyActivity} from './feedback.ts';
import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import {reportFailure,startMonitoring} from './monitoring/node.ts';
import { allowedOrigin } from './reader-origin.ts';
import { body } from './http-body.ts';
import { readFileSync as readSecret } from 'node:fs';
import { type IncomingMessage,type ServerResponse } from 'node:http';
import { existsSync,readdirSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { ReadingStore,HttpError } from './store.ts';
import { database } from './postgres/database.ts';
import {catalogReadiness} from './catalog-readiness.ts';
import { LearnerDatabase } from './postgres/learner-database.ts';
import { authenticate,sessionAccount,setupAccount,manageAccount,updateAccount } from './postgres/session.ts';
import type { Pool } from 'pg';

const root = fileURLToPath(new URL('../',import.meta.url));
function files(subdir: string) {
  const dir = join(root,subdir);
  return existsSync(dir) ? readdirSync(dir).sort() : [];
}
export interface Context {
  req: IncomingMessage; res: ServerResponse; url: URL; store: ReadingStore;
  json: (status: number,value: unknown)=>void; body: ()=>Promise<any>;
}
declare module 'fastify' {
  interface FastifyRequest {learnerId:string|null}
}
type Handler = (ctx: Context)=>Promise<boolean> | boolean;
export async function createBackend(pool: Pool, adminSecret?:string, clock:()=>number=Date.now) {

  const features: Handler[] = [];
  const releaseVersion=readReleaseHistory(join(root,'releases'))[0].version;
  for (const file of files('src/features').filter(f=>f.endsWith('.ts'))) {
    const feature = await import(pathToFileURL(join(root,'src/features',file)).href);
    if (typeof feature.default === 'function') features.push(feature.default);
  }
  const app=Fastify({exposeHeadRoutes:false});
  await app.register(rateLimit,{
    global:false,max:1200,timeWindow:60_000,
    keyGenerator:request=>String(request.headers['x-reader-client-ip']??request.ip)
  });
  app.addHook('onRequest',app.rateLimit());
  // Feature handlers consume JSON and binary streams themselves.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*',(_request,stream,done)=>done(null,stream));
  const publicLimits=new Map(Object.entries({
    'GET /api/release-dismissal':120,'POST /api/release-dismissal':120,
    'POST /api/guest/check':120,'POST /api/visit':600,'GET /api/session':120,'GET /api/reader-count':120,'GET /api/registration':120,'GET /api/catalog-readiness':600,
    'POST /api/login':20,'POST /api/register':10,'POST /api/logout':60,
    'POST /api/setup-info':20,'POST /api/setup':10,'POST /api/feedback':20,'POST /api/story-activity':360
  }));
  const usage=new Map<string,number>();
  let windowEnd=0;
  app.decorateRequest('learnerId',null);
  app.addHook('onRequest',async(request,reply)=>{
    const req=request.raw;
    const path=decodeURIComponent(new URL(req.url??'/','http://localhost').pathname);
    if(!path.startsWith('/api/'))return;
    reply.header('Cache-Control','no-store');
    if(req.method!=='GET' && req.method!=='HEAD' && req.headers.origin && !allowedOrigin(req.headers.origin,req.headers['x-reader-host']))
      return reply.code(403).send({error:'Cross-origin writes are unavailable.'});
    const operation=req.method+' '+path;
    const guestRead=req.method==='GET' && path.startsWith('/api/guest/');
    const allowance=guestRead?600:publicLimits.get(operation);
    if(allowance!==undefined){
      const now=clock();
      if(now>=windowEnd){usage.clear();windowEnd=now+60_000;}
      const key=(guestRead?'guest reads':operation)+' '+(req.headers['x-reader-client-ip']??req.socket.remoteAddress);
      const count=usage.get(key)??0;
      if(count>=allowance){
        const wait=Math.ceil((windowEnd-now)/1000);
        reply.header('Retry-After',wait);
        return reply.code(429).send({error:'Too many requests. Try again in '+wait+' seconds.'});
      }
      usage.set(key,count+1);
      return;
    }
    let account;
    try{account=await sessionAccount(pool,req);}
    catch(error){reportFailure(error,'session','reader',req.url,req.headers['x-dudian-transfer']);return reply.code(503).send({error:'Reader temporarily unavailable'});}
    if(!account)return reply.code(401).send({error:'Sign in to open your reader.'});
    request.learnerId=account.id;
  });
  app.all('/*',async(request,reply)=>{
    reply.hijack();
    const started=performance.now();
    const req=request.raw,res=reply.raw;
    function json(status:number,value:unknown) {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
      res.end(JSON.stringify(value));
    }
    try {
      const url = new URL(req.url ?? '/','http://localhost');
      const path = decodeURIComponent(url.pathname);
      res.setHeader('X-Content-Type-Options','nosniff');
      const operation=req.method+' '+path;
      if(operation==='GET /api/release-dismissal' || operation==='POST /api/release-dismissal'){
        const account=await sessionAccount(pool,req);
        const guestIp=account?null:String(req.headers['x-reader-client-ip']??request.ip);
        const identity=[releaseVersion,account?.id??null,guestIp];
        if(req.method==='POST'){
          if((await body(req))?.version!==releaseVersion)throw new HttpError(409,'The installed release has changed.');
          await pool.query('INSERT INTO release_dismissals(version,account_id,guest_ip) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',identity);
          return json(200,{dismissed:true});
        }
        const result=account
          ? await pool.query('SELECT 1 FROM release_dismissals WHERE version=$1 AND account_id=$2',[releaseVersion,account.id])
          : await pool.query('SELECT 1 FROM release_dismissals WHERE version=$1 AND account_id IS NULL AND guest_ip=$2',[releaseVersion,guestIp]);
        return json(200,{version:releaseVersion,dismissed:result.rowCount===1});
      }
      if(operation==='POST /api/feedback'){await submitFeedback(pool,await body(req));return json(201,{});}
      if(operation==='POST /api/story-activity'){
        const input=await body(req);
        if(input?.event==='answer')throw new HttpError(400,'Submit a chapter answer.');
        return json(200,await storyActivity(pool,req,input));
      }
      if(operation==='POST /api/visit'){await recordVisit(pool,req,res,await body(req));return json(200,{});}
      if(operation==='GET /api/guest/features')return json(200,{css:files('public/features').filter(f=>f.endsWith('.css')),js:['art.js','generation.js','history.js','library.js','word-actions.js']});
      if(operation==='POST /api/guest/check' || (req.method==='GET' && path.startsWith('/api/guest/')))return await serveGuest(pool,{req,res,url,json});
      if(path.startsWith('/internal/admin/')){
        if(!adminSecret || req.headers.authorization!=='Bearer '+adminSecret)throw new HttpError(403,'Admin service required.');
        if(req.method!=='POST')throw new HttpError(405,'Method unavailable.');
        return json(200,await manageAccount(pool,path.slice('/internal/admin/'.length),await body(req)));
      }
      if(operation==='GET /api/registration')return json(200,(await pool.query('SELECT enabled FROM reader_registration WHERE id=1')).rows[0]);
      if(operation==='GET /api/catalog-readiness'){
        const {ready}=await catalogReadiness(pool);
        return json(200,{ready});
      }
      if(operation==='POST /api/setup-info'){
        const account=await setupAccount(pool,(await body(req))?.token);
        return json(200,{username:account.username,signedInAs:(await sessionAccount(pool,req))?.username??null});
      }
      if (path==='/api/session' && req.method==='GET') {
        const account=await sessionAccount(pool,req);
        if(!account)return json(200,{username:null});
        const db=new LearnerDatabase(pool,account.id);
        const preferences=await db.prepare('SELECT avatar,appearance,sync_owner,sync_revision FROM reader_preferences WHERE id=1').get();
        return json(200,{username:account.username,syncOwner:preferences?.sync_owner,syncRevision:preferences?.sync_revision,avatar:preferences?.avatar??'baobao',appearance:preferences?.appearance??'dark'});
      }
      if(operation==='GET /api/account')return json(200,(await pool.query('SELECT username,email FROM accounts WHERE id=$1',[request.learnerId])).rows[0]);
      if(operation==='POST /api/account')return json(200,await updateAccount(pool,req,request.learnerId!,await body(req)));
      if (path==='/api/reader-count' && req.method==='GET') {
        const result = await pool.query('SELECT count(*) AS total FROM accounts');
        return json(200,{count:Number(result.rows[0].total)});
      }
      if (req.method==='POST' && ['/api/login','/api/register','/api/logout','/api/setup'].includes(path)) {
        return json(200,await authenticate(pool,path,req,res,path==='/api/logout'?null:await body(req)));
      }
      if (path.startsWith('/api/')) {
        const store=new ReadingStore(new LearnerDatabase(pool,request.learnerId!));
        let response: {status:number,value:unknown} | undefined;
        const reply=(status:number,value:unknown)=>{response={status,value};};
        const ctx = {req,res,url,store,json:reply,body:()=>body(req)};
        const dispatch=async()=>{
          for(const feature of features)if(await feature(ctx))return true;
          return false;
        };
        const revision=req.headers['x-reader-revision'];
        let handled;
        if(typeof revision==='string' && req.method==='POST' && queuedWrite.test(path)){
          const input=await body(req);
          ctx.body=async()=>input;
          handled=await store.db.transaction(async()=>{
            await verifyProgress(store,revision,path,input);
            return dispatch();
          });
        }else handled=await dispatch();
        if(handled){
          if(response){
            res.setHeader('Server-Timing','server;dur='+(performance.now()-started).toFixed(1)+', db;dur='+store.db.queryMillis.toFixed(1));
            json(response.status,response.value);
          }
          return;
        }
        if (path==='/api/features' && req.method==='GET') {
          const assets=files('public/features');
          return json(200,{js:assets.filter(f=>f.endsWith('.js')),css:assets.filter(f=>f.endsWith('.css'))});
        }
        return json(404,{error:'Unknown API endpoint.'});
      }
      if (req.method!=='GET' && req.method!=='HEAD') return json(405,{error:'Method unavailable.'});
      const loginPage = path==='/login' || path==='/login.html';
      if (loginPage || path==='/' || path==='/index.html') {
        if(!(await catalogReadiness(pool)).ready){
          res.writeHead(409,{'X-Catalog-Setup':'required','Cache-Control':'no-store'});
          return res.end();
        }
        const account = await sessionAccount(pool,req);
        res.setHeader('Cache-Control','no-store');
        if ((loginPage && account) || (!loginPage && !account && !url.searchParams.has('explore'))) {
          // Browsers carry the original reader fragment across this redirect.
          res.writeHead(302,{Location:account?'/':'/login'});
          return res.end();
        }
      }
      if(loginPage || path==='/' || path==='/index.html'){res.writeHead(204);return res.end();}
      return json(404,{error:'Unknown endpoint.'});
    } catch (e) {
      if(((e as HttpError)?.status??500)>=500)
        reportFailure(e,'request',req.url?.startsWith('/internal/admin/')?'admin':'reader',req.url,req.headers['x-dudian-transfer']);
      if (res.headersSent) { console.error('Reader request:',(e as Error).message); return; }
      const error = e as Error & { status?:number };
      if (!error.status) console.error('Reader request:', error.message);
      json(error.status ?? 500,{error:error.status ? error.message : 'Unable to process request.'});
    }
  });
  await app.ready();
  return app;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  await startMonitoring('backend');
  const secret=readSecret(process.env.ADMIN_SERVICE_SECRET_FILE!,'utf8').trim();
  const app=await createBackend(database(),secret);
  await app.listen({port:Number(process.env.PORT??3002),host:process.env.HOST??'0.0.0.0'});
}
