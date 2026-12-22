import {readerFeature} from '../reader-feature.ts';
import { HttpError } from '../store.ts';
import {catalog,entryKind} from '../catalog.ts';
import {strengthFor} from '../strength.ts';
import {encounterFor} from '../encounters.ts';
import {dictionarySelection} from '../dictionary-selection.ts';
import {practiceDay,practiceSelection} from '../practice-exercises.ts';

const accountOperations=(store:import('../store.ts').ReadingStore)=>({
  encounterFor:encounterFor.bind(null,store.db),
  strengthFor:strengthFor.bind(null,store.db),
  selection:practiceSelection.bind(null,store.db)
});
export async function dictionary({req,url,json}:Pick<import('../backend.ts').Context,'req'|'url'|'json'>,operations?:ReturnType<typeof accountOperations>){
  if (!['/api/library','/api/guest/dictionary'].includes(url.pathname)) return false;
  if (req.method !== 'GET') throw new HttpError(405,'The dictionary is read-only.');
  const kind = url.searchParams.get('kind') ?? (url.searchParams.has('text')?'character':'mixed');
  if (kind !== 'word' && kind !== 'character' && kind !== 'mixed') throw new HttpError(400, 'Choose Words or Characters.');
  const text = url.searchParams.get('text');
  if (text !== null) {
    if(kind==='mixed')throw new HttpError(400,'Choose an entry type.');
    const primary=catalog.learningSense(text);
    const item = catalog.get(entryKind(kind,text), text, url.searchParams.get('sense') ?? primary?.id);
    if (!item) throw new HttpError(404, 'Dictionary entry unavailable.');
    const examples = item.examples.map(word => {
      const firstSense = catalog.learningSense(word.text);
      return {...word,meaning:firstSense?.meaning,sense:firstSense?.id};
    });
    json(200,{...item,primarySense:primary?.id,mainReading:primary,examples,...(operations?{...await operations.strengthFor(kind,text),lastSeen:(await operations.encounterFor(text)).lastSeen}:{})});
    return true;
  }

  const requestedPage = Number(url.searchParams.get('page') ?? 1);
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) throw new HttpError(400,'Choose a Library page.');
  const pageSize = Number(url.searchParams.get('pageSize') ?? 50);
  if (![20,50,100,200].includes(pageSize)) throw new HttpError(400,'Choose 20, 50, 100, or 200 entries per page.');
  const params=url.searchParams;
  const request={
    kind:kind as 'character'|'word'|'mixed',levels:params.getAll('level').map(Number),q:params.get('q')??'',
    status:operations?params.get('status')??'':'',due:Boolean(operations&&params.get('due')==='true')
  };
  const day=practiceDay(params.get('zone')??'UTC');
  const {matches,due}=operations?await operations.selection(request,day):
    {...await dictionarySelection(request,day),due:new Set<string>()};
  const list=request.due?matches.filter(item=>due.has(item.text)):matches;
  const pages=Math.max(1,Math.ceil(list.length/pageSize));
  const page=Math.min(pages,requestedPage);
  const items=list.slice((page-1)*pageSize,page*pageSize).map(({text,level,kind,match,score,color})=>{
    const first=match??catalog.learningSense(text);
    return {text,level,kind,pinyin:first?.pinyin,meaning:first?.meaning,sense:match?.id,...(operations?{score,color}:{})};
  });
  json(200,{items,total:list.length,page,pages,...(operations?{dueCount:due.size}:{})});
  return true;
}
export default readerFeature(accountOperations,dictionary);
