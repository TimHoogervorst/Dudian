import {readerFeature} from '../reader-feature.ts';
import {HttpError} from '../store.ts';
import {badges,practiceCount,readingCounts} from '../achievements.ts';
import {avatarCollection} from '../avatars.ts';

export default readerFeature(store=>({
  update:(avatar:unknown,through:unknown,reveal:boolean)=>store.db.transaction(async()=>{
      const collection=await avatarCollection(store.db);
      if(!reveal || avatar!==undefined){
        if(!collection.unlocked.some(a=>a.id===avatar))throw new HttpError(400,'Choose an available avatar.');
        await store.db.prepare('UPDATE reader_preferences SET avatar=$1 WHERE id=1').run(avatar);
      }
      if(reveal){
        if(!collection.unlocked.some(a=>a.step===through))throw new HttpError(400,'Unknown character unlock.');
        await store.db.prepare('UPDATE reader_preferences SET avatar_seen=greatest(avatar_seen,$1) WHERE id=1').run(through);
      }
      return {avatar:avatar??collection.avatar};
    }),
  read:async(reveal:boolean)=>{
    const {avatar,unlocked,pending}=await avatarCollection(store.db);
    if(reveal)return {pending};
    return {avatar,unlocked,badges:await store.db.readSnapshot(async()=>
      badges({...await readingCounts(store.db),practice:await practiceCount(store.db)}))};
  }
}),async function profile({req,url,body,json},operations){
  const reveal=url.pathname==='/api/profile/unlocks';
  if(!reveal && url.pathname!=='/api/profile')return false;
  if(req.method==='POST'){
    const {avatar,through}=await body();
    json(200,await operations.update(avatar,through,reveal));
  }else if(req.method==='GET'){
    json(200,await operations.read(reveal));
  }else return false;
  return true;
});
