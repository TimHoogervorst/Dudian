import { imageType,portrait } from './cover-image.ts';
export { imageType,portrait,imageLimit } from './cover-image.ts';
import { HttpError,type ReadingStore } from './store.ts';
import {coverTemplate} from './cover-template.ts';
import {numberSentences} from './cover-text.ts';
import { subscriptionCover } from './subscription-art.ts';
import { randomUUID } from 'node:crypto';

export const imageModels=['gpt-image-2.5-sunburst','gpt-image-2.5-flare','gpt-image-2.6-sunburst','gpt-image-2.6-flare','gpt-image-2'];

export async function artSettings(store:ReadingStore) {

  const row=(await store.db.prepare("SELECT enabled,EXISTS(SELECT FROM artwork_credentials WHERE id=1) AS configured FROM art_settings WHERE id=1").get())!;
  const provider=String((await store.db.prepare('SELECT provider FROM art_provider WHERE id=1').get())!.provider);
  const models=(await store.db.prepare('SELECT "apiModel","codexModel" FROM cover_models WHERE id=1').get())!;
  return {enabled:!!row.enabled,configured:!!row.configured,provider,apiModel:String(models.apiModel),codexModel:String(models.codexModel)};
}
export async function setArtSettings(store:ReadingStore,input:any) {
  const current=await artSettings(store);
  if(typeof input?.enabled!=='boolean'||(input.key!==undefined && (typeof input.key!=='string'||input.key.length>1024)))
    throw new HttpError(400,'Choose an artwork setting.');
  const key=input.key?.trim();
  const provider=input.provider??current.provider;
  const apiModel=input.apiModel??current.apiModel,codexModel=input.codexModel??current.codexModel;
  if(!imageModels.includes(apiModel)||typeof codexModel!=='string'||(codexModel&&!/^[a-z0-9][a-z0-9._-]{0,95}$/i.test(codexModel)))throw new HttpError(400,'Choose a supported cover model.');
  if(provider!=='subscription' && provider!=='api')throw new HttpError(400,'Choose an artwork provider.');
  if(provider==='api' && input.enabled && !key && !current.configured)throw new HttpError(400,'Enter an image API key to enable paid API covers.');
  await store.db.prepare('UPDATE art_provider SET provider=$1 WHERE id=1').run(provider);
  await store.db.prepare('UPDATE cover_models SET "apiModel"=$1,"codexModel"=$2 WHERE id=1').run(apiModel,codexModel);
  if(key)await store.db.prepare('INSERT INTO artwork_credentials VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET key=excluded.key').run(key);
  await store.db.prepare("UPDATE art_settings SET enabled=$1 WHERE id=1").run(Number(input.enabled));
  return await artSettings(store);
}
async function paidCover(key:string,model:string,prompt:string,bytes:Buffer|undefined,request:typeof fetch){
  const headers:Record<string,string>={Authorization:'Bearer '+key};
  let body:FormData|string;
  if(bytes){
    const type=imageType(bytes);
    const form=new FormData();
    form.set('model',model);form.set('prompt',prompt);
    form.set('image[]',new Blob([new Uint8Array(bytes)],{type}),'reference.'+type.split('/')[1]);
    body=form;
  }else{
    headers['Content-Type']='application/json';
    body=JSON.stringify({model,prompt});
  }
  const response=await request('https://api.openai.com/v1/images/'+(bytes?'edits':'generations'),{method:'POST',headers,body,signal:AbortSignal.timeout(300000)});
  if(!response.ok)throw Error('Image API returned HTTP '+response.status+'. Check the image key and API billing, then retry.');
  const result=await response.json();
  return Buffer.from(result.data?.[0]?.b64_json??'','base64');
}
const nightPrompt = [
  'Edit this finished story illustration into its dark-mode companion. Match its aspect ratio, crop, viewpoint, composition, characters, faces, poses, costumes, props, setting, text and illustration technique. Preserve the original ink outlines and paper texture where present.',
  'Keep the same story moment and recognizable colors. Replace bright daylight with soft, directional moonlight. Where useful, a small believable lamp or lantern can warm the surfaces facing it. Give outdoor scenes a twilight or moonlit sky. Keep already nocturnal scenes nocturnal and preserve story-critical time cues.',
  'Let moonlight touch only surfaces exposed to the window, doorway or open sky. Let shadowed edges blend into the room. Preserve facial readability at thumbnail size through gentle contrast within the face. Keep important objects legible through local light and shadow. Avoid tracing characters or props with a continuous blue, lavender or white rim, outlining shadows with light, or adding glow around silhouettes.',
  'For documents or close-ups, use softly lit paper and preserve every mark. Avoid an overall black overlay, new characters, decorative borders or new lettering.'
].join(' ');

