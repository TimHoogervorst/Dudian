import {eligible} from './practice.ts';
import {writingGuidance,reviewStage,textApproved} from './review.ts';
import {loadVersion,versionAction,ensureDraft} from './versions.ts';
import {createServer} from 'node:http';
import {visitReport} from '../visits.ts';
import {browserMonitoringScript,monitoringConfig,reportFailure,startMonitoring} from '../monitoring/node.ts';
import {pbkdf2Sync,randomBytes,timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import type {Pool} from 'pg';
import {database,transaction} from '../postgres/database.ts';
import {LearnerDatabase} from '../postgres/learner-database.ts';
import {HttpError,ReadingStore,type Story} from '../store.ts';
import {questionLanguages} from '../question-language.ts';
import {body} from '../http-body.ts';
import {generationWorker} from '../generation-job.ts';
import {provider} from './provider.ts';
import {commitEditor,edition,focusWords,queueEditorJob} from './story-editor.ts';
import {backupStatus,saveBackupSettings,requestBackup,requestRestore} from './backups.ts';
import {inbox,storyStatistics} from './reader-feedback.ts';
import {fork} from 'node:child_process';
import {imageType} from '../cover-art.ts';
import {catalogArt as art} from './art.ts';
import {deleteCatalogStory,fillTranslations} from './stories.ts';
import {insights,listCatalogStories} from './insights.ts';
import {enqueueBatch,enqueueAction,jobHistory} from './job-history.ts';
import {catalogWorker,enqueue,fillCatalog,startupStatus} from './jobs.ts';
import type {CandidateWriter} from '../story-generation.ts';

const assets=new Map([
  ['/story-editor.js','admin/story-editor.js'],
  ['/focus-deck.js','admin/focus-deck.js'],
  ['/builder.css','public/features/generation.css'],
  ['/','admin/index.html'],['/admin.js','admin/admin.js'],['/admin.css','admin/style.css'],
  ['/style.css','public/style.css'],['/icons.js','public/icons.js'],['/art/dudian-logo.png','docs/dudian-logo.png']
]);
export async function createAdmin(pool:Pool,username:string,password:string,write?:CandidateWriter){
  if(!username || !password)throw Error('Set ADMIN_USERNAME and ADMIN_PASSWORD before starting the admin center.');
  const passwordKdfIterations=210000;
  const passwordKdfKeyLength=32;
  const passwordKdfSalt='admin:'+username;
  const digest=(s:string)=>pbkdf2Sync(s,passwordKdfSalt,passwordKdfIterations,passwordKdfKeyLength,'sha512');
  // Shared artwork helpers access catalog tables only. This scope has no learner account.
  const store=new ReadingStore(new LearnerDatabase(pool,'00000000-0000-0000-0000-000000000000',true));
  await pool.query("UPDATE story_art SET status='failed',error='Drawing was interrupted. Retry the illustration.' WHERE status='drawing'");
  await pool.query("UPDATE story_art SET dark_job=NULL,dark_error='Dark illustration was interrupted. Retry it.' WHERE dark_job IS NOT NULL");
  const stop=catalogWorker(pool,store,write);
  const legacy=generationWorker(pool,write);
  const sessions=new Map<string,number>();
  const monitoring=monitoringConfig('admin');
  const connectPolicy=monitoring?"connect-src 'self' "+new URL(monitoring.dsn).origin+"; ":'';
  const server=createServer(async(req,res)=>{
    const json=(code:number,value:unknown)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',connectPolicy+"default-src 'self'; img-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    try{
      const url=new URL(req.url??'/','http://localhost');
      if(url.pathname==='/monitor.js' && req.method==='GET'){
        res.setHeader('Content-Type','text/javascript');
        res.end(await browserMonitoringScript('admin'));return;
      }
      const file=assets.get(url.pathname);
      if(file && req.method==='GET'){
        const bytes=await readFile(new URL('../../'+file,import.meta.url));
        res.writeHead(200,{'Content-Type':file.endsWith('.png')?'image/png':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html; charset=utf-8'});res.end(bytes);return;
      }
      if(req.method==='POST' && req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)
        throw new HttpError(403,'Open the admin center to make changes.');
      if(url.pathname==='/api/login' && req.method==='POST'){
        const input=await body(req);
        if(typeof input?.username!=='string'||typeof input?.password!=='string'||!timingSafeEqual(digest(input.username),digest(username))||
          !timingSafeEqual(digest(input.password),digest(password)))throw new HttpError(401,'Incorrect administrator credentials.');
        for(const [key,end] of sessions)if(end<=Date.now())sessions.delete(key);
        const token=randomBytes(32).toString('hex');sessions.set(token,Date.now()+8*3600000);json(200,{token});return;
      }
      const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]??'';
      if((sessions.get(token)??0)<=Date.now())throw new HttpError(401,'Administrator sign-in required.');
      if(req.method==='POST' && url.pathname==='/api/logout'){sessions.delete(token);json(200,{});return;}
      if(req.method==='GET' && url.pathname==='/api/stories'){json(200,await listCatalogStories(pool,true));return;}
      if(req.method==='GET' && url.pathname==='/api/insights'){json(200,await insights(pool));return;}
      if(req.method==='GET' && url.pathname==='/api/story-statistics'){json(200,await storyStatistics(pool));return;}
      if(req.method==='GET' && url.pathname==='/api/inbox'){json(200,await inbox(pool));return;}
      if(req.method==='GET' && url.pathname==='/api/inbox/count'){
        const count=await pool.query("SELECT (SELECT count(*) FROM reader_feedback WHERE NOT resolved)+(SELECT count(*) FROM story_requests WHERE status='requested') AS total");
        json(200,{count:Number(count.rows[0].total)});return;
      }
      const feedback=/^\/api\/inbox\/([a-f0-9-]{36})$/.exec(url.pathname);
      if(req.method==='POST' && feedback){
        const {resolved}=await body(req)??{};
        if(typeof resolved!=='boolean')throw new HttpError(400,'Choose an inbox status.');
        const result=await pool.query('UPDATE reader_feedback SET resolved=$2 WHERE id=$1',[feedback[1],resolved]);
        if(!result.rowCount)throw new HttpError(404,'Feedback no longer available.');
        json(200,{});return;
      }
      if(req.method==='GET' && url.pathname==='/api/requests'){
        json(200,(await pool.query(`SELECT r.id,a.username,r.level_step,r.status,r.created_at
          FROM story_requests r JOIN accounts a ON a.id=r.account_id
          ORDER BY (r.status='requested') DESC,r.created_at DESC,r.id`)).rows);return;
      }
      const request=/^\/api\/requests\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(url.pathname);
      if(req.method==='POST' && request){
        const status=(await body(req))?.status;
        if(status!=='completed'&&status!=='cancelled')throw new HttpError(400,'Choose Complete or Cancel.');
        const result=await pool.query("UPDATE story_requests SET status=$2 WHERE id=$1 AND status='requested'",[request[1],status]);
        if(!result.rowCount)throw new HttpError(409,'This request is no longer pending.');
        json(200,{});return;
      }
      if(req.method==='GET' && url.pathname==='/api/visits'){
        const page=Number(url.searchParams.get('page')??0);
        if(!Number.isSafeInteger(page) || page<0 || page>1_000_000)throw new HttpError(400,'Choose a valid visit history page.');
        json(200,await visitReport(pool,page));return;
      }
      if(req.method==='GET' && url.pathname==='/api/users'){
        json(200,(await pool.query(`SELECT a.id,a.username,left(a.email,1)||'…@'||split_part(a.email,'@',2) AS masked_email,
          p.id IS NOT NULL AS pending FROM accounts a
          LEFT JOIN pending_accounts p ON a.id=p.id ORDER BY lower(a.username)`)).rows);return;
      }
      if(req.method==='POST' && url.pathname==='/api/users/delete'){
        const {id,username}=await body(req)??{};
        if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)||typeof username!=='string')
          throw new HttpError(400,'Choose a learner account.');
        await transaction(pool,async client=>{
          await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[id]);
          const removed=await client.query('DELETE FROM accounts WHERE id=$1 AND username=$2',[id,username]);
          if(!removed.rowCount)throw new HttpError(404,'Learner account no longer exists.');
        });
        json(200,{});return;
      }
      if(req.method==='GET' && url.pathname==='/api/registration'){
        json(200,(await pool.query('SELECT enabled FROM reader_registration WHERE id=1')).rows[0]);return;
      }
      const accountOperation=new Map([['/api/users','create'],['/api/users/setup-link','replace'],
        ['/api/users/reset-password','reset-password'],['/api/registration','registration']]).get(url.pathname);
      if(req.method==='POST' && accountOperation){
        const secret=await readFile(process.env.ADMIN_SERVICE_SECRET_FILE!,'utf8');
        const result=await fetch(new URL('/internal/admin/'+accountOperation,process.env.BACKEND_URL),{
          method:'POST',headers:{Authorization:'Bearer '+secret.trim(),'Content-Type':'application/json'},
          body:JSON.stringify(await body(req))
        });
        json(result.status,await result.json());return;
      }
      if(req.method==='POST' && url.pathname==='/api/jobs'){json(202,await enqueue(pool,await body(req)));return;}
      if(req.method==='POST' && url.pathname==='/api/job-batches'){json(202,await enqueueBatch(pool,await body(req)));return;}
      if(url.pathname==='/api/backups' && req.method==='GET'){json(200,await backupStatus(pool));return;}
      if(url.pathname==='/api/backups' && req.method==='POST'){await saveBackupSettings(pool,await body(req));json(200,await backupStatus(pool));return;}
      if(url.pathname==='/api/backups/run' && req.method==='POST'){await requestBackup(pool);json(202,await backupStatus(pool));return;}
      if(url.pathname==='/api/backups/restore' && req.method==='POST'){
        await requestRestore((await body(req))?.archive);json(202,{queued:true});return;
      }
      if(url.pathname==='/api/generation-settings'){
        if(req.method==='GET'){
          json(200,(await pool.query('SELECT concurrency FROM catalog_generation_settings WHERE id=1')).rows[0]);return;
        }
        if(req.method==='POST'){
          const concurrency=(await body(req))?.concurrency;
          if(!Number.isInteger(concurrency)||concurrency<1||concurrency>12)
            throw new HttpError(400,'Choose a whole number from 1 to 12.');
          json(200,(await pool.query('UPDATE catalog_generation_settings SET concurrency=$1 WHERE id=1 RETURNING concurrency',[concurrency])).rows[0]);return;
        }
      }
      if(url.pathname==='/api/catalog-readiness'){
        if(req.method==='GET'){json(200,await startupStatus(pool));return;}
        if(req.method==='POST'){json(202,await fillCatalog(pool));return;}
      }
      const retry=/^\/api\/jobs\/([a-f0-9-]{36})\/retry$/.exec(url.pathname);
      if(req.method==='POST' && retry){
        // A fresh parent keeps earlier child attempts out of the live progress count.
        const failed=(await pool.query(`SELECT j.story_id,j.request,d.version FROM catalog_jobs j
          LEFT JOIN story_drafts d ON d.id=j.story_id WHERE j.id=$1 AND j.stage='failed'
          AND j.request->>'action' IN ('review','review-check')`,[retry[1]])).rows[0];
        if(failed){
          if(!failed.version)throw new HttpError(409,'Draft no longer available.');
          const {chapter,only,question}=failed.request;
          json(202,await enqueueAction(pool,failed.story_id,'review',undefined,{version:failed.version,chapter,only,question,retry:true}));
          return;
        }
        const result=await pool.query("UPDATE catalog_jobs SET stage='queued',detail=NULL,error=NULL WHERE id=$1 AND stage='failed' RETURNING id",[retry[1]]);
        if(!result.rowCount)throw new HttpError(409,'Only a failed job can be retried.');
        json(202,result.rows[0]);return;
      }
      if(req.method==='GET' && url.pathname==='/api/jobs'){
        json(200,await jobHistory(pool,Number(url.searchParams.get('page')??1),url.searchParams.get('group')??undefined));return;
      }
      const editor=/^\/api\/stories\/([^/]+)\/editor(?:\/(check-edits|revise-passage|commit|jobs\/([a-f0-9-]{36})))?$/.exec(url.pathname);
      if(editor){
        const id=decodeURIComponent(editor[1]);
        if(!editor[2] && req.method==='GET'){
          const selected=await loadVersion(pool,id,Number(url.searchParams.get('version'))||undefined);
          const {story}=selected;
          const feedback=await pool.query("SELECT id,message,context,resolved FROM reader_feedback WHERE story_id=$1 AND kind='story' ORDER BY created_at DESC",[id]);
          const active=await pool.query("SELECT id FROM catalog_jobs WHERE story_id=$1 AND request->>'action' IS DISTINCT FROM 'review-check' AND stage NOT IN ('completed','published','deleted','failed') ORDER BY created_at DESC LIMIT 1",[id]);
          json(200,{...selected,textApproved:textApproved(selected.checks),practiceOptions:story.chapters.map((c,i)=>c.questions?.some(q=>q.reviewRound)?eligible(story,i):[]),guidance:writingGuidance(story),checks:selected.checks.map(({input,...check})=>({...check,stage:reviewStage(check.key)})),edition:edition(story),words:focusWords(story),feedback:feedback.rows,activeJob:active.rows[0]?.id});return;
        }
        if(editor[3] && req.method==='GET'){
          const job=(await pool.query(`SELECT stage,detail,error,checkpoint->'result' AS result,
            (SELECT jsonb_agg(jsonb_build_object('id',id,'key',request->>'only','stage',stage,'detail',detail) ORDER BY created_at,id)
             FROM catalog_jobs WHERE batch_id=$2 AND request->>'action'='review-check') AS children
            FROM catalog_jobs WHERE story_id=$1 AND id=$2`,[id,editor[3]])).rows[0];
          if(!job)throw new HttpError(404,'Job unavailable.');
          json(200,job);return;
        }
        if(req.method==='POST' && editor[2]==='commit'){json(200,await commitEditor(pool,id,(await body(req))?.job));return;}
        if(req.method==='POST' && ['check-edits','revise-passage'].includes(editor[2])){json(202,await queueEditorJob(pool,id,editor[2],await body(req)));return;}
      }
      const manage=/^\/api\/stories\/([^/]+)\/(draft|fix|improve|ignore|revoke|undo|publish|archive|restore|discard|review|delete|regenerate-practice|regenerate-questions|regenerate-artwork|fill-translations)$/.exec(url.pathname);
      if(req.method==='POST' && manage){
        const id=decodeURIComponent(manage[1]);
        if(['draft','ignore','revoke','undo','publish','discard','archive','restore'].includes(manage[2]))json(200,await versionAction(pool,id,manage[2],await body(req)));
        else if(manage[2]==='delete'){await deleteCatalogStory(pool,id);json(200,{deleted:true});}
        else if(manage[2]==='fill-translations')json(200,await fillTranslations(pool,id,write));
        else {const options=await body(req)??{};json(202,await enqueueAction(pool,id,manage[2],options.id,options));}
        return;
      }
      if(req.method==='GET' && url.pathname==='/api/story'){
        const story=await pool.query('SELECT content FROM stories WHERE id=$1',[url.searchParams.get('id')]);
        if(!story.rowCount)throw new HttpError(404,'Story unavailable.');
        const content:Story=story.rows[0].content;
        json(200,{...content,chapters:content.chapters.map(c=>({...c,checks:c.questions?.filter(q=>!q.reviewRound).map(q=>{
          const languages=questionLanguages(content.storyLevel,q);
          return {prompt:q.prompt[languages.prompt],choices:q.choices.map(part=>part[languages.choices]),correct:q.correct};
        })}))});return;
      }
      const image=/^\/api\/stories\/([^/]+)\/art\/image$/.exec(url.pathname);
      if(image&&req.method==='GET'){
        const id=decodeURIComponent(image[1]),version=Number(url.searchParams.get('version'))||null;
        const row=(await pool.query(`SELECT CASE WHEN $3 THEN coalesce(dark_image,image) ELSE image END image FROM story_drafts WHERE id=$1 AND ($2::integer IS NULL OR version=$2)
          UNION ALL SELECT CASE WHEN $3 THEN coalesce(dark_image,image) ELSE image END FROM story_versions WHERE id=$1 AND version=$2 LIMIT 1`,[id,version,url.searchParams.get("appearance")==="dark"])).rows[0];
        if(row?.image){
          res.writeHead(200,{'Content-Type':imageType(row.image),'Cache-Control':'no-store'});res.end(row.image);return;
        }
      }
      const ctx={req,res,url,json,store,body:()=>body(req)};
      if(await provider(ctx)||await art(ctx,id=>enqueueAction(pool,id,'regenerate-artwork'),id=>transaction(pool,db=>ensureDraft(db,id))))return;
      throw new HttpError(404,'Unknown admin endpoint.');
    }catch(e){
      if(!(e instanceof HttpError) || e.status>=500)reportFailure(e,'request','admin');
      if(!res.headersSent)json(e instanceof HttpError?e.status:500,{error:e instanceof HttpError?e.message:'Unable to complete the admin request.'});
      if(!(e instanceof HttpError))console.error(e);
    }
  });
  server.once('close',()=>{void stop();void legacy();});
  return server;
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  await startMonitoring('admin');
  const app=await createAdmin(database(),process.env.ADMIN_USERNAME??'',process.env.ADMIN_PASSWORD??'');
  if(process.env.BACKUP_DIR){
    const worker=new URL('../../scripts/reader-backup.mjs',import.meta.url);
    let child:ReturnType<typeof fork>;
    let retry:ReturnType<typeof setTimeout>;
    let closing=false;
    function start(){
      child=fork(worker,['schedule'],{execArgv:[]});
      child.once('error',error=>{reportFailure(error,'backup','admin');console.error('Backup scheduler:',error);});
      child.once('close',()=>{if(!closing)retry=setTimeout(start,5000);});
    }
    app.once('close',()=>{closing=true;clearTimeout(retry);child.kill();});
    start();
  }
  app.listen(Number(process.env.PORT??3001),process.env.HOST??'127.0.0.1');
}
