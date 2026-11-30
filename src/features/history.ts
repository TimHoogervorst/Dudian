import { learningProgress } from '../learning-progress.ts';
import { history,openStory } from '../history.ts';
import {readerFeature} from '../reader-feature.ts';
import { milestoneProgress } from '../milestone-progress.ts';

export default readerFeature(store=>({
  learningProgress:learningProgress.bind(null,store),
  milestoneProgress:milestoneProgress.bind(null,store.db),
  history:history.bind(null,store),
  openStory:openStory.bind(null,store)
}),async function historyRoutes({req,url,json},operations){
  if(req.method==='GET'&&url.pathname==='/api/learning-progress'){
    json(200,await operations.learningProgress(url.searchParams.get('period')??'week',url.searchParams.get('zone')??'UTC'));
    return true;
  }
  if(req.method==='GET'&&url.pathname==='/api/reading-progress'){
    json(200,await operations.milestoneProgress());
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
