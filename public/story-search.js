import {icon} from './icons.js';
import {el,phoneLayout} from './ui.js';
import {readingIcon,readingTypes,swipe} from './library-guide.js';

export const storyStatuses={new:'Not started',reading:'In progress',finished:'Finished'};
export const storyStatus=story=>story.finished?'finished':story.started?'reading':'new';
export const storyPageSizes=[10,20,50];

export function storyPage(stories,filters,requestedPage,size){
  const matches=stories.filter(story=>matchesStory(story,filters));
  const pages=Math.max(1,Math.ceil(matches.length/size));
  const page=Number.isSafeInteger(requestedPage)?Math.max(1,Math.min(requestedPage,pages)):1;
  return {page,pages,total:matches.length,items:matches.slice((page-1)*size,page*size)};
}

export function storiesUrl(filters,page,size){
  const params=new URLSearchParams();
  for(const [key,values] of Object.entries(filters)){
    for(const value of [values].flat())if(value)params.append(key,value);
  }
  if(page>1)params.set('page',String(page));
  params.set('size',String(size));
  return '#/stories/'+encodeURIComponent(params.toString()).replaceAll('*','%2A');
}

function plainPinyin(text){
  return text.toLowerCase().replace(/u:|v/g,'ü').normalize('NFD')
    .replace(/[\u0300\u0301\u0304\u030c]/g,'').replace(/[1-5\s'’\-]/g,'').normalize('NFC');
}

function matchesSelection(selection,value){
  return !selection?.length || (Array.isArray(selection)?selection.includes(value):selection===value);
}

export function matchesStory(story,{q='',status,level,difficulty,type,recommended}){
  if(type && (story.readingType??'book')!==type)return false;
  if(recommended && story.fit!=='Recommended')return false;
  if(!matchesSelection(status,storyStatus(story)) || !matchesSelection(level,String(story.hskLevel))
    || !matchesSelection(difficulty,story.difficulty))return false;
  const term=q.trim().toLowerCase();
  if(!term || story.title.toLowerCase().includes(term))return true;
  const sound=plainPinyin(term);
  return story.focus?.some(({text,meaning,pinyin})=>text.includes(term)
    || meaning?.toLowerCase().includes(term) || Boolean(sound && pinyin && plainPinyin(pinyin).includes(sound)));
}

const categories={
  level:['HSK level',Object.fromEntries(Array.from({length:6},(_,i)=>[i+1,String(i+1)]))],
  difficulty:['Difficulty',{easy:'Easy',medium:'Medium',hard:'Hard'}],
  status:['Reading status',storyStatuses]
};

export function storyFilters(saved,signedIn){
  const type=saved.get('type');
  const filters={q:saved.get('q')??'',type:Object.hasOwn(readingTypes,type)?type:''};
  for(const [key,[,choices]] of Object.entries(categories)){
    if(key!=='status'||signedIn)filters[key]=Object.keys(choices).filter(value=>saved.getAll(key).includes(value));
  }
  if(signedIn)filters.recommended=saved.get('recommended')==='true';
  return filters;
}

function filterPanel(trigger,panel,signal,mobile){
  const close=()=>panel.close();
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-expanded','false');
  trigger.onclick=()=>{
    if(panel.open)return close();
    if(mobile.matches)panel.showModal();
    else panel.show();
    trigger.setAttribute('aria-expanded','true');
  };
  panel.onclose=()=>trigger.setAttribute('aria-expanded','false');
  mobile.addEventListener('change',close,{signal});
  document.addEventListener('keydown',event=>{
    if(panel.open && event.key==='Escape'){
      close();
      trigger.focus();
    }
  },{signal});
  function outside(event){
    if(panel.open && !mobile.matches && !panel.parentElement.contains(event.target))close();
  }
  document.addEventListener('pointerdown',outside,{signal});
  document.addEventListener('focusin',outside,{signal});
  panel.onclick=event=>{
    if(event.target===panel && event.clientY<panel.getBoundingClientRect().top)close();
  };
  swipe(panel,'y',direction=>{if(mobile.matches && direction>0)close();});
}

export function storySearch(root,saved,onChange,signedIn,signal){
  const filters=storyFilters(saved,signedIn);
  return browseToolbar(root,signal,onChange,{
    filters,categories,switchKey:'type',switchLabel:'Reading type',symbols:readingTypes,mark:readingIcon,
    toggle:signedIn?['recommended','Recommended only']:null,
    guide:'Library',placeholder:'Search titles, Chinese, pinyin, or English',
    searchLabel:'Search stories by title or focus vocabulary',noun:n=>n===1?'story':'stories'
  });
}

export function browseToolbar(root,signal,onChange,config){
  const {filters,categories,switchKey,switchLabel,symbols,mark,toggle,guide}=config;
  const summary=el('div',null,'library-summary');
  const help=el('button',null,'library-quiet library-help');
  help.setAttribute('aria-label','Open '+guide+' guide');
  help.title=guide+' guide';
  help.append(icon('help'));
  const count=el('span');
  count.setAttribute('role','status');
  summary.append(count,help);

  const controls=el('div',null,'lib-controls '+(config.className??'story-controls'));
  const search=el('input',null,'lib-search');
  search.type='search';
  search.placeholder=config.placeholder;
  search.setAttribute('aria-label',config.searchLabel);
  search.value=filters.q;
  search.oninput=()=>{filters.q=search.value;onChange(true);};
  const box=el('label',null,'lib-search-box');
  box.append(icon('search'),search);
  const types=el('div',null,'reading-switch');
  types.setAttribute('role','group');
  types.setAttribute('aria-label',switchLabel);
  const keys=['',...Object.keys(symbols)];
  types.style.setProperty('--segments',keys.length);
  for(const type of keys){
    const button=el('button',type?null:'All');
    if(type){
      button.append(mark(type));
      button.title=symbols[type][0];
      button.setAttribute('aria-label',button.title);
    }
    button.onclick=()=>{filters[switchKey]=type;change();};
    types.append(button);
  }

  const anchor=el('div',null,'filter-anchor');
  const trigger=el('button',null,'filter-trigger');
  const badge=el('span');
  trigger.append(icon('filters'),el('b','Filters','filter-label'),badge);
  const panel=el('dialog',null,'story-filters');
  panel.setAttribute('aria-label','Filters');
  const header=el('header'),reset=el('button','Reset','library-quiet');
  header.append(el('h2','Filters'),reset);
  panel.append(header);
  const pills=[];
  function pill(group,label,active,toggle){
    const button=el('button',label);
    button.onclick=()=>{toggle();change();};
    pills.push({button,active});
    group.append(button);
  }
  for(const [key,[title,choices]] of Object.entries(categories)){
    const selected=filters[key];
    if(!selected)continue;
    const group=el('fieldset',null,'filter-'+key);
    group.append(el('legend',title));
    for(const [value,label] of Object.entries(choices)){
      const active=()=>selected.includes(value);
      pill(group,label,active,()=>active()?selected.splice(selected.indexOf(value),1):selected.push(value));
    }
    panel.append(group);
  }
  if(toggle){
    const [key,label]=toggle;
    pill(panel,label,()=>filters[key],()=>filters[key]=!filters[key]);
  }
  const show=el('button',null,'button filter-show');
  show.onclick=()=>panel.close();
  panel.append(show);
  anchor.append(trigger,panel);
  controls.append(box);
  if(keys.length>1)controls.append(types);
  controls.append(anchor);
  root.append(controls,summary);
  const mobile=matchMedia(phoneLayout);
  filterPanel(trigger,panel,signal,mobile);
  const group=el('fieldset',null,'filter-switch');
  group.append(el('legend',switchLabel));
  help.addEventListener('click',()=>{if(panel.open)panel.close();});
  function layout(){
    search.placeholder=mobile.matches?'Search':config.placeholder;
    if(mobile.matches){
      header.querySelector('h2').after(help);
      if(keys.length>1){
        group.append(types);
        header.after(group);
      }
    }else{
      summary.append(help);
      if(keys.length>1)anchor.before(types);
      group.remove();
    }
    sync();
  }
  mobile.addEventListener('change',layout,{signal});

  function sync(){
    types.style.setProperty('--position',keys.indexOf(filters[switchKey]));
    keys.forEach((type,i)=>types.children[i].setAttribute('aria-pressed',String(type===filters[switchKey])));
    let total=mobile.matches && filters[switchKey]?1:0;
    for(const {button,active} of pills){
      const pressed=active();
      button.setAttribute('aria-pressed',String(pressed));
      if(pressed)total++;
    }
    badge.textContent=total?String(total):'';
    trigger.setAttribute('aria-label',total?'Filters, '+total+' active':'Filters');
  }
  function change(){sync();onChange();}
  reset.onclick=()=>{
    for(const key of Object.keys(categories))if(filters[key])filters[key].length=0;
    if(toggle)filters[toggle[0]]=false;
    if(mobile.matches)filters[switchKey]='';
    change();
  };
  layout();
  return {filters,controls,summary,updateCount(total){
    count.textContent=total.toLocaleString('en')+' '+config.noun(total);
    show.textContent='Show '+count.textContent;
  },clear(){
    search.value=filters.q=filters[switchKey]='';
    reset.onclick();
    search.focus();
  }};
}
