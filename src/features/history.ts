import { learningProgress } from '../learning-progress.ts';
import { history,openStory } from '../history.ts';
import {readerFeature} from '../reader-feature.ts';
import { milestoneProgress } from '../milestone-progress.ts';
import type {LearnerDatabase} from '../postgres/learner-database.ts';

async function dashboardProgress(db:LearnerDatabase,submit:boolean){
  return db.transaction(async()=>{
    const progress=await milestoneProgress(db);
    const step=Math.round(progress.level*10);
    if(submit)await db.prepare('INSERT INTO story_requests(level_step) VALUES($1) ON CONFLICT DO NOTHING').run(step);
    const row=await db.prepare('SELECT status FROM story_requests WHERE level_step=$1').get(step);
    return {...progress,requestStatus:row?.status??null};
  });
}

export default readerFeature(store=>({
  guideStatus:(guide:string)=>store.db.prepare(`SELECT ${guide}_guide_seen AS seen FROM reader_preferences WHERE id=1`).get(),
  markGuideSeen:(guide:string)=>store.db.prepare(`UPDATE reader_preferences SET ${guide}_guide_seen=true WHERE id=1`).run(),
  learningProgress:learningProgress.bind(null,store),
  milestoneProgress:milestoneProgress.bind(null,store.db),
  dashboardProgress:dashboardProgress.bind(null,store.db),
  history:history.bind(null,store),
  openStory:openStory.bind(null,store)
}),async function historyRoutes({req,url,json},operations){
  const guide=url.pathname.match(/^\/api\/(library|dictionary|progression)-guide$/)?.[1];
  if(guide && (req.method==='GET'||req.method==='POST')){
    if(req.method==='POST')await operations.markGuideSeen(guide);
    json(200,req.method==='POST'?{seen:true}:await operations.guideStatus(guide));
    return true;
  }
  if(req.method==='GET'&&url.pathname==='/api/learning-progress'){
    json(200,await operations.learningProgress(url.searchParams.get('period')??'week',url.searchParams.get('zone')??'UTC'));
    return true;
  }
  if(req.method==='GET'&&url.pathname==='/api/reading-progress'){
    json(200,url.searchParams.has('dashboard')?await operations.dashboardProgress(false):await operations.milestoneProgress());
    return true;
  }
  if(req.method==='POST'&&url.pathname==='/api/story-requests'){
    json(200,await operations.dashboardProgress(true));
    return true;
  }
  if(req.method==='GET'&&url.pathname==='/api/history') {
    json(200,await operations.history(url.searchParams.has('focus'),url.searchParams.has('home')));
    return true;
  }
  const match=url.pathname.match(/^\/api\/stories\/([^/]+)\/opened$/);
  if(req.method==='POST'&&match) {
    const id=decodeURIComponent(match[1]);
    await operations.openStory(id);
    json(200,{ok:true});
    return true;
  }
  return false;
});
