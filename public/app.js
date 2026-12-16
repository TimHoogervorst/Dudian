import {clearTabs,changedTab,showTab,warmTabs,refreshTab} from './tab-views.js';
import {beginVisit,clearVisit,expirePages,expireReading,cached} from './visit-cache.js';
import {startSync,pendingCount} from './reader-sync.js';
import {measure,installTimings} from './timings.js';
import {storyFragment} from './resume-route.js';
import {feedbackFooter} from './feedback.js';
import {startVisits,recordVisit} from './visits.js';
import {guestChapter,guestSummary,guestAccountPrompt} from './guest.js';
import {ui,el,link,api,pageNavigation,phoneLayout} from './ui.js';
import {reader} from './reader.js';
import {welcomeReader} from './placement.js';
import {setupTutorial,tutorialPage,tutorialPrompts} from './tutorial.js';
import {accountMenu,accountSettings,profilePage} from './account.js';
import {resetSettings} from './reset-settings.js';
import {scoringSettings} from './scoring-settings.js';
import {revealAvatars} from './avatar-unlocks.js';
import {icon} from './icons.js';
import {setupReleaseDialog} from './release-dialog.js';
const views=new Map(),scrolls=new Map();
let displayed,refreshTimer,foreground=0,started=false;
const root=document.querySelector('main');
const nav=document.querySelector('#nav');
document.querySelector('.skip').onclick=event=>{event.preventDefault();root.focus();};
const tabs=[
  ['home','Home','home'],
  ['stories','Library','book'],
  ['library','Dictionary','dictionary'],
  ['progression','Progression','flag'],
];
for(const [route,name,mark] of tabs) {
  const a=link(name,'#/'+route);
  a.prepend(icon(mark));nav.append(a);
  a.addEventListener('click',event=>{
    if((!a.hasAttribute('aria-current') || !displayed) && views.has(route) && !event.ctrlKey && !event.metaKey){
      event.preventDefault();location.hash=views.get(route);return;
    }
    if(displayed && a.hasAttribute('aria-current') && !event.ctrlKey && !event.metaKey){
      event.preventDefault();window.scrollTo(0,0);
    }
  });
}
const phone=matchMedia(phoneLayout);
phone.addEventListener('change',positionNavPill);
function positionNavPill(){
  if(phone.matches)return;
  const active=nav.querySelector('[aria-current=page]');
  if(!active)return;
  nav.style.setProperty('--pill-left',active.offsetLeft+'px');
  nav.style.setProperty('--pill-top',active.offsetTop+'px');
  nav.style.setProperty('--pill-width',active.offsetWidth+'px');
  nav.style.setProperty('--pill-height',active.offsetHeight+'px');
}
const navSize=new ResizeObserver(positionNavPill);
navSize.observe(nav);
for(const tab of nav.children)navSize.observe(tab);
async function settingsPage(context,onSaved) {
  const {root}=context;
  if(!ui.guest){
    const account=await api('/api/account',undefined,context.signal);
    if(context.signal.aborted)return;
    root.append(accountSettings(account,onSaved),resetSettings(context.signal));
  }
  const group=el('section',null,'settings-group'),slot=el('div',null,'settings-card');
  group.append(el('h2','Your preferences'),slot);root.append(group);
  const appearance=el('button',null,'appearance-switch');
  appearance.type='button';
  appearance.setAttribute('role','switch');
  appearance.setAttribute('aria-label','Dark appearance');
  const mode=el('span');
  appearance.append(el('span',null,'switch-track'),mode);
  function showMode(value){
    appearance.setAttribute('aria-checked',String(value==='dark'));
    mode.textContent=value==='dark'?'Dark':'Light';
  }
  showMode(document.documentElement.dataset.appearance);
  appearance.onclick=async()=>{
    if(appearance.hasAttribute('aria-disabled'))return;
    const previous=document.documentElement.dataset.appearance;
    const next=previous==='dark'?'light':'dark';
    appearance.setAttribute('aria-disabled','true');
    showMode(next);
    window.applyReaderAppearance(next,false);
    try {
      if(!ui.guest)await api('/api/reader-preferences/appearance',{appearance:next});
      window.applyReaderAppearance(next);
    } catch(error) {
      window.applyReaderAppearance(previous,false);
      showMode(previous);
      ui.notice(error.message);
    } finally { appearance.removeAttribute('aria-disabled'); }
  };
  slot.append(appearance);
  context.present();
  await ui.emit('settings-reading',{...context,root:slot});
  if(!ui.guest && !context.signal.aborted)await scoringSettings(context);
}
const pages={read:reader};
const navigation=pageNavigation(error=>ui.notice(error.message));
let libraryReturn,dictionaryReturn;
function refreshVisible(path){
  const changed=path?changedTab(displayed,path):refreshTab(displayed);
  if(!displayed || !changed)return;
  clearTimeout(refreshTimer);
  refreshTimer=setTimeout(()=>{
    if(!displayed)return;
    const dialog=document.querySelector('dialog[open]');
    const input=document.activeElement;
    if(dialog)dialog.addEventListener('close',()=>refreshVisible(),{once:true});
    else if(input?.matches('input,textarea,select'))input.addEventListener('blur',()=>refreshVisible(),{once:true});
    else void render();
  },100);
}
async function render(event) {
  if(event?.newURL && event.newURL!==location.href)return;
  clearTimeout(refreshTimer);
  const fromTop=window.scrollY;
  if(displayed){
    const hash=event?.oldURL?new URL(event.oldURL).hash:location.hash;
    if(hash.startsWith('#/'+displayed) || (!hash && displayed==='home')){
      views.set(displayed,hash||'#/home');
      scrolls.set(hash||'#/home',fromTop);
      if(scrolls.size>64)scrolls.delete(scrolls.keys().next().value);
    }
  }
  displayed=null;
  const session=navigation.next();
  const [route='home',...parts]=location.hash.replace(/^#\/?/,'').split('/').filter(Boolean).map(decodeURIComponent);
  const name=['reading','practice'].includes(route)?'stories':route;
  document.querySelector('.account-menu')?.classList.toggle('account-active',['profile','settings'].includes(name));
  const stagePath=ui.guest && ['stories','home'].includes(name)?'/api/guest/catalog':{stories:'/api/history?focus',home:'/api/history?home&focus',progression:'/api/progression'}[name];
  const action=!started?'startup':event && !(name==='library' && parts[1]==='entry')?(name==='read'?'chapter':name):'refresh';
  started=true;
  const finish=measure(action,
    stagePath?cached(stagePath):name==='read'?cached('/api/stories/'+encodeURIComponent(parts[0])):views.has(name));
  const previous=event?.oldURL && new URL(event.oldURL).hash;
  if(name==='exercises'||(name==='library'&&parts[1]==='entry')){
    dictionaryReturn=history.state?.dictionaryReturn??(previous?.startsWith('#/library/browse/')?previous:dictionaryReturn);
    if(dictionaryReturn)history.replaceState({...history.state,dictionaryReturn},'');
  }else dictionaryReturn=undefined;
  if(!['introduction','read','summary'].includes(name)){
    libraryReturn=undefined;
  }else{
    // Keep the originating view on each reading entry for refresh and browser Back.
    libraryReturn=history.state?.libraryReturn ?? (previous?.startsWith('#/stories/')?previous:libraryReturn);
    if(libraryReturn)history.replaceState({...history.state,libraryReturn},'');
  }
  const page=el('div',null,'page page-'+(Object.hasOwn(pages,name)||ui.routes.has(name)?name:'missing'));
  const tab=tabs.find(([route])=>route===name);
  if((name==='library' && parts[1]==='entry') || name==='profile')page.classList.add('page-with-footer');
  const tabPage=tab && !(name==='library' && parts[1]==='entry');
  // Keep the last view painted while the next route loads, including across redirects.
  if(root.firstElementChild){
    for(const dialog of root.querySelectorAll('dialog[open]'))dialog.close();
    if(!tabPage)root.firstElementChild.inert=true;
  }
  if(!tabPage)root.setAttribute('aria-busy','true');
  function present(){
    if(session.signal.aborted || page.isConnected || !page.hasChildNodes())return;
    root.replaceChildren(page);
    root.removeAttribute('aria-busy');
    window.scrollTo({top:0,behavior:'instant'});
  }
  ui.notice('');
  document.title=(tab?.[1]??(name==='home'?'Reading desk':name.charAt(0).toUpperCase()+name.slice(1)))+' · Dudian';
  for(const a of nav.children) {
    if(a.hash==='#/'+name)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  positionNavPill();
  try {
    if(await tutorialPage(name,page,present,session.signal,()=>void render()))return;
    const draw=ui.routes.get(name)??(Object.hasOwn(pages,name)?pages[name]:null);
    if(tabPage && draw){
      const hash=await showTab({name,label:tab[1],parts,draw,main:root,signal:session.signal,fromTop,
        top:scrolls.get(location.hash||'#/home')??0,finish,pending:pendingCount});
      if(hash && !session.signal.aborted){
        displayed=name;
        views.set(name,hash);
        if(name==='home')await tutorialPrompts(root.firstElementChild,session.signal,()=>void render());
        refreshVisible();
      }
      return;
    }
    if(!pendingCount() && !['home','stories','library','progression','read','summary'].includes(name))await session.ready;
    if(!(await api('/api/catalog-readiness',undefined,session.signal)).ready){
      if(!session.signal.aborted)location.reload();
      return;
    }
    if(session.signal.aborted)return;
    if(!draw){page.replaceChildren(el('h1','Page not found.'),link('Back to reading desk','#/home','text-link'));present();return;}
    const context={root:page,parts,libraryReturn,present,...session};
    await draw(context);
    if(!session.signal.aborted && ['read','introduction'].includes(name))void recordVisit('story');
    if(session.signal.aborted)return;
    present();
    if(!page.isConnected)return;
    finish(page.querySelectorAll('.lib-tile,.managed-story').length,pendingCount(),context.cacheHit);
    if(name!=='read')await ui.emit(name,context);
    if(!session.signal.aborted)feedbackFooter(page,name,parts,session.signal);
    if(!ui.guest && ['summary','profile'].includes(name) && !session.signal.aborted)void revealAvatars(page);
  } catch(e){ if(!session.signal.aborted) {window.reportBrowserError?.(e);page.replaceChildren(el('h1','Unable to open page'),el('p',e.message),link('Back to reading desk','#/home','text-link'));present();} }
}
window.addEventListener('unhandledrejection',e=>{ui.notice(e.reason?.message||'The action could not be completed.');});
try {
  const session=await api('/api/session');
  const {username,appearance}=session;
  beginVisit(()=>{clearTabs();views.clear();scrolls.clear();});
  installTimings();
  await startSync(session,api);
  const refresh=async()=>{
    if(document.hidden||Date.now()-foreground<5000)return;
    foreground=Date.now();
    const current=root.firstElementChild;
    try{
      const latest=await api('/api/session');
      if(latest.syncOwner!==session.syncOwner || latest.syncRevision!==session.syncRevision){
        clearVisit();location.reload();return;
      }
      expirePages();
      if(!pendingCount())expireReading();
      if(displayed && current===root.firstElementChild)refreshVisible();
    }catch{/* Keep the current reading visible during an interruption. */}
  };
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('focus',refresh);
  window.addEventListener('pageshow',e=>{if(e.persisted){foreground=0;void refresh();}});
  window.addEventListener('reader-refresh',event=>refreshVisible(event.detail));

  if(!username) {
    const shared=/^#\/(read|introduction)\//.test(location.hash);
    if(sessionStorage.getItem('dudian.reader') || !(shared || location.search==='?explore' || localStorage.getItem('dudian.exploring')))location.replace('/login'+location.hash);
    else {
      ui.guest=true;
      localStorage.setItem('dudian.exploring','1');
      history.replaceState(history.state,'','/?explore'+location.hash);
      await startReader(null);
    }
  }
  else {
    const resume=storyFragment(sessionStorage.getItem('dudian.resume.route'));
    const owner=sessionStorage.getItem('dudian.resume.user');
    sessionStorage.removeItem('dudian.resume.user');
    sessionStorage.removeItem('dudian.resume.route');
    if(!location.hash && owner===username && resume)history.replaceState(null,'','#'+resume.slice(1));
    window.applyReaderAppearance(appearance);
    await startReader(username);
  }
} catch(e){
  window.reportBrowserError?.(e);
  const retry=el('button','Retry');
  retry.onclick=()=>location.reload();
  root.replaceChildren(el('h1','Reader temporarily unavailable'),retry);
}

async function startReader(username) {
  ui.releaseReady=setupReleaseDialog();
  startVisits();
  if(username)sessionStorage.setItem('dudian.reader',username);
  const assets=await api(ui.guest?'/api/guest/features':'/api/features');
  for(const name of assets.css){ const l=document.createElement('link');l.rel='stylesheet';l.href='/features/'+encodeURIComponent(name);document.head.append(l); }
  if(ui.guest){
    const registration=await api('/api/registration');
    ui.accountLabel=registration.enabled?'Sign in or create an account':'Sign in';
    pages.progression=guestAccountPrompt;
    pages.summary=guestSummary;
    ui.on('reader-ready',guestChapter);
  }else{
    await welcomeReader(root);
    await setupTutorial();
  }
  const menu=accountMenu(username??'guest',ui.accountLabel);
  nav.after(menu);
  pages.settings=context=>settingsPage(context,saved=>{
    username=saved.username;
    sessionStorage.setItem('dudian.reader',username);
    menu.querySelector('.profile-link').setAttribute('aria-label','Account menu for '+username);
  });
  pages.profile=ui.guest?guestAccountPrompt:context=>profilePage(context,username);
  const modules=await Promise.all(assets.js.map(name=>import('/features/'+encodeURIComponent(name))));
  for(const module of modules)await module.setup?.(ui);
  if(!(await api('/api/catalog-readiness')).ready){location.reload();return;}
  window.addEventListener('hashchange',render);
  await render();
  warmTabs(tabs);
}
