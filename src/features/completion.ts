import {readerFeature} from '../reader-feature.ts';
import { completionFor,finishChapter } from '../completion.ts';

export default readerFeature(store=>({
  story:store.story.bind(store),
  finishChapter:finishChapter.bind(null,store),
  completionFor:completionFor.bind(null,store)
}),async function completion({url,req,body,json},operations){
  const route=url.pathname.match(/^\/api\/stories\/([^/]+)\/(complete|completion)$/);
  if(!route)return false;
  const storyId=decodeURIComponent(route[1]);
  if(route[2]==='complete' && req.method==='POST') {
    const {chapter,zone}=await body();
    json(200,await operations.finishChapter(storyId,chapter,Date.now(),zone));
  } else if(route[2]==='completion' && req.method==='GET'){
    await operations.story(storyId);
    json(200,await operations.completionFor(storyId));
  }else return false;
  return true;
});
