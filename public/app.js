import {storyFragment} from './resume-route.js';
import {feedbackFooter} from './feedback.js';
import {startVisits,recordVisit} from './visits.js';
import {guestChapter,guestSummary,guestAccountPrompt} from './guest.js';
import {ui,el,link,api,pageNavigation} from './ui.js';
import {reader} from './reader.js';
import {welcomeReader} from './placement.js';
import {accountMenu,accountSettings,profilePage} from './account.js';
import {resetSettings} from './reset-settings.js';
import {scoringSettings} from './scoring-settings.js';
import {revealAvatars} from './avatar-unlocks.js';
import {icon} from './icons.js';
import {setupReleaseDialog} from './release-dialog.js';
const root=document.querySelector('main');
const nav=document.querySelector('#nav');
document.querySelector('.skip').onclick=event=>{event.preventDefault();root.focus();};
const tabs=[
  ['stories','Library','book'],
  ['library','Dictionary','dictionary'],
  ['progression','Progression','flag'],
];
for(const [route,name,mark] of tabs) {
  const a=link(name,'#/'+route);
  a.prepend(icon(mark));nav.append(a);
}
function positionNavPill(){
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
  await ui.emit('settings-reading',{...context,root:slot});
  if(!ui.guest && !context.signal.aborted)await scoringSettings(context);
}
const pages={read:reader};
const navigation=pageNavigation(error=>ui.notice(error.message));
let libraryReturn,dictionaryReturn;
async function render(event) {
  const session=navigation.next();
  const [route='home',...parts]=location.hash.replace(/^#\/?/,'').split('/').filter(Boolean).map(decodeURIComponent);
  const name=['reading','practice'].includes(route)?'stories':route;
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
  const stage=['library','stories','progression','home'].includes(name);
  if(stage && root.firstElementChild)root.firstElementChild.inert=true;
  else root.replaceChildren(page);
  ui.notice('');
  const tab=tabs.find(([route])=>route===name);
  document.title=(tab?.[1]??(name==='home'?'Reading desk':name.charAt(0).toUpperCase()+name.slice(1)))+' · Dudian';
  for(const a of nav.children) {
    if(a.hash==='#/'+name)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  positionNavPill();
  try {
    await session.ready;
    if(!(await api('/api/catalog-readiness',undefined,session.signal)).ready){
      if(!session.signal.aborted)location.reload();
      return;
    }
    if(session.signal.aborted)return;
    const draw=ui.routes.get(name)??(Object.hasOwn(pages,name)?pages[name]:null);
    if(!draw){page.replaceChildren(el('h1','Page not found.'),link('Back to reading desk','#/home','text-link'));root.replaceChildren(page);return;}
    const context={root:page,parts,libraryReturn,...session};
    await draw(context);
    if(!session.signal.aborted && ['read','introduction'].includes(name))void recordVisit('story');
    if(session.signal.aborted)return;
    if(stage)root.replaceChildren(page);
    if(!ui.guest&&name==='progression')await revealAvatars(page);
    if(name!=='read')await ui.emit(name,context);
    if(!session.signal.aborted)feedbackFooter(page,name,parts,session.signal);
    if(!ui.guest && ['summary','profile','home'].includes(name) && !session.signal.aborted)void revealAvatars(page);
  } catch(e){ if(!session.signal.aborted) {window.reportBrowserError?.(e);page.replaceChildren(el('h1','Unable to open page'),el('p',e.message),link('Back to reading desk','#/home','text-link'));root.replaceChildren(page);} }
}
window.addEventListener('unhandledrejection',e=>{ui.notice(e.reason?.message||'The action could not be completed.');});
try {
  const {username,appearance}=await api('/api/session');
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
  }else await welcomeReader(root);
  const menu=accountMenu(username??'guest',ui.accountLabel);
  nav.after(menu);
  pages.settings=context=>settingsPage(context,saved=>{
    username=saved.username;
    sessionStorage.setItem('dudian.reader',username);
    menu.querySelector('.profile-link').setAttribute('aria-label','Account menu for '+username);
  });
  pages.profile=ui.guest?guestAccountPrompt:context=>profilePage(context,username);
  for(const name of assets.js){const module=await import('/features/'+encodeURIComponent(name));await module.setup?.(ui);}
  window.addEventListener('hashchange',render);
  await render();
}
