import {readerFeature} from '../reader-feature.ts';
import { rateStory,storySummary } from '../story-summary.ts';

export default readerFeature(store=>({
  storySummary:storySummary.bind(null,store),
  rateStory:rateStory.bind(null,store)
}),async function summary({req,url,json,body},operations){
  const match=url.pathname.match(/^\/api\/stories\/([^/]+)\/(summary|rating)$/);
  if(!match)return false;
  const id=decodeURIComponent(match[1]);
  if(req.method==='GET'&&match[2]==='summary') {
    json(200,await operations.storySummary(id));
  } else if(req.method==='POST'&&match[2]==='rating') {
    const data=await body();
    json(200,await operations.rateStory(id,data?.rating));
  } else return false;
  return true;
});
