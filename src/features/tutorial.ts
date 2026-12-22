import {readerFeature} from '../reader-feature.ts';
import {tutorial} from '../tutorial.ts';

// Pause onboarding for both new and returning readers without changing saved progress.
const tutorialEnabled=false;

export default readerFeature(store=>store.db,async({req,url,body,json},db)=>{
  if(req.method!=='POST'||url.pathname!=='/api/tutorial')return false;
  json(200,tutorialEnabled?await tutorial(db,await body()??{}):null);
  return true;
});
