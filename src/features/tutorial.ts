import {readerFeature} from '../reader-feature.ts';
import {tutorial} from '../tutorial.ts';

export default readerFeature(store=>store.db,async({req,url,body,json},db)=>{
  if(req.method!=='POST'||url.pathname!=='/api/tutorial')return false;
  json(200,await tutorial(db,await body()??{}));
  return true;
});
