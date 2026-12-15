import {readerFeature} from '../reader-feature.ts';
import { chapterCheck,updateCheck } from '../chapter-check.ts';

export default readerFeature(store=>({
  chapterCheck:chapterCheck.bind(null,store),
  updateCheck:updateCheck.bind(null,store)
}),async function check({url,req,body,json},operations){
  const route=url.pathname.match(/^\/api\/stories\/([^/]+)\/check\/(\d+)$/);
  if(!route)return false;
  const id=decodeURIComponent(route[1]),chapter=Number(route[2]);
  if(req.method==='GET')json(200,await operations.chapterCheck(id,chapter,url.searchParams.has('instant')));
  else if(req.method==='POST')json(200,await operations.updateCheck(id,chapter,await body()));
  else return false;
  return true;
});
