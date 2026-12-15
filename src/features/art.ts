import {readerFeature} from '../reader-feature.ts';
import {imageType,portrait} from '../cover-image.ts';

export default readerFeature(store=>({
  cover:(id:string)=>store.db.prepare(`SELECT content->'cover' IS NOT NULL AS has_cover,
    content#>>'{cover,reference}' AS reference,content#>>'{format,type}' AS format FROM stories WHERE id=$1`).get(id),
  status:(id:string,dark:boolean)=>store.db.prepare("SELECT CASE WHEN $2 AND dark_job IS NOT NULL THEN 'drawing' ELSE status END AS status FROM story_art WHERE id=$1").get(id,dark),
  image:(id:string,dark:boolean)=>store.db.prepare(`SELECT CASE WHEN $2 THEN coalesce(dark_image,image) ELSE image END AS image FROM (
    SELECT CASE WHEN v.id IS NULL THEN a.image ELSE v.image END image,
      CASE WHEN v.id IS NULL THEN a.dark_image ELSE v.dark_image END dark_image
    FROM stories s LEFT JOIN story_art a USING(id) LEFT JOIN reading_versions r ON r.story_id=s.id
    LEFT JOIN story_versions v ON v.id=s.id AND v.version=r.version AND r.version<>s.publication WHERE s.id=$1
  ) artwork`).get(id,dark),
  portrait:portrait.bind(null,store)
}),async function readArt({url,req,res,json},operations){
  if(req.method!=='GET')return false;
  function image(bytes:Buffer){
    res.writeHead(200,{'Content-Type':imageType(bytes),'Cache-Control':url.searchParams.has('art')?'private, max-age=31536000, immutable':'private, max-age=60'});
    res.end(bytes);
  }
  if(url.pathname==='/api/cast/baobao/portrait'){
    image(await operations.portrait());
    return true;
  }
  const match=url.pathname.match(/^\/api\/stories\/([^/]+)\/art\/(image|status)$/);
  if(!match)return false;
  const id=decodeURIComponent(match[1]);
  const dark=url.searchParams.get('appearance')==='dark';
  const story=await operations.cover(id);
  if(!story?.has_cover)return false;
  if(match[2]==='status'){
    const row=await operations.status(id,dark);
    json(200,{status:row?.status??'portrait'});
  }else{
    const row=await operations.image(id,dark);
    if(row?.image instanceof Uint8Array)image(Buffer.from(row.image));
    else if(story.reference!=='false')image(await operations.portrait());
    else{
      const symbols={book:'本',scenario:'文',dialogue:'言'};
      const symbol=symbols[story.format as keyof typeof symbols]??symbols.book;
      res.writeHead(200,{'Content-Type':'image/svg+xml','Cache-Control':'no-store'});
      res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#f3e8d7"/><circle cx="320" cy="180" r="85" fill="#ecdbca"/><text x="320" y="214" text-anchor="middle" font-size="96" fill="#875342">'+symbol+'</text></svg>');
    }
  }
  return true;
});
