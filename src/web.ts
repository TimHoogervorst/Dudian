import {createServer,request as forward} from 'node:http';
import {isIP} from 'node:net';
import {createReadStream,readFileSync} from 'node:fs';
import {stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {browserMonitoringScript,reportFailure,startMonitoring} from './monitoring/node.ts';
import {transferRequest} from './monitoring/transfer.ts';
import {readReleaseHistory} from './release-history.ts';

const root=fileURLToPath(new URL('../',import.meta.url));
const assets=resolve(root,'public');
const ankiAssets=new Map([
  ['/anki/dom.js','linkedom/worker.js'],
  ['/anki/zip.js','fflate/umd/index.js'], ['/anki/zstd.js','fzstd/umd/index.js'],
  ['/anki/sql.js','@sqlite.org/sqlite-wasm/dist/index.mjs'], ['/anki/sqlite3.wasm','@sqlite.org/sqlite-wasm/dist/sqlite3.wasm']
]);
const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
const protectedPages=new Set(['/','/index.html','/login','/login.html']);
export function createWeb(upstream:string){
  const backend=new URL(upstream);
  const releases=readReleaseHistory(resolve(root,'releases'));
  const releaseHistory=JSON.stringify(releases);
  const readerPage=readFileSync(resolve(assets,'index.html'),'utf8').replaceAll('{{releaseVersion}}',releases[0].version);
  return createServer(async(req,res)=>{
    const unavailable=()=>{
      if(res.headersSent){res.destroy();return;}
      if(req.url?.startsWith('/api/')){
        res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(JSON.stringify({error:'Reader temporarily unavailable'}));return;
      }
      res.writeHead(503,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
      res.end('<!doctype html><title>Reader temporarily unavailable</title><main><h1>Reader temporarily unavailable</h1><button onclick="location.reload()">Retry</button></main>');
    };
    try{
      const url=new URL(req.url??'/','http://localhost');
      const path=decodeURIComponent(url.pathname);
      if(path==='/release-history.json' && (req.method==='GET' || req.method==='HEAD')){
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(req.method==='HEAD'?undefined:releaseHistory);return;
      }
      if(path==='/monitor.js' && req.method==='GET'){
        res.setHeader('Content-Type','text/javascript');
        res.setHeader('Cache-Control','no-store');
        res.end(await browserMonitoringScript('reader'));return;
      }
      if(path.includes('\\') || path.includes('//') || path.split('/').some(segment=>segment==='.'||segment==='..')){
        res.writeHead(404);res.end();return;
      }
      const asset=async(waiting=false)=>{
        const dependency=ankiAssets.get(path);
        if(dependency){
          res.setHeader('Content-Type',path.endsWith('.wasm')?'application/wasm':'text/javascript');
          if(req.method==='HEAD')res.end();
          else createReadStream(resolve(root,'node_modules',dependency)).on('error',()=>res.destroy()).pipe(res);
          return;
        }
        const artwork=path==='/art/tea-shop.png'?'Street Talk reading week dashboard-2.png':path==='/art/dudian-logo.png'?'dudian-logo.png':null;
        const page=waiting?'/catalog-setup.html':path==='/'?'/index.html':path==='/login'?'/login.html':path==='/setup'?'/setup.html':path;
        const file=artwork?resolve(root,'docs',artwork):resolve(assets,'.'+page);
        if((!artwork&&!file.startsWith(assets+sep)) || !(await stat(file).catch(()=>null))?.isFile()){
          res.writeHead(404);res.end();return;
        }
        res.setHeader('Content-Type',mime[extname(file)]??'application/octet-stream');
        if(/\.(png|webp|svg|woff2)$/.test(file)){
          const {mtimeMs,size}=await stat(file);
          const tag='W/"'+mtimeMs+'-'+size+'"';
          res.setHeader('ETag',tag);
          res.setHeader('Cache-Control','private, max-age=86400');
          if(req.headers['if-none-match']===tag){res.writeHead(304);res.end();return;}
        }
        if(req.method==='HEAD')res.end();
        else if(page==='/index.html')res.end(readerPage);
        else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
      };
      res.setHeader('X-Content-Type-Options','nosniff');
      if(!path.startsWith('/api/') && !protectedPages.has(path)){
        if(req.method!=='GET' && req.method!=='HEAD'){res.writeHead(405);res.end();return;}
        return await asset();
      }
      const peer=(req.socket.remoteAddress??'').replace(/^::ffff:/,'');
      const forwarded=String(req.headers['x-forwarded-for']??'').split(',').at(-1)?.trim()??'';
      const trusted=(process.env.TRUSTED_PROXY_IPS??'').split(',').map(ip=>ip.trim()).includes(peer);
      const headers:Record<string,string>={'x-reader-client-ip':trusted&&isIP(forwarded)?forwarded:peer};
      for(const name of ['content-type','content-length','cookie','origin','accept','user-agent']){
        const value=req.headers[name];if(typeof value==='string')headers[name]=value;
      }
      headers['x-reader-host']=req.headers.host??'';
      if(typeof req.headers['x-reader-revision']==='string')headers['x-reader-revision']=req.headers['x-reader-revision'];
      const transfer=transferRequest(path,req.headers['x-dudian-transfer']);
      if(transfer)headers['x-dudian-transfer']=JSON.stringify(transfer);
      const proxy=forward(backend,{method:req.method,path:url.pathname+url.search,headers},up=>{
        if(protectedPages.has(path)&&up.headers['x-catalog-setup']==='required'){
          up.resume();res.setHeader('Cache-Control','no-store');void asset(true).catch(unavailable);return;
        }
        if(protectedPages.has(path)&&up.statusCode===204){
          up.resume();res.setHeader('Cache-Control','no-store');void asset().catch(unavailable);return;
        }
        if(protectedPages.has(path)&&(up.statusCode??500)>=500){up.resume();unavailable();return;}
        res.writeHead(up.statusCode??502,up.headers);up.on('error',()=>res.destroy()).pipe(res);
      });
      if(protectedPages.has(path))proxy.setTimeout(10000,()=>proxy.destroy(new Error('Session check timed out')));
      proxy.on('error',error=>{
        if(!res.destroyed)reportFailure(error,'proxy','reader',req.url,req.headers['x-dudian-transfer']);
        unavailable();
      });
      res.on('close',()=>{if(!res.writableEnded)proxy.destroy();});
      req.pipe(proxy);
    }catch{if(!res.headersSent){res.writeHead(400);res.end();}}
  });
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  await startMonitoring('reader');
  createWeb(process.env.BACKEND_URL??'http://localhost:3002').listen(Number(process.env.PORT??3000),process.env.HOST??'0.0.0.0');
}
