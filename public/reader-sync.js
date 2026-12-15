import {updatePosition} from './visit-cache.js';
import {measure} from './timings.js';
// Only replay operations that the server handles idempotently.
const allowed=/^\/api\/(?:stories\/[^/?]+\/(?:position|complete|check\/\d+)|practice\/sets\/[a-f0-9-]+\/submit|word-action|reading-interval)$/;
let owner,revision,send,db,active,retry,warning,failures=0;
const queue=[],waiters=[];
export const pendingCount=()=>queue.length;
export const hasPending=prefix=>queue.some(item=>item.path.startsWith(prefix));
export function actionKey(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}
function status(message){
  let box=document.querySelector('.sync-status');
  if(!message){box?.remove();return;}
  if(!box){
    box=document.createElement('button');
    box.className='sync-status';
    box.setAttribute('aria-live','polite');
    box.onclick=()=>{box.remove();drain();};
    document.body.append(box);
  }
  box.textContent=message;
}
function storage(method,...args){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('actions','readwrite');
    const request=tx.objectStore('actions')[method](...args);
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error);
  });
}
export async function startSync(session,request){
  send=request;
  owner=session.syncOwner;
  if(!owner)return;
  revision=session.syncRevision;
  try{
    db=await new Promise((resolve,reject)=>{
      const open=indexedDB.open('dudian-progress',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('actions',{autoIncrement:true,keyPath:'key'});
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>resolve(open.result);
    });
    for(const row of await storage('getAll')){
      if(row.owner===owner && allowed.test(row.path))queue.push(row);
    }
  }catch{db=null;}
  window.addEventListener('online',drain);
  drain();
}
export function save(path,data){
  if(!owner || !allowed.test(path))return send(path,data);
  if(path.endsWith('/position')){
    // A quick return to the same chapter should include the latest local move.
    updatePosition(path.slice(0,-'/position'.length),data);
  }
  const record={owner,revision,path,data};
  const stored=db?storage('add',record).catch(()=>null):Promise.resolve(null);
  return new Promise((resolve,reject)=>{
    queue.push({...record,stored,resolve,reject});
    drain();
  });
}
export async function settled(){
  if(queue.length)await new Promise(resolve=>waiters.push(resolve));
}
function drain(){
  if(active || !queue.length)return active;
  clearTimeout(retry);
  warning=setTimeout(()=>status('Saving progress…'),1500);
  active=processQueue().finally(()=>{
    clearTimeout(warning);
    active=null;
    if(queue.length)retry=setTimeout(drain,Math.min(60000,1000*2**failures));
    else {
      status('');
      for(const done of waiters.splice(0))done();
      window.dispatchEvent(new Event('reader-refresh'));
    }
  });
  return active;
}
async function processQueue(){
  while(queue.length){
    const item=queue[0];
    if(item.stored){
      item.key=await item.stored;
      if(!item.key)status('Saving in memory only. Keep this page open.');
    }
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),15000);
    try{
      const finish=measure('save');
      const result=await send(item.path,item.data,controller.signal,false,{
        'X-Reader-Revision':item.owner+':'+item.revision
      });
      finish(0,queue.length);
      item.resolve?.(result);
    }catch(error){
      if(error.status===412){
        location.reload();
        return;
      }
      if(!error.status || [401,408,429].includes(error.status) || error.status>=500){
        failures++;
        if(failures>=2 || !item.key)status(item.key?'Progress pending. Tap to retry.':'Save unavailable. Keep this page open and tap to retry.');
        return;
      }
      item.reject?.(error);
      const notice=document.querySelector('#notice');
      if(notice)notice.textContent=error.message;
    }finally{clearTimeout(timeout);}
    failures=0;
    if(item.key)await storage('delete',item.key).catch(()=>{});
    queue.shift();
  }
}
