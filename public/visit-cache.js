const entries=new Map(),requests=new Map();
const pages=/^\/api\/(?:history\?|library\?|guest\/(?:dictionary\?|catalog$)|progression$|reading-progress\?|reading-week\?|catalog-readiness$|reader-preferences$)/;
const reading=/^\/api\/(?:guest\/)?stories\/[^/?]+(?:\?read=1.*|\/check\/\d+\?instant|\/completion)?$/;
let enabled=false;
let onClear;
export function beginVisit(reset){
  onClear=reset;
  enabled=true;
  clearVisit();
}
export function clearVisit(){
  onClear?.();
  entries.clear();
  for(const request of requests.values())request.controller.abort();
  requests.clear();
}
export function expirePages(){
  for(const [path,entry] of entries)if(pages.test(path) && path!=='/api/catalog-readiness')entry.time=0;
}
export function expireReading(){
  for(const path of entries.keys())if(reading.test(path))entries.delete(path);
}
export function localSummary(base){
  const story=entries.get(base)?.value.story;
  if(!story)return;
  const answered=story.chapters.flatMap((_,i)=>entries.get(base+'/check/'+i+'?instant')?.value.questions??[])
    .filter(q=>!q.reviewRound && q.choice!==null);
  return {title:story.title,total:answered.length,correct:answered.filter(q=>q.choice===q.correct).length};
}
export function updatePosition(base,position){
  const current=entries.get(base);
  if(current)current.value.position={...position};
}
export function invalidate(path,data,result){
  if(!enabled)return;
  if(path==='/api/tutorial'&&data?.action==='view')return;
  if(['/api/logout','/api/progress-reset/confirm'].includes(path)){clearVisit();return;}
  if(/^\/api\/(library|dictionary|progression)-guide$/.test(path))return;
  if(/^\/api\/(?:visit|story-activity|reading-interval|release-dismissal)/.test(path))return;
  expirePages();
  if(path==='/api/reader-preferences')entries.delete(path);
  const story=path.match(/^(\/api\/stories\/[^/?]+)\/(position|check|complete|opened)/);
  if(story){
    const [,base,action]=story;
    if(action!=='position' && action!=='opened'){
      entries.delete(base+'/completion');
      if(path.includes('/check/') && result?.questions){
        const entry=entries.get(path+'?instant');
        if(entry){
          const local=entry.value.questions;
          // Keep later optimistic choices until their own confirmations arrive.
          const merged=structuredClone(result);
          for(const q of merged.questions){
            const earlier=local.find(item=>item.questionIndex===q.questionIndex);
            if(q.choice===null && earlier?.choice!=null)q.choice=earlier.choice;
          }
          remember(path+'?instant',merged);
        }
      }
      const current=entries.get(base);
      if(current)current.time=0;
    }
  }
}
export function remember(path,value){
  if(enabled && entries.has(path))entries.set(path,{value:structuredClone(value),time:Date.now()});
}
export function stale(path){return Date.now()-(entries.get(path)?.time??0)>=30000;}
export function cached(path){return entries.has(path);}
export function read(path,signal,load){
  if(!enabled || !(pages.test(path)||reading.test(path)))return load(signal);
  signal?.throwIfAborted();
  const hit=entries.get(path);
  if(hit){
    entries.delete(path);
    entries.set(path,hit);
    if(!stale(path))return Promise.resolve(structuredClone(hit.value));
  }
  let task=requests.get(path);
  if(!task){
    const controller=new AbortController();
    task={controller,users:0};
    requests.set(path,task);
    task.promise=load(controller.signal).then(value=>{
      if(!controller.signal.aborted){
        entries.set(path,{time:Date.now(),value});
        while(entries.size>48)entries.delete(entries.keys().next().value);
        const stories=[...entries.keys()].filter(key=>reading.test(key)&&!key.includes('/check/')&&!key.endsWith('/completion'));
        if(stories.length>4)entries.delete(stories[0]);
        if(hit && pages.test(path) && JSON.stringify(value)!==JSON.stringify(hit.value))
          window.dispatchEvent(new CustomEvent('reader-refresh',{detail:path}));
      }
      return value;
    }).finally(()=>{if(requests.get(path)===task)requests.delete(path);});
  }
  task.users++;
  if(hit){
    task.promise.catch(()=>{});
    return Promise.resolve(structuredClone(hit.value));
  }
  const cancel=()=>{
    if(!--task.users && requests.get(path)===task){
      requests.delete(path);
      task.controller.abort();
    }
  };
  signal?.addEventListener('abort',cancel,{once:true});
  return task.promise.then(value=>{
    signal?.throwIfAborted();
    return structuredClone(value);
  }).finally(()=>signal?.removeEventListener('abort',cancel));
}
