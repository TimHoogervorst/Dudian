import {api,el,ui} from './ui.js';
import {cached,stale} from './visit-cache.js';
import {feedbackFooter} from './feedback.js';
import {revealAvatars} from './avatar-unlocks.js';
import {measure} from './timings.js';

const views=new Map();
let generation=0;
const appearance=()=>document.documentElement.dataset.appearance;
export function clearTabs(){
  generation++;
  for(const view of views.values())view.controller.abort();
  views.clear();
}
export function changedTab(name,path){
  for(const view of views.values()){
    if(view.paths.has(path))view.dirty=true;
  }
  return views.get(name)?.dirty;
}

// A tab owns its controls and listeners until a different query replaces it.
// Activating a different tab only detaches its DOM.
function prepare(name,hash,parts,draw){
  const controller=new AbortController(),{signal}=controller;
  const root=el('div',null,'page page-'+name+' page-with-footer');
  const view={root,hash,tutorial:!!ui.tutorial,initial:hash,controller,paths:new Set(),loading:new Set(),appearance:appearance(),show:[]};
  const context={root,parts,signal,
    onShow(fn){view.show.push(fn);},
    replaceHash(value){
      view.hash=value;
      if(root.isConnected && !root.inert)history.replaceState(null,'',value);
    },
    load(path){
      if(name==='library')view.paths.clear();
      view.paths.add(path);
      view.loading.add(path);
      return api(path,undefined,signal).finally(()=>view.loading.delete(path));
    }
  };
  views.get(name)?.controller.abort();
  views.set(name,view);
  view.ready=(async()=>{
    await draw(context);
    signal.throwIfAborted();
    if(name==='home'){
      // The weekly history can finish after the dashboard is interactive.
      void ui.emit(name,context).catch(error=>{if(!signal.aborted)window.reportBrowserError?.(error);});
    }else await ui.emit(name,context);
    signal.throwIfAborted();
    feedbackFooter(root,name,parts,signal);
    view.count=root.querySelectorAll('.lib-tile,.managed-story').length;
    view.hit=context.cacheHit;
    view.done=true;
  })().catch(error=>{
    controller.abort();
    if(views.get(name)===view)views.delete(name);
    throw error;
  });
  return view;
}

function placeholder(name,label){
  const page=el('div',null,'page page-with-footer tab-placeholder loading-'+name);
  page.setAttribute('role','status');
  page.append(el('span','Loading '+label,'loading-label'));
  if(name==='progression')page.append(el('h1',label));
  else if(name==='home')page.append(el('div',null,'loading-hero'));
  else{
    const bar=el('div',null,'loading-toolbar');
    bar.append(el('span','Search'),el('span','Filters'));
    if(name==='library'&&!ui.guest)bar.append(el('span','Practice'));
    page.append(bar);
  }
  const grid=el('div',null,'loading-grid');
  for(let i=0;i<(name==='progression'?7:name==='library'?18:6);i++)grid.append(el('div'));
  page.append(grid);
  return page;
}

export async function showTab({name,label,parts,draw,main,signal,fromTop,top,finish,pending}){
  const hash=location.hash||'#/home';
  let view=views.get(name);
  const match=view && (view.hash===hash || (!view.visited && view.initial===hash));
  const reuse=match && !(name==='home' && (ui.tutorial || view.tutorial)) && view.appearance===appearance() && !(view.dirty && view.root.isConnected);
  const retained=reuse && view.done;
  if(!retained){
    main.setAttribute('aria-busy','true');
    if(main.firstElementChild?.classList.contains('page-'+name)){
      main.firstElementChild.inert=true;
    }else{
      const skeleton=measure('skeleton');
      main.replaceChildren(placeholder(name,label));
      if(fromTop)window.scrollTo({top:0,behavior:'instant'});
      skeleton();
    }
    if(!reuse)view=prepare(name,hash,parts,draw);
    await view.ready;
    if(signal.aborted || view.controller.signal.aborted)return;
  }
  const current=retained?fromTop:window.scrollY;
  if(view.hash!==hash)history.replaceState(null,'',view.hash);
  if(view.root.inert)view.root.inert=false;
  // Scrolling after insertion forces synchronous layout of the entire result grid.
  // Reserve enough height on the outgoing page, then swap before the next paint.
  if(top!==current){
    if(top>current){
      const space=el('div');
      space.style.minHeight='calc(100vh + '+top+'px)';
      main.append(space);
    }
    window.scrollTo({top,behavior:'instant'});
  }
  main.replaceChildren(view.root);
  main.removeAttribute('aria-busy');
  finish(view.count,pending(),retained?true:view.hit,retained?'retained':'built');
  const activate=async()=>{
    if(!ui.guest && !view.visited && name==='progression')await revealAvatars(view.root);
    if(!ui.guest && !view.visited && name==='home')void revealAvatars(view.root);
    if(signal.aborted || view.controller.signal.aborted)return;
    view.visited=true;
    for(const fn of view.show)fn();
  };
  void activate();
  return view.hash;
}

export function refreshTab(name){
  const view=views.get(name);
  if(!view?.done)return;
  for(const path of view.paths){
    if(view.loading.has(path))continue;
    if(!cached(path))view.dirty=true;
    else if(stale(path))void api(path,undefined,view.controller.signal).catch(()=>{});
  }
  return view.dirty;
}

export function warmTabs(tabs){
  const network=navigator.connection;
  if(network?.saveData || ['slow-2g','2g','3g'].includes(network?.effectiveType))return;
  const visit=generation;
  const queue=tabs.map(([name])=>name);
  function schedule(){
    if(!queue.length)return;
    if(window.requestIdleCallback)requestIdleCallback(next);
    else setTimeout(next,500);
  }
  async function next(){
    if(visit!==generation)return;
    if(document.hidden){document.addEventListener('visibilitychange',schedule,{once:true});return;}
    const name=queue.shift(),draw=ui.routes.get(name);
    if(draw && !(ui.guest && name==='progression') && !views.has(name)){
      try{await prepare(name,'#/'+name,[],draw).ready;}
      catch{/* Retry on demand when the learner opens this tab. */}
    }
    schedule();
  }
  schedule();
}
