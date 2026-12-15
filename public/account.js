import {pendingCount,settled} from './reader-sync.js';
import {api,el,link,ui} from './ui.js';
import {icon} from './icons.js';
import {showBadgeCollection} from './badges.js';

export function portrait(id){
  const img=el('img');
  img.src='/'+id+'-avatar.webp';
  img.alt='';
  return img;
}

export function accountMenu(username,guestLabel){
  const menu=el('div',null,'account-menu');
  const toggle=el('button',null,'profile-link');
  toggle.setAttribute('aria-label','Account menu for '+username);
  toggle.title='Account menu';
  toggle.append(icon('person'),el('span',guestLabel?'Account':'Profile','profile-tab-label'));
  const links=el('div',null,'account-menu-links');
  links.id='account-menu-links';
  toggle.setAttribute('aria-controls',links.id);
  function setOpen(open){
    links.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
  }
  setOpen(false);
  toggle.onclick=()=>setOpen(links.hidden);
  for(const [name,route,mark] of [[guestLabel??'Profile','profile','person'],['Settings','settings','settings']]){
    const item=link(name,guestLabel && route==='profile'?'/login?account':'#/'+route);
    item.prepend(icon(mark));
    item.onclick=()=>{setOpen(false);toggle.focus();};
    links.append(item);
  }
  menu.onkeydown=event=>{
    if(event.key==='Escape' && !links.hidden){setOpen(false);toggle.focus();}
  };
  menu.onfocusout=event=>{if(!menu.contains(event.relatedTarget))setOpen(false);};
  document.addEventListener('pointerdown',event=>{if(!menu.contains(event.target))setOpen(false);});
  window.addEventListener('hashchange',()=>setOpen(false));
  menu.append(toggle,links);
  return menu;
}

function membershipAge(timestamp,today=new Date()){
  const joined=new Date(timestamp);
  const day=date=>Date.UTC(date.getFullYear(),date.getMonth(),date.getDate());
  const days=Math.max(0,(day(today)-day(joined))/86400000);
  if(!days)return 'Today';
  let months=(today.getFullYear()-joined.getFullYear())*12+today.getMonth()-joined.getMonth();
  const endOfMonth=new Date(today.getFullYear(),today.getMonth()+1,0).getDate();
  if(today.getDate()<Math.min(joined.getDate(),endOfMonth))months--;
  const [count,unit]=months>=12?[Math.floor(months/12),'year']:months>=1?[months,'month']:
    days>=7?[Math.floor(days/7),'week']:[days,'day'];
  return count+' '+unit+(count===1?'':'s')+' ago';
}

export async function profilePage({root,signal},username){
  const profile=await api('/api/profile',undefined,signal);
  if(signal.aborted)return;
  const names=Object.fromEntries(profile.unlocked.map(a=>[a.id,a.name]));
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
  const stats=el('dl',null,'profile-totals');
  const {level,strongEntries,storiesFinished,joinedAt}=profile.stats;
  for(const [label,value] of [['HSK level',level.toFixed(1)],['Strong characters',strongEntries.toLocaleString()],
    ['Stories finished',storiesFinished.toLocaleString()],['Joined',membershipAge(joinedAt)]]){
    const card=el('div');
    card.append(el('dt',label),el('dd',value));
    stats.append(card);
  }
  hero.append(stats);
  const collection=el('section',null,'profile-collection');
  const badges=el('details');
  const label=el('summary','Badges');
  badges.open=true;
  badges.append(label);
  const items=el('div');
  showBadgeCollection(items,profile.badges);
  badges.append(items);
  if(window.matchMedia('(max-width:640px)').matches)collection.append(badges);
  else collection.append(el('h2','Badges'),...items.childNodes);
  root.append(hero,collection);
}

export function accountSettings(account,onSaved){
  const section=el('section',null,'settings-group account-settings');
  const heading=el('h2','Account');
  const form=el('form',null,'settings-card account-form');
  const save=el('button','Save','button');
  save.type='submit';
  const fields=el('div',null,'account-fields');
  function field(label,name,type,autocomplete,value=''){
    const wrapper=el('label',label);
    const input=el('input');
    Object.assign(input,{name,type,autocomplete,value});
    wrapper.append(input);
    fields.append(wrapper);
    return input;
  }
  const username=field('Username','username','text','username',account.username);
  username.required=true;
  const email=field('Email','email','email','email',account.email??'');
  email.maxLength=254;
  const password=field('New password','password','password','new-password');
  password.minLength=8;
  password.maxLength=256;
  const confirm=field('Confirm new password','confirmPassword','password','new-password');
  const current=field('Current password','currentPassword','password','current-password');
  const status=el('p');
  status.setAttribute('role','status');
  function refresh(){
    const dirty=username.value.trim()!==account.username || email.value.trim()!==(account.email??'') || !!(password.value || confirm.value);
    save.disabled=!dirty;
    current.parentElement.hidden=!dirty;
    current.required=dirty;
    email.required=!!account.email;
    confirm.required=!!password.value;
    confirm.setCustomValidity(password.value===confirm.value?'':'The new passwords must match.');
  }
  form.oninput=()=>{status.textContent='';refresh();};
  form.onsubmit=async event=>{
    event.preventDefault();
    refresh();
    if(fields.inert || save.disabled || !form.reportValidity())return;
    const changes={currentPassword:current.value};
    if(username.value.trim()!==account.username)changes.username=username.value.trim();
    if(email.value.trim()!==(account.email??''))changes.email=email.value.trim();
    if(password.value)Object.assign(changes,{password:password.value,confirmPassword:confirm.value});
    fields.inert=true;
    save.disabled=true;
    save.textContent='Saving…';
    try{
      account=await api('/api/account',changes);
      onSaved(account);
      username.value=account.username;
      email.value=account.email??'';
      password.value=confirm.value=current.value='';
      status.textContent='Account changes saved.';
    }catch(error){status.textContent=error.message;}
    finally{fields.inert=false;save.textContent='Save';refresh();}
  };
  form.append(fields,status);
  const actions=el('div',null,'account-actions');
  actions.append(save,logoutButton());
  form.append(actions);
  section.append(heading,form);
  refresh();
  return section;
}

function logoutButton(){
  const logout=el('button','Log out');
  logout.type='button';
  logout.prepend(icon('logout'));
  logout.onclick=async()=>{
    logout.disabled=true;
    if(pendingCount()){
      await Promise.race([settled(),new Promise(resolve=>setTimeout(resolve,2000))]);
      if(pendingCount()&&!confirm("Some progress hasn't been saved yet. Log out anyway and resume saving when you sign back in on this device?")){
        logout.disabled=false;return;
      }
    }
    try{await api('/api/logout',{});sessionStorage.removeItem('dudian.reader');localStorage.removeItem('dudian.exploring');location.replace('/login');}
    catch(error){logout.disabled=false;ui.notice(error.message);}
  };
  return logout;
}
