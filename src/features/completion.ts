import type { Context } from '../server.ts';
import { completionFor,finishChapter } from '../completion.ts';

export default async function completion({url,req,body,store,json}:Context) {
  const route=url.pathname.match(/^\/api\/stories\/([^/]+)\/(complete|completion)$/);
  if(!route)return false;
  const storyId=decodeURIComponent(route[1]);
  if(route[2]==='complete' && req.method==='POST') {
    const {chapter,zone}=await body();
    json(200,await finishChapter(store,storyId,chapter,Date.now(),zone));
  } else if(route[2]==='completion' && req.method==='GET'){
    await store.story(storyId);
    json(200,await completionFor(store,storyId));
  }else return false;
  return true;
}
