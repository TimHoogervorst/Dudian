import type {Context} from '../server.ts';
import {imageType,portrait} from '../cover-image.ts';

export default async function readArt({url,req,res,store,json}:Context){
  if(req.method!=='GET')return false;
  function image(bytes:Buffer){
    res.writeHead(200,{'Content-Type':imageType(bytes),'Cache-Control':'no-store'});
    res.end(bytes);
  }
  if(url.pathname==='/api/cast/baobao/portrait'){
    image(await portrait(store));
    return true;
  }
  const match=url.pathname.match(/^\/api\/stories\/([^/]+)\/art\/(image|status)$/);
  if(!match)return false;
  const id=decodeURIComponent(match[1]);
  const story=await store.db.prepare(`SELECT content->'cover' IS NOT NULL AS has_cover,
    content#>>'{cover,reference}' AS reference,content#>>'{format,type}' AS format FROM stories WHERE id=$1`).get(id);
  if(!story?.has_cover)return false;
  if(match[2]==='status'){
    const row=await store.db.prepare('SELECT status FROM story_art WHERE id=$1').get(id);
    json(200,{status:row?.status??'portrait'});
  }else{
    const row=await store.db.prepare('SELECT image FROM story_art WHERE id=$1').get(id);
    if(row?.image instanceof Uint8Array)image(Buffer.from(row.image));
    else if(story.reference!=='false')image(await portrait(store));
    else{
      const symbols={book:'本',article:'文',dialogue:'言'};
      const symbol=symbols[story.format as keyof typeof symbols]??symbols.book;
      res.writeHead(200,{'Content-Type':'image/svg+xml','Cache-Control':'no-store'});
      res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#f3e8d7"/><circle cx="320" cy="180" r="85" fill="#ecdbca"/><text x="320" y="214" text-anchor="middle" font-size="96" fill="#875342">'+symbol+'</text></svg>');
    }
  }
  return true;
}
