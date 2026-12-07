let queue=Promise.resolve();
export function recordVisit(event){
  const send=()=>fetch('/api/visit',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({event,screen:innerWidth<640?'phone':innerWidth<1024?'tablet':'desktop'}),keepalive:true,signal:AbortSignal.timeout(3000)});
  queue=queue.then(()=>navigator.locks?navigator.locks.request('dudian-visit',send):send()).catch(()=>{});
  return queue;
}
export function startVisits(){
  const visible=()=>{if(!document.hidden)void recordVisit();};
  visible();
  setInterval(visible,30000);
  document.addEventListener('visibilitychange',visible);
}
