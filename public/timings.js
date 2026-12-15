const budgets={skeleton:32,press:100,answer:100,chapter:150,stories:100,home:100,library:100,progression:100,startup:0,save:0};
const requests=[],blocks=[];
export function recordRequest(start,timing=''){
  const duration=name=>Number(timing?.match(new RegExp(name+';dur=([0-9.]+)'))?.[1]??0);
  requests.push({start,end:performance.now(),server:duration('server'),database:duration('db')});
  if(requests.length>64)requests.shift();
}
export function measure(action,hit=false){
  if(!Object.hasOwn(budgets,action))return ()=>{};
  const start=action==='startup'?0:performance.now();
  return (items=0,pending=0,actualHit=hit,view)=>{
    if(action==='startup'){
      const script=performance.getEntriesByName(location.origin+'/app.js')[0];
      actualHit=Boolean(script && script.transferSize===0 && script.decodedBodySize);
    }
    const ready=performance.now();
    if(typeof requestAnimationFrame!=='function'||document.hidden)return;
    requestAnimationFrame(()=>setTimeout(()=>{
      if(document.hidden)return;
      const end=performance.now();
      const budget=view==='retained'?32:actualHit || action==='press' || action==='skeleton'?budgets[action]:0;
      const prepareBudget=view==='retained'||action==='skeleton'?5:0;
      const api=requests.filter(r=>r.start>=start && r.end<=end);
      const blocked=blocks.filter(r=>r.startTime>=start).reduce((sum,r)=>sum+r.duration,0);
      const detail={view,prepare:ready-start,prepareBudget,budget,hit:actualHit,items,pending,blocked,api,paintDelay:end-ready};
      performance.measure('reader.'+action,{start,end,detail});
      performance.clearMeasures('reader.'+action);
      window.reportReaderTiming?.(action,start,end,detail);
    },0));
  };
}
export function installTimings(){
  document.addEventListener('pointerdown',event=>{
    if(event.target.closest('button,a.button,#nav a'))measure('press')();
  },true);
  if(globalThis.PerformanceObserver?.supportedEntryTypes.includes('longtask')){
    new PerformanceObserver(list=>{
      blocks.push(...list.getEntries());
      if(blocks.length>32)blocks.splice(0,blocks.length-32);
    }).observe({type:'longtask'});
  }
}
