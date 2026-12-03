import readArt from '../features/art.ts';
import type { Context } from '../server.ts';
import { HttpError } from '../store.ts';
import { artSettings,setArtSettings,imageType,imageLimit,generateDarkArtwork,artworkPairRenderer } from '../cover-art.ts';
import type { IncomingMessage } from 'node:http';
import { workerOnline,coverWorkerModels } from '../subscription-art.ts';
import { imageModels } from '../cover-art.ts';

async function upload(req:IncomingMessage) {
  const chunks:Buffer[]=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>imageLimit)throw new HttpError(413,'Choose an image smaller than 12 MB.');
    chunks.push(chunk);
  }
  const bytes=Buffer.concat(chunks);
  imageType(bytes);
  return bytes;
}
export async function catalogArt({url,req,res,store,json,body}:Context,enqueueCover:(id:string)=>Promise<{id:string}>) {
  const status=/^\/api\/stories\/([^/]+)\/art\/status$/.exec(url.pathname);
  if(status && req.method==='GET'){
    const id=decodeURIComponent(status[1]);
    if(!(await store.story(id)).cover)throw new HttpError(404,'This story has no illustrated cover.');
    const row=await store.db.prepare('SELECT status,error,dark_error AS "darkError",dark_job IS NOT NULL AS "drawingDark" FROM story_art WHERE id=$1').get(id);
    const settings=await artSettings(store);
    json(200,{status:'portrait',...row,enabled:settings.provider==='subscription'||settings.enabled});
    return true;
  }
  if(await readArt({url,req,res,store,json,body}))return true;
  if(url.pathname==='/api/art-settings'){
    if(req.method==='GET')json(200,{...await artSettings(store),imageModels,codexModels:await coverWorkerModels(),workerOnline:await workerOnline()});
    else if(req.method==='POST')json(200,await setArtSettings(store,await body()));
    else return false;
  }else if(url.pathname==='/api/cast/baobao/portrait'){
    if(req.method==='POST'){
      await store.db.prepare('UPDATE art_settings SET portrait=$1 WHERE id=1').run(await upload(req));
      json(200,{saved:true});
    }else return false;
  }else{
    const match=url.pathname.match(/^\/api\/stories\/([^/]+)\/art\/(image|status|retry|retry-dark)$/);
    if(!match)return false;
    const id=decodeURIComponent(match[1]);
    const story=await store.story(id);
    if(!story.cover)throw new HttpError(404,'This story has no illustrated cover.');
    if(match[2]==='image' && req.method==='POST'){
      const bytes=await upload(req);
      await store.db.prepare("INSERT INTO story_art(id,status,image) VALUES($1,'imported',$2) ON CONFLICT(id) DO UPDATE SET status=excluded.status,image=excluded.image,error=NULL,light_job=NULL,dark_job=NULL,dark_image=NULL,dark_error=NULL").run(id,bytes);
      if((await artSettings(store)).enabled)void generateDarkArtwork(store,id).catch(e=>console.error('Dark cover:',e.message));
      json(200,{saved:true});
    }else if(match[2]==='retry-dark' && req.method==='POST'){
      void generateDarkArtwork(store,id).catch(e=>console.error('Dark cover:',e.message));
      json(202,{accepted:true});
    }else if(match[2]==='retry' && req.method==='POST'){
      await artworkPairRenderer(store,id);
      json(202,{accepted:true,...await enqueueCover(id)});
    }else return false;
  }
  return true;
}
