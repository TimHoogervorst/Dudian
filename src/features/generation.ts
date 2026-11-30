import { progression } from '../reading-types.ts';
import {avatars,avatarCollection} from '../avatars.ts';
import { hskReadingProgress } from '../strength.ts';
import { preparation } from '../milestone-test.ts';
import { milestoneProgress } from '../milestone-progress.ts';
import {readerFeature} from '../reader-feature.ts';

export default readerFeature(store=>({
  progression:async()=>{
    const level=await hskReadingProgress(store.db);
    const progress=await milestoneProgress(store.db,level);
    const retakes=await Promise.all(Array.from({length:progress.passed},async (_,i)=>({level:i+1,...await preparation(store.db,i+1)})));
    const summaries=await store.db.prepare("SELECT id,level,status FROM milestone_tests WHERE status IN ('passed','failed') ORDER BY rowid DESC").all();
    const {unlocked}=await avatarCollection(store.db);
    const characters=avatars.filter(a=>a.step>0).map(a=>({threshold:a.step/10,unlocked:unlocked.some(item=>item.id===a.id)}));
    return {...progress,retakes,summaries,characters,groups:progression(level)};
  }
}),async function generation({url,req,json},operations){
  if(url.pathname==='/api/progression' && req.method==='GET'){
    json(200,await operations.progression());
  } else return false;
  return true;
});
