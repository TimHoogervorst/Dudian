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
    try{await api('/api/logout',{});sessionStorage.removeItem('dudian.reader');location.replace('/login');}
    catch(error){logout.disabled=false;ui.notice(error.message);}
  };
  actions.append(settings,logout);
  const hero=el('section',null,'profile-hero');
  const stage=el('div',null,'avatar-stage');
  const avatar=el('div',null,'avatar-portrait');
  avatar.setAttribute('aria-live','polite');
  const ids=profile.unlocked.map(a=>a.id);
  let saving=false;
  function select(id){
    profile.avatar=id;
    const image=portrait(id);
    image.alt=names[id];
    avatar.replaceChildren(image);
  }
  function arrow(label,step){
    const button=el('button',null,'avatar-arrow');
    button.setAttribute('aria-label',label);
    button.title=label;
    const glyph=icon('arrow');
    if(step<0)glyph.classList.add('points-left');
    button.append(glyph);
    button.onclick=async()=>{
      if(saving)return;
      saving=true;
      const index=(ids.indexOf(profile.avatar)+step+ids.length)%ids.length;
      try{
        const saved=await api('/api/profile',{avatar:ids[index]});
        if(!signal.aborted)select(saved.avatar);
      }catch(error){if(!signal.aborted)ui.notice(error.message);}
      finally{saving=false;}
    };
    return button;
  }
  select(profile.avatar);
  window.addEventListener('avatar-selected',event=>{
    if(Object.hasOwn(names,event.detail))select(event.detail);
  },{signal});
  stage.append(avatar);
  if(ids.length>1){
    stage.prepend(arrow('Previous avatar',-1));
    stage.append(arrow('Next avatar',1));
  }
  hero.append(stage,el('h1',username));
  const collection=el('section',null,'profile-collection');
  collection.append(el('h2','Your badges'));
  if(profile.badges.length)showBadges(collection,profile.badges,{compact:true});
  else collection.append(el('p','Your first badge will appear here when you earn it.','badge-empty'));
  root.append(actions,hero,collection);
}
