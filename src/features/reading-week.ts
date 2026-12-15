import {readerFeature} from '../reader-feature.ts';
import { recordInterval,readingWeek } from '../activity.ts';

export default readerFeature(store=>({
  readingWeek:readingWeek.bind(null,store),
  recordInterval:recordInterval.bind(null,store)
}),async function weeklyActivity({req,url,json,body},operations){
  if(req.method==='GET'&&url.pathname==='/api/reading-week'){
    json(200,await operations.readingWeek(Date.now(),url.searchParams.get('zone')??'UTC'));
  }else if(req.method==='POST'&&url.pathname==='/api/reading-interval'){
    const value=await body();await operations.recordInterval(value?.storyId,value?.chapter,value?.duration,Date.now(),value?.actionKey);
    json(200,{ok:true});
  }else return false;
  return true;
});
