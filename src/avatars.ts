import type {LearnerDatabase} from './postgres/learner-database.ts';
import {hskReadingProgress,scoreHistorySince} from './strength.ts';
import {nextTestLevel} from './milestone-progress.ts';

// Steps are tenths of an HSK level. Whole levels require the corresponding pass.
export const avatars=[
  {id:'baobao',name:'Bāobāo',step:0},{id:'tangyuan',name:'Tāngyuán',step:0},
  {id:'jiaozi',name:'Jiǎozi',step:5},{id:'youtiao',name:'Yóutiáo',step:10},
  {id:'chayedan',name:'Cháyèdàn',step:13},{id:'jianbing',name:'Jiānbǐng',step:17},
  {id:'lamian',name:'Lāmiàn',step:20},{id:'lianzi',name:'Liánzǐ',step:23},
  {id:'tanghulu',name:'Tánghúlu',step:27},{id:'zongzi',name:'Zòngzi',step:30},
  {id:'yuebing',name:'Yuèbǐng',step:33},{id:'huoguo',name:'Huǒguō',step:37}
];

export function earnedStep(score:number,passed:number){
  const tenths=Math.floor(score*10+1e-9);
  return avatars.filter(a=>a.step<=passed*10 || (a.step<(passed+1)*10 && a.step<=tenths)).at(-1)!.step;
}

export function avatarCollection(db:LearnerDatabase){
  return db.transaction(async()=>{
    const state=(await db.prepare('SELECT avatar,avatar_earned,avatar_seen,avatar_cursor FROM reader_preferences WHERE id=1').get())!;
    const passed=await nextTestLevel(db)-1;
    const rawLevel=await hskReadingProgress(db);
    const {peak,start,last}=await scoreHistorySince(db,rawLevel,Number(state.avatar_cursor));
    const earned=Math.max(earnedStep(peak,passed),Number(state.avatar_earned));
    const seen=state.avatar_seen??earnedStep(start,passed);
    if(state.avatar_seen===null || state.avatar_earned!==earned || last!==state.avatar_cursor){
      await db.prepare('UPDATE reader_preferences SET avatar_earned=$1,avatar_seen=$2,avatar_cursor=$3 WHERE id=1').run(earned,seen,last);
    }
    const unlocked=avatars.filter(a=>a.step<=earned);
    return {avatar:String(state.avatar),unlocked,pending:unlocked.filter(a=>a.step>seen),level:Math.min(rawLevel,passed+1)};
  });
}
