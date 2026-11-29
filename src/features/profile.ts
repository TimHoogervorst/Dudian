import type {Context} from '../server.ts';
import {HttpError} from '../store.ts';
import {badges,practiceCount,readingCounts} from '../achievements.ts';
import {avatarCollection} from '../avatars.ts';

export default async function profile({req,url,body,json,store:{db}}:Context){
  const reveal=url.pathname==='/api/profile/unlocks';
  if(!reveal && url.pathname!=='/api/profile')return false;
  if(req.method==='POST'){
    const {avatar,through}=await body();
    json(200,await db.transaction(async()=>{
      const collection=await avatarCollection(db);
      if(!reveal || avatar!==undefined){
        if(!collection.unlocked.some(a=>a.id===avatar))throw new HttpError(400,'Choose an available avatar.');
        await db.prepare('UPDATE reader_preferences SET avatar=$1 WHERE id=1').run(avatar);
      }
      if(reveal){
        if(!collection.unlocked.some(a=>a.step===through))throw new HttpError(400,'Unknown character unlock.');
        await db.prepare('UPDATE reader_preferences SET avatar_seen=greatest(avatar_seen,$1) WHERE id=1').run(through);
      }
      return {avatar:avatar??collection.avatar};
    }));
  }else if(req.method==='GET'){
    const {avatar,unlocked,pending}=await avatarCollection(db);
    if(reveal)json(200,{pending});
    else json(200,{avatar,unlocked,badges:await db.readSnapshot(async()=>
      badges({...await readingCounts(db),practice:await practiceCount(db)}))});
  }else return false;
  return true;
}
