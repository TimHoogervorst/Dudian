import {el,link} from './ui.js';
import {icon} from './icons.js';

export function reviewHref(id,chapter,round){
  return '#/read/'+encodeURIComponent(id)+'/'+chapter+'/review/'+round;
}

export function storyStops(story){
  const id=encodeURIComponent(story.id);
  const stops=[];
  if(story.cover)stops.push({label:'Introduction',icon:'book',href:'#/introduction/'+id});
  story.chapters.forEach((chapter,index)=>{
    const format=story.format?.type;
    const symbol=format==='dialogue'||chapter.speakers?'conversation':format==='scenario'?'newspaper':'closedBook';
    stops.push({label:chapter.title,chapter:index,icon:symbol,href:'#/read/'+id+'/'+index,done:chapter.readingDone});
    for(const review of chapter.reviews??[]){
      stops.push({label:'Word review '+review.round,chapter:index,round:review.round,icon:'books',
        href:reviewHref(story.id,index,review.round),done:review.done});
    }
  });
  stops.push({label:'Summary',icon:'flag',href:'#/summary/'+id});
  return stops;
}

function symbolLink(label,symbol,href){
  const control=href?link('',href):el('span');
  control.setAttribute('aria-label',label);
  control.title=label;
  if(!href)control.setAttribute('aria-hidden','true');
  control.append(icon(symbol));
  return control;
}

export function phoneNavigation(root,stops,current){
  const strip=el('nav',null,'story-symbols');
  strip.setAttribute('aria-label','Story sections');
  for(const stop of stops){
    const label=stop.chapter!==undefined&&!stop.round?'Chapter '+(stop.chapter+1)+'. '+stop.label:stop.label;
    const entry=symbolLink(label,stop.icon,stop.href);
    if(stop===current)entry.setAttribute('aria-current','page');
    strip.append(entry);
  }
  const dock=el('nav',null,'story-dock');
  dock.setAttribute('aria-label','Reading controls');
  const index=stops.indexOf(current);
  const previous=stops[index-1],next=stops[index+1];
  dock.append(symbolLink(previous?'Previous: '+previous.label:'Start of story','chevronLeft',previous?.href),
    symbolLink('Reading desk','circle','#/home'),
    symbolLink(next?'Next: '+next.label:'End of story','chevronRight',next?.href));
  root.prepend(strip);
  root.append(dock);
  requestAnimationFrame(()=>{
    const selected=strip.querySelector('[aria-current]');
    if(selected && strip.scrollWidth>strip.clientWidth)
      strip.scrollLeft=selected.offsetLeft-(strip.clientWidth-selected.offsetWidth)/2;
  });
}
