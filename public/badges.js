import {el} from './ui.js';

const details={
  book:['Bookworm','books','Each different book you finish counts once.'],
  dialogue:['Conversation Partner','dialogues','Finish a dialogue to add it to your count. Each different dialogue counts once.'],
  scenario:['Page Explorer','scenarios','Each different scenario you finish counts once.'],
  morning:['Early Bird','mornings','Finish a reading between 5 a.m. and 10 a.m. local time. Each morning counts once.'],
  weekday:['Little Lantern','days of the week','Finish a reading on different days of the week. You can collect all seven across multiple weeks.'],
  practice:['Practice Makes Progress','sessions','Each Library practice session you finish counts, whatever your score.']
};
const tiers=['Unearned','Bronze','Silver','Gold'];

function patch(badge,placeholder=false){
  const frame=el('span',null,'achievement-patch');
  frame.setAttribute('aria-hidden','true');
  if(placeholder){
    frame.append(el('span',null,'pin-slot'));
  }else{
    const art=el('img');
    art.alt='';
    art.src='/badge-'+badge.id+'.webp';
    frame.append(art);
    if(badge.tier)frame.append(el('span',null,'tier-gem'));
  }
  return frame;
}
function progress(badge){
  const bar=el('progress');
  bar.max=badge.next??1;
  bar.value=badge.next?badge.count:bar.max;
  bar.setAttribute('aria-label',details[badge.id][0]+(badge.next?' progress toward '+tiers[badge.tier+1]:' — highest tier earned'));
  return bar;
}
function week(badge){
  const row=el('div',null,'badge-week');
  for(const [index,day] of ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].entries()){
    const earned=badge.weekdays.includes(index+1);
    const lantern=el('span',day[0],earned?'lit':'');
    lantern.title=day+(earned?' collected':' remaining');
    lantern.setAttribute('aria-label',lantern.title);
    row.append(lantern);
  }
  return row;
}

function openDetails(root,badge){
  const [title,unit,description]=details[badge.id];
  const dialog=el('dialog',null,'badge-detail metal-'+badge.tier);
  dialog.setAttribute('aria-labelledby','badge-detail-title');
  const close=el('button','×','badge-close');
  close.setAttribute('aria-label','Close badge details');
  close.onclick=()=>dialog.close();
  const copy=el('div',null,'badge-detail-copy');
  const heading=el('h2',title);
  heading.id='badge-detail-title';
  const count=badge.next?badge.count+' / '+badge.next:badge.count;
  copy.append(el('p',tiers[badge.tier],'overline'),heading,progress(badge),
    el('p',count+' '+unit+(badge.next?' toward '+tiers[badge.tier+1]: ' · Highest tier earned'),'badge-count'),
    el('p',description));
  if(badge.weekdays?.length)copy.append(week(badge));
  dialog.append(close,patch(badge),copy);
  root.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();
}

export function showBadgeCollection(root,badges){
  const grid=el('div',null,'badge-grid');
  for(const badge of badges){
    const title=details[badge.id][0];
    const button=el('button',null,'achievement-card badge-pin metal-'+badge.tier);
    button.setAttribute('aria-label',title+' · '+tiers[badge.tier]+'. View details');
    button.setAttribute('aria-haspopup','dialog');
    button.append(patch(badge,!badge.tier),progress(badge));
    if(badge.tier)button.append(el('span',title,'pin-title'));
    button.onclick=()=>openDetails(root,badge);
    grid.append(button);
  }
  root.append(grid);
}

export function showBadges(root,badges){
  if(!badges?.length)return;
  const grid=el('div',null,'badge-grid');
  for(const badge of badges){
    const card=el('scenario',null,'achievement-card metal-'+badge.tier+(badge.upgraded?' badge-upgrade':''));
    const info=el('div');
    info.append(el('small',tiers[badge.tier]+(badge.upgraded?' unlocked':'')),el('h3',details[badge.id][0]));
    const target=badge.next?badge.count+' / '+badge.next+' toward '+tiers[badge.tier+1]:'Highest tier earned';
    info.append(el('p',(badge.gain?'+'+badge.gain+' · ':'')+target));
    if(badge.weekdays?.length)info.append(week(badge));
    if(badge.next)info.append(progress(badge));
    card.append(patch(badge),info);
    grid.append(card);
  }
  root.append(grid);
}
