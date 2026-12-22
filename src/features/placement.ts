import {readerFeature} from '../reader-feature.ts';
import {body} from '../http-body.ts';
import {advancePlacement,placementView} from '../placement.ts';

export default readerFeature(store=>store.db,async({url,req,json},db)=>{
  if(url.pathname!=='/api/placement')return false;
  if(req.method==='GET')json(200,await placementView(db));
  else if(req.method==='POST')json(200,await advancePlacement(db,await body(req,5*1024*1024)));
  else return false;
  return true;
});