async function renderer(store:ReadingStore,request:typeof fetch,subscription:typeof subscriptionCover) {
  const settings=await artSettings(store);
  if(settings.provider==='api' && !settings.enabled)throw new HttpError(409,'Enable paid API covers in Settings first.');
  if(settings.provider==='subscription')return (prompt:string,bytes?:Buffer)=>subscription(prompt,bytes,settings.codexModel);
  const credential=await store.db.prepare('SELECT key FROM artwork_credentials WHERE id=1').get();
  if(!credential)throw new HttpError(409,'Reconnect the artwork API key in Settings.');
  const key=String(credential.key);
  return (prompt:string,bytes?:Buffer)=>paidCover(key,settings.apiModel,prompt,bytes,request);
}
export async function artworkPairRenderer(store:ReadingStore,id:string,draft?:import("./store.ts").Story){
  const story=draft??await store.story(id);
  const tokens=numberSentences(story.chapters[0].paragraphs[0]).filter(t=>t.sentence===0);
  const cover=story.cover??{...coverTemplate(story),tokens,teaser:tokens.map(t=>t.text).join('')};
  const draw=await renderer(store,fetch,subscriptionCover);
  return {
    cover,
    light:async()=>draw(cover.prompt,cover.reference===false?undefined:await portrait(store)),
    dark:(light:Buffer)=>draw(nightPrompt,light)
  };
}
type Render=Awaited<ReturnType<typeof renderer>>;

async function drawDarkCover(store:ReadingStore,id:string,job:string,light:Buffer,draw:Render){
  try {
    const dark=await draw(nightPrompt,light);
    imageType(dark);
    await store.db.prepare('UPDATE story_art SET dark_image=$1,dark_job=NULL WHERE id=$2 AND dark_job=$3').run(dark,id,job);
  }catch(error){
    await store.db.prepare('UPDATE story_art SET dark_error=$1,dark_job=NULL WHERE id=$2 AND dark_job=$3').run(error instanceof Error?error.message:'Dark illustration failed.',id,job);
    throw error;
  }
}
export async function generateDarkArtwork(store:ReadingStore,id:string,request=fetch,subscription=subscriptionCover,regenerate=false){
  const draw=await renderer(store,request,subscription);
  const job=randomUUID();
  const row=await store.db.prepare(`UPDATE story_art SET dark_job=$2,dark_error=NULL
    WHERE id=$1 AND image IS NOT NULL AND (dark_image IS NULL OR $3) AND dark_job IS NULL AND status<>'drawing'
    RETURNING image`).get(id,job,regenerate);
  if(row)await drawDarkCover(store,id,job,Buffer.from(row.image),draw);
}
export async function queueArtwork(store:ReadingStore,id:string,request=fetch,subscription=subscriptionCover,regenerate=false) {
  const draw=await renderer(store,request,subscription);
  const cover=(await store.story(id)).cover;
  if(!cover)throw new HttpError(400,'This story has no illustration prompt.');
  const job=randomUUID();
  const claim=await store.db.prepare(`INSERT INTO story_art(id,status,light_job) VALUES($1,'drawing',$2)
    ON CONFLICT(id) DO UPDATE SET status='drawing',error=NULL,light_job=$2,dark_job=NULL
    WHERE story_art.status='failed' OR ($3 AND story_art.status<>'drawing')`).run(id,job,regenerate);
  if(!claim.changes)return;
  setImmediate(async()=>{
    try{
      const bytes=cover.reference===false?undefined:await portrait(store);
      const image=await draw(cover.prompt,bytes);
      imageType(image);
      const saved=await store.db.prepare("UPDATE story_art SET image=$1,status='ready',light_job=NULL,dark_image=NULL,dark_error=NULL,dark_job=$3 WHERE id=$2 AND light_job=$3").run(image,id,job);
      if(saved.changes)await drawDarkCover(store,id,job,image,draw);
    }catch(error){
      await store.db.prepare("UPDATE story_art SET error=$1,status='failed',light_job=NULL WHERE id=$2 AND light_job=$3").run(error instanceof Error?error.message:'Illustration failed.',id,job);
    }
  });
}
