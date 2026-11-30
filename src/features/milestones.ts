import {readerFeature} from '../reader-feature.ts';
import { generateTest,startTest,submitTest,testView,saveDraft,discardTest,preparation } from '../milestone-test.ts';
import { HttpError } from '../store.ts';

export default readerFeature(store=>({
  generateTest:generateTest.bind(null,store.db),
  preparation:preparation.bind(null,store.db),
  testView:testView.bind(null,store.db),
  startTest:startTest.bind(null,store.db),
  saveDraft:saveDraft.bind(null,store.db),
  submitTest:submitTest.bind(null,store.db),
  discardTest:discardTest.bind(null,store.db)
}),async function milestones({url,req,body,json},operations){
  if(url.pathname==='/api/milestone-tests'&&req.method==='POST'){
    json(200,{id:await operations.generateTest((await body()).level)});
    return true;
  }
  if(url.pathname==='/api/milestone-tests/preparation'&&req.method==='GET'){
    json(200,await operations.preparation(Number(url.searchParams.get('level'))));
    return true;
  }
  const route=url.pathname.match(/^\/api\/milestone-tests\/([a-f0-9-]+)(?:\/(start|draft|submit|discard))?$/);
  if(!route)return false;
  const [,id,action]=route;
  if(!action&&req.method==='GET')json(200,await operations.testView(id));
  else if(req.method!=='POST')return false;
  else if(action==='start')json(200,await operations.startTest(id));
  else if(action==='draft'){
    const {section,task,answers}=await body();
    await operations.saveDraft(id,section,task,answers);
    json(200,{});
  }else if(action==='submit'){
    if((await body()).confirm!==true)throw new HttpError(400,'Confirm final submission.');
    json(200,await operations.submitTest(id));
  }else if(action==='discard'){await operations.discardTest(id);json(200,{});}
  else return false;
  return true;
});
