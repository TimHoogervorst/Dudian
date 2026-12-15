import {read,invalidate} from './visit-cache.js';
import {recordRequest} from './timings.js';
import {storyFragment} from './resume-route.js';
export const phoneLayout='(max-width:640px), (orientation:landscape) and (max-height:500px) and (pointer:coarse)';
const listeners = new Map();
const routes = new Map();
export function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined && text !== null) element.textContent = text;
  if (className) element.className = className;
  return element;
}
export function link(label,href,className) {
  const a = el('a',label,className);
  if(href.startsWith('#')) {
    const hash=String(href);
    if(!hash.startsWith('#/') || !/^#\/[A-Za-z0-9._~/%-]*$/.test(hash)) {
      throw Error('Unsupported link destination.');
    }
    a.href=hash;
  }
  else if(href==='/login?account')a.href='/login?account';
  else {
    const url=new URL(href);
    if(url.protocol!=='https:')throw Error('Unsupported link destination.');
    a.href=url.href;
  }
  return a;
}
export async function api(path,data,signal,keepalive=false,headers={}) {
  if(data===undefined)return read(path,signal,s=>request(path,data,s,keepalive,headers));
  const result=await request(path,data,signal,keepalive,headers);
  invalidate(path,data,result);
  return result;
}
async function request(path,data,signal,keepalive,headers){
  const start=performance.now();
  const options = data===undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)};
  const res=await fetch(path,{...options,headers:{...options.headers,...headers},signal,keepalive});
  const result=await res.json();
  recordRequest(start,res.headers?.get?.('Server-Timing'));
  if(res.status===401 && ['/','/index.html'].includes(location.pathname) && sessionStorage.getItem('dudian.reader')){
    sessionStorage.setItem('dudian.resume.user',sessionStorage.getItem('dudian.reader'));
    sessionStorage.setItem('dudian.resume.route',storyFragment(location.hash));
    location.replace('/login');
  }
  if(!res.ok) throw Object.assign(Error(result.error || 'Request failed.'),{name:'HttpResponseError',status:res.status});
  return result;
}
// Finish writes from the previous page before a new page reads shared learner state.
export function pageNavigation(onError=()=>{}) {
  let close=()=>[], ready=Promise.resolve();
  return {next(){
    const closing=close();
    ready=Promise.allSettled([ready,...closing]).then(results=>{
      for(const result of results)if(result.status==='rejected')onError(result.reason);
    });
    const controller=new AbortController(), cleanups=[];
    close=()=>{
      controller.abort();
      return cleanups.map(cleanup=>{try{return cleanup();}catch(error){return Promise.reject(error);}});
    };
    return {signal:controller.signal,ready,onLeave(fn){if(!controller.signal.aborted)cleanups.push(fn);}};
  }};
}
export const ui={
  el,link,api,
  on(name,fn) { if(!listeners.has(name))listeners.set(name,[]); listeners.get(name).push(fn); },
  async emit(name,payload) {
    for(const fn of listeners.get(name)??[]) {
      if(payload.signal?.aborted)return;
      await fn(payload);
    }
  },
  route(name,fn) { routes.set(name,fn); },
  routes,
  notice(message) { document.querySelector('#notice').textContent=message; },
  navigate(path) { location.hash=path.startsWith('/')?path:'/'+path; },
};
