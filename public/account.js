import {api,el,link,ui} from './ui.js';
import {icon} from './icons.js';
import {showBadges} from './badges.js';

export function portrait(id){
  const img=el('img');
  img.src='/'+id+'-avatar.webp';
  img.alt='';
  return img;
}

export function accountLink(username){
  const open=link('','#/profile','profile-link');
  open.setAttribute('aria-label','Profile for '+username);
  open.title='Your profile';
  open.append(icon('person'));
  return open;
}

export async function profilePage({root,signal},username){
  const profile=await api('/api/profile',undefined,signal);
  if(signal.aborted)return;
  const names=Object.fromEntries(profile.unlocked.map(a=>[a.id,a.name]));
  const actions=el('div',null,'profile-actions');
  const settings=link('Settings','#/settings');
  settings.prepend(icon('settings'));
  const logout=el('button','Log out');
  logout.prepend(icon('logout'));
  logout.onclick=async()=>{
    logout.disabled=true;
    try{await api('/api/logout',{});location.reload();}
    catch(error){logout.disabled=false;ui.notice(error.message);}
  };
  actions.append(settings,logout);
  const hero=el('section',null,'profile-hero');
  const stage=el('div',null,'avatar-stage');
  const avatar=el('button',null,'avatar-portrait');
  const picker=el('div',null,'avatar-picker');
  picker.id='avatar-picker';
  avatar.setAttribute('aria-controls',picker.id);
  function toggle(open){
    picker.hidden=!open;
    avatar.setAttribute('aria-expanded',String(open));
    stage.classList.toggle('is-editing',open);
    if(open)picker.querySelector('[aria-pressed="true"]').focus();
  }
  function select(id){
    profile.avatar=id;
    avatar.replaceChildren(portrait(id));
    avatar.setAttribute('aria-label','Change avatar, currently '+names[id]);
    for(const choice of picker.querySelectorAll('button'))choice.setAttribute('aria-pressed',String(choice.value===id));
  }
  picker.append(el('h2','Choose your avatar'));
  for(const [id,name] of Object.entries(names)){
    const choice=el('button',name);
    choice.value=id;
    choice.prepend(portrait(id));
    choice.onclick=async()=>{
      const buttons=picker.querySelectorAll('button');
      buttons.forEach(b=>b.disabled=true);
      try{
        const saved=await api('/api/profile',{avatar:id});
        select(saved.avatar);
        toggle(false);
        if(!signal.aborted)avatar.focus();
      }catch(error){ui.notice(error.message);}
      finally{buttons.forEach(b=>b.disabled=false);}
    };
    picker.append(choice);
  }
  avatar.onclick=()=>toggle(picker.hidden);
  stage.onkeydown=event=>{
    if(event.key==='Escape' && !picker.hidden){toggle(false);avatar.focus();}
  };
  select(profile.avatar);
  window.addEventListener('avatar-selected',event=>{
    if(Object.hasOwn(names,event.detail))select(event.detail);
  },{signal});
  toggle(false);
  stage.append(avatar,picker);
  hero.append(stage,el('h1',username));
  const collection=el('section',null,'profile-collection');
  collection.append(el('h2','Your badges'));
  if(profile.badges.length)showBadges(collection,profile.badges);
  else collection.append(el('p','Your first badge will appear here when you earn it.','badge-empty'));
  root.append(actions,hero,collection);
}
