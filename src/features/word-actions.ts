import {readerFeature} from '../reader-feature.ts';
import { HttpError } from '../store.ts';
import {changeScoring,scoringPreferences} from '../scoring-preferences.ts';
import { recordAction,usageHistory } from '../word-actions.ts';

const categories=['all','new','struggling','learning'];
function selectedCategories(value:Record<string,unknown>){
  if(value.pinyinCategories!==undefined){
    const selected=value.pinyinCategories;
    if(Array.isArray(selected)&&selected.every(item=>categories.includes(item)))
      return categories.filter(item=>selected.includes(item));
  }else{
    switch(value.pinyinScope){
      case undefined:return undefined;
      case 'all':return categories;
      case 'new':return ['new'];
      case 'new-and-struggling':return ['new','struggling'];
    }
  }
  throw new HttpError(400,'Choose valid pinyin categories.');
}

export default readerFeature(store=>({
  scoring:()=>scoringPreferences(store.db),
  changeScoring:(patch:Record<string,unknown>)=>changeScoring(store.db,patch),
  coverMarks:(id:string|null)=>store.db.prepare("SELECT DISTINCT token FROM word_actions WHERE story_id=$1 AND chapter=-1 AND kind='difficulty'").all(id),
  setPinyin:(pinyin:boolean,selected?:string[])=>store.db.prepare('UPDATE reader_preferences SET pinyin=$1,pinyin_scope=coalesce($2,pinyin_scope) WHERE id=1').run(Number(pinyin),selected),
  setAppearance:(appearance:string)=>store.db.prepare('UPDATE reader_preferences SET appearance=$1 WHERE id=1').run(appearance),
  preferences:()=>store.db.prepare('SELECT pinyin,pinyin_scope FROM reader_preferences WHERE id=1').get(),
  recordAction:recordAction.bind(null,store),
  usageHistory:usageHistory.bind(null,store)
}),async function readerActions({req,url,json,body},operations){
  if (url.pathname==='/api/word-action' && req.method==='POST') {
    json(200,await operations.recordAction(await body()));
  } else if(url.pathname==='/api/cover-marks' && req.method==='GET'){

    json(200,(await operations.coverMarks(url.searchParams.get('story'))).map(r=>Number(r.token)));
  } else if(url.pathname==='/api/reader-preferences/scoring' && ['GET','POST'].includes(req.method??'')){
    json(200,req.method==='POST'?await operations.changeScoring(await body()):await operations.scoring());
  } else if (url.pathname==='/api/reader-preferences/appearance' && req.method==='POST') {
    const appearance=(await body())?.appearance;
    if(appearance!=='light' && appearance!=='dark')throw new HttpError(400,'Choose Light or Dark.');
    await operations.setAppearance(appearance);
    json(200,{appearance});
  } else if (url.pathname==='/api/reader-preferences' && ['GET','POST'].includes(req.method??'')) {

    if(req.method==='POST') {
      const value=await body();
      if(typeof value?.pinyin!=='boolean')throw new HttpError(400,'Choose whether to show pinyin.');
      await operations.setPinyin(value.pinyin,selectedCategories(value));
    }
    const preferences=await operations.preferences();
    json(200,{pinyin:Boolean(preferences?.pinyin),pinyinCategories:preferences?.pinyin_scope??categories});
  } else if(url.pathname==='/api/usage-history' && req.method==='GET') {
    const char=url.searchParams.get('character')??'';
    if(Array.from(char).length!==1)throw new HttpError(400,'Choose one character.');
    json(200,await operations.usageHistory(char));
  } else return false;
  return true;
});
