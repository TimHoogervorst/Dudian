import {readerFeature} from '../reader-feature.ts';
import {HttpError} from '../store.ts';
import {badges,practiceCount,readingCounts} from '../achievements.ts';
import {avatarCollection} from '../avatars.ts';
import {recordedStrengths,strength} from '../strength.ts';
import {catalog} from '../catalog.ts';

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
    const {avatar,unlocked,pending,level}=await avatarCollection(store.db);
    if(reveal)return {pending};
    return store.db.readSnapshot(async()=>{
      const stats=await store.db.prepare(`SELECT started_at AS "joinedAt",
        (SELECT count(*) FROM story_completions) AS "storiesFinished"
        FROM score_tracking WHERE id=1`).get();
      const scores=new Map((await recordedStrengths(store.db)).map(item=>[item.text,item.score]));
      let strongEntries=0;
      for(const [text,score] of scores){
        if(strength(score).color==='green' && (catalog.characterLevel(text) || catalog.wordLevel(text)))strongEntries++;
      }
      return {avatar,unlocked,stats:{...stats,level,strongEntries},
        badges:badges({...await readingCounts(store.db),practice:await practiceCount(store.db)})};
    });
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
