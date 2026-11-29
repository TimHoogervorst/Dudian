import {el} from './ui.js';

const titles={book:'Bookworm',dialogue:'Conversation Partner',article:'Page Explorer',morning:'Early Bird',weekday:'Little Lantern',practice:'Practice Makes Progress'};
const tiers=['','Bronze','Silver','Gold'];

export function showBadges(root,badges,{compact=false}={}){
  if(!badges?.length)return;
  const grid=el('div',null,'badge-grid');
  for(const badge of badges){
    const card=el('article',null,'achievement-card metal-'+badge.tier+(badge.upgraded?' badge-upgrade':''));
    const patch=el('div',null,'achievement-patch');
    const art=el('img');
    art.alt=compact?tiers[badge.tier]+' tier':'';
    art.src='/badge-'+badge.id+'.webp';
    const gem=el('span',null,'tier-gem');
    gem.title=tiers[badge.tier];
    gem.setAttribute('aria-hidden','true');
    patch.append(art,gem);
    const info=el('div');
    if(!compact)info.append(el('small',tiers[badge.tier]+(badge.upgraded?' unlocked':'')));
    info.append(el('h3',titles[badge.id]));
    if(!compact){
      const progress=badge.next?badge.count+' / '+badge.next+' toward '+tiers[badge.tier+1]:'Highest tier earned';
      info.append(el('p',(badge.gain?'+'+badge.gain+' · ':'')+progress));
    }
    if(badge.weekdays?.length){
      const week=el('div',null,'badge-week');
      for(const [index,day] of ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'].entries()){
        const earned=badge.weekdays.includes(index+1);
        const lantern=el('span',day[0],earned?'lit':'');
        lantern.title=day+(earned?' collected':' remaining');
        lantern.setAttribute('aria-label',lantern.title);
        week.append(lantern);
      }
      info.append(week);
    }
    card.append(patch);
    if(badge.next||compact){
      const bar=el('progress');
      bar.max=badge.next??1;
      bar.value=badge.next?badge.count:bar.max;
      bar.setAttribute('aria-label',titles[badge.id]+(badge.next?' progress toward '+tiers[badge.tier+1]:' — highest tier earned'));
      (compact?card:info).append(bar);
    }
    card.append(info);
    grid.append(card);
  }
  root.append(grid);
}
