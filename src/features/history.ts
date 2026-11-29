import { learningProgress } from '../learning-progress.ts';
import { history,openStory } from '../history.ts';
import type { Context } from '../server.ts';
import { milestoneProgress } from '../milestone-progress.ts';

export default async function historyRoutes({req,url,store,json}:Context) {
  if(req.method==='GET'&&url.pathname==='/api/learning-progress'){
    json(200,await learningProgress(store,url.searchParams.get('period')??'week',url.searchParams.get('zone')??'UTC'));
    return true;
  }
  if(req.method==='GET'&&url.pathname==='/api/reading-progress'){
    json(200,await milestoneProgress(store.db));
    return true;
  }
  if(req.method==='GET'&&url.pathname==='/api/history') {
    json(200,await history(store,url.searchParams.has('focus'),url.searchParams.has('home')));
    return true;
  }
  const match=url.pathname.match(/^\/api\/stories\/([^/]+)\/opened$/);
  if(req.method==='POST'&&match) {
    const id=decodeURIComponent(match[1]);
    await openStory(store,id);
    json(200,{ok:true});
    return true;
  }
  return false;
}
