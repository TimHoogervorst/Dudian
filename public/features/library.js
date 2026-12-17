import {cached} from '../visit-cache.js';
import {api,el,link,ui} from '../ui.js';
import {browseToolbar} from '../story-search.js';
import {setupGuide,dictionaryPages} from '../library-guide.js';
import {growthIcon,stages} from '../growth.js';

const labels=Object.fromEntries(Object.entries(stages).map(([key,[label]])=>[key,label]));
const labelFor = kind => kind === 'word' ? 'Words' : 'Characters';
const sizes = [20,50,100,200];
const categories={
  level:['HSK level',Object.fromEntries(Array.from({length:6},(_,i)=>[i+1,String(i+1)]))],
  kind:['Entry type',{character:'字 Characters',word:'词 Words'}]
};

function savedFilters(parts){
  if(parts[0]==='browse')return new URLSearchParams(parts[1]);
  // Older bookmarks store one collection and level in the path.
  const [kind,level,page,pageSize]=parts;
  const saved=new URLSearchParams();
  for(const [key,value] of Object.entries({kind,level,page,pageSize}))if(value)saved.set(key,value);
  const hasStatus=parts.length>=6&&parts.at(-2)==='status';
  if(hasStatus)saved.set('status',parts.at(-1));
  if(parts[4]&&(!hasStatus||parts.length>6))saved.set('q',parts[4]);
  return saved;
}
const detail = (kind,text,sense) => '#/library/' + kind + '/entry/' + encodeURIComponent(text) + (sense ? '/' + encodeURIComponent(sense) : '');

async function renderList(context){
  const {root,parts,signal}=context;
  const saved=savedFilters(parts);
  const requestedSize=Number(saved.get('pageSize')??localStorage.getItem('libraryPageSize')??50);
  let size=sizes.includes(requestedSize)?requestedSize:50;
  const filters={
    kind:['character','word'].filter(k=>saved.getAll('kind').includes(k)),
    level:Object.keys(categories.level[1]).filter(n=>saved.getAll('level').includes(n)),
    q:saved.get('q')??'',due:!ui.guest&&saved.get('due')==='true',
    status:!ui.guest&&Object.hasOwn(labels,saved.get('status'))?saved.get('status'):''
  };
  const kind=()=>filters.kind.length===1?filters.kind[0]:'mixed';
  const selection=()=>({kind:kind(),levels:filters.level.map(Number),status:filters.status,q:filters.q.trim(),due:filters.due});
  function params(page){
    const p=new URLSearchParams({page,pageSize:size});
    for(const key of ['level','kind'])for(const value of filters[key])p.append(key,value);
    for(const key of ['q','status','due'])if(filters[key])p.set(key,filters[key]);
    return p;
  }
  const browse=page=>'#/library/browse/'+encodeURIComponent(params(page).toString()).replaceAll('*','%2A');
  const toolbar=browseToolbar(root,signal,updateFilters,{
    filters,categories,switchKey:'status',switchLabel:'Reading strength',symbols:ui.guest?{}:stages,mark:growthIcon,
    toggle:ui.guest?null:['due','Due for review'],guide:'Dictionary',className:'dictionary-controls',
    placeholder:ui.guest?'Search dictionary':'Search Chinese, pinyin, or English',searchLabel:'Search by Chinese, pinyin or English meaning',
    noun:n=>kind()==='mixed'?(n===1?'entry':'entries'):n===1?kind():labelFor(kind()).toLowerCase()
  });
  const practice={selection};
  context.practice=practice;
  const grid = el('div',null,'lib-grid');
  function tileFor(item) {
    const tile = link('',detail(item.kind,item.text,item.sense),item.color?'lib-tile lib-'+item.color:'lib-tile');
    const status=labels[item.color];
    const gloss=item.meaning?.split(';')[0].trim() || item.meaning;
    tile.setAttribute('aria-label',[item.text,item.pinyin,status,gloss].filter(Boolean).join(' · '));
    const badge=el('span',null,'tile-badge');
    if(!ui.guest)badge.append(growthIcon(item.color),el('span',status,'tile-status-label'));
    const headword=el('strong',item.text);
    headword.lang='zh-Hans';
    const reading=el('div',null,'tile-reading');
    reading.style.setProperty('--word-length',String(Array.from(item.text).length));
    reading.append(headword,el('span',item.pinyin));
    if(!ui.guest)tile.append(badge);
    tile.append(reading);
    if(gloss)tile.append(el('small',gloss,'tile-gloss'));
    return tile;
  }
  const pages = el('nav',null,'lib-pages');
  pages.setAttribute('aria-label','Dictionary pages');
  const sizeLabel=el('label','Per page ');
  const sizeSelect=el('select');
  for (const n of sizes) sizeSelect.append(new Option(String(n),String(n),false,n===size));
  sizeSelect.onchange=()=>{
    localStorage.setItem('libraryPageSize',sizeSelect.value);
    size=Number(sizeSelect.value);
    updateFilters();
  };
  sizeLabel.append(sizeSelect);
  let version=0,timer;
  async function refresh(pageNumber){
    const request=++version;
    const query=params(pageNumber);
    query.set('kind',kind());
    query.set('zone',Intl.DateTimeFormat().resolvedOptions().timeZone);
    const path=(ui.guest?'/api/guest/dictionary?':'/api/library?')+query;
    context.cacheHit=cached(path);
    const result=await context.load(path);
    if(signal.aborted||request!==version)return;
    context.replaceHash(browse(result.page));
    toolbar.updateCount(result.total);
    practice.dueCount=result.dueCount;
    const due=toolbar.controls.querySelector('.story-filters > button[aria-pressed]');
    if(due && result.dueCount!=null){
      const count=el('span',' ('+result.dueCount+')','due-count');
      due.replaceChildren('Due for review',count);
    }
    practice.update?.();
    grid.replaceChildren(...result.items.map(tileFor));
    if(!result.total){
      const empty=el('div',null,'dictionary-empty');
      const clear=el('button','Clear all filters');
      clear.onclick=toolbar.clear;
      empty.append(el('p','No entries match these filters.'),clear);
      grid.append(empty);
    }
    pages.replaceChildren();
    if(result.page>1)pages.append(link('← Previous',browse(result.page-1)));
    if(result.total)pages.append(el('span','Page '+result.page+' of '+result.pages));
    if(result.page<result.pages)pages.append(link('Next →',browse(result.page+1)));
    pages.append(sizeLabel);
  }
  function updateFilters(typing=false){
    clearTimeout(timer);
    version++;
    practice.dueCount=undefined;
    practice.update?.();
    context.replaceHash(browse(1));
    timer=setTimeout(()=>refresh(1).catch(error=>{
      if(!signal.aborted)ui.notice(error.message);
    }),typing?150:0);
  }
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  const sources = el('footer',null,'lib-sources');
  sources.append('Dictionary by ',link('CC-CEDICT contributors','https://cc-cedict.org/wiki/'), ' · ',
    link('CC BY-SA 4.0','https://creativecommons.org/licenses/by-sa/4.0/'),' · ',
    link('HSK vocabulary','https://github.com/drkameleon/complete-hsk-vocabulary/tree/7ac65bf1a6387d35f1ade478906172a19311c7f9'));
  toolbar.controls.append(toolbar.summary);
  root.append(grid,pages,sources);
  const page=Number(saved.get('page'));
  await refresh(Number.isSafeInteger(page)&&page>0?page:1);
}

function strengthMeter(text){
  const meter=el('div',null,'lib-strength-meter');
  meter.setAttribute('role','meter');
  meter.setAttribute('aria-label','Reading strength for '+text);
  meter.setAttribute('aria-valuemin','-7');
  meter.setAttribute('aria-valuemax','20');
  meter.setAttribute('aria-description','Perfect at 20 points.');
  const marker=el('span',null,'lib-strength-marker');
  const bands={};
  for(const color of ['gray','red','yellow','green','gold']){
    const band=el('span',null,'lib-strength-band lib-'+color);
    band.title=color==='gold'?'Perfect at 20 points':labels[color];
    const symbol=el('span',null,'strength-symbol');
    symbol.append(growthIcon(color));
    band.append(symbol);
    bands[color]=band;
    meter.append(band);
  }
  function update({score,color}){
    // Each band's endpoints keep the marker visibly inside its status color.
    const ranges={red:[-6,0],yellow:[0,6],green:[6,20]};
    const range=ranges[color];
    const fraction=range?(score-range[0])/(range[1]-range[0]):0;
    marker.style.left=(color==='gold'?100:color==='gray'?0:10+(color==='green'?90:80)*fraction)+'%';
    marker.className='lib-strength-marker lib-'+color;
    for(const [key,band] of Object.entries(bands))band.classList.toggle('current',key===color);
    bands[color].append(marker);
    meter.setAttribute('aria-valuenow',String(score??-7));
    meter.setAttribute('aria-valuetext',labels[color]);
  }
  return {meter,update};
}

async function renderDetail(root,kind,text,sense,signal) {
  const query = new URLSearchParams({kind,text});
  if (sense) query.set('sense',sense);
  const item = await api((ui.guest?'/api/guest/dictionary?':'/api/library?')+query,undefined,signal);
  if(signal.aborted)return;
  const primary = item.mainReading ?? item.senses.find(s=>s.id===item.primarySense) ?? item.senses[0];
  const current = item.senses.find(s=>s.id===sense) ?? primary;
  const entry = el('article',null,'lib-entry');
  const header = el('header');
  const headword = el('h1',text);
  headword.lang='zh-Hans';
  const badge=el('span',labels[item.color],'lib-status lib-'+item.color);
  const strength=strengthMeter(text);
  const time=el('time');
  function updateSeen(timestamp){
    time.hidden=timestamp==null;
    if(timestamp==null)return;
    const seen=new Date(timestamp);
    time.textContent='Last seen '+seen.toLocaleDateString(undefined,{dateStyle:'medium'});
    time.dateTime=seen.toISOString();
  }
  if(!ui.guest)strength.update(item);
  updateSeen(item.lastSeen);
  header.append(el('p',labelFor(kind)+(item.level ? ' · HSK '+item.level : ''),'overline'));
  if(!ui.guest)header.append(badge);
  header.append(headword);
  const mainReading=el('div',null,'lib-primary-reading');
  mainReading.append(el('strong',primary.pinyin),el('p',primary.meaning));
  header.append(mainReading);
  entry.append(header);
  if(!ui.guest)entry.append(strength.meter,time);

  const readings = new Map();
  for (const s of item.senses) {
    if(s.id===primary.id&&s.meaning===primary.meaning&&s.pinyin===primary.pinyin)continue;
    if (!readings.has(s.pinyin)) readings.set(s.pinyin,[]);
    readings.get(s.pinyin).push(s);
  }
  const others=el('details',null,'lib-other-readings');
  others.open=current.id!==primary.id;
  others.append(el('summary','Other readings and meanings'));
  for (const [pinyin, senses] of readings) {
    const section = el('section',null,'lib-reading');
    const h = el('h2');
    const pronunciation = link(pinyin,detail(kind,text,senses[0].id));
    if (current.pinyin===pinyin) pronunciation.setAttribute('aria-current','true');
    h.append(pronunciation);
    const meanings = el('ul');
    for (const s of senses) {
      const meaning=el('li');
      if(s.id===current.id)meaning.append(el('strong',s.meaning));
      else meaning.textContent=s.meaning;
      meanings.append(meaning);
    }
    section.append(h,meanings);
    others.append(section);
  }
  if(readings.size)entry.append(others);
  if (item.components.length) {
    entry.append(el('h2','Characters in '+text));
    const pieces = el('div',null,'lib-pieces');
    for (const piece of item.components) {
      const a = link('',detail('character',piece.text));
      a.append(el('strong',piece.text),el('span',piece.pinyin));
      pieces.append(a);
    }
    entry.append(pieces);
  }
  if (item.examples.length) {
    entry.append(el('h2','Words using '+text));
    const list = el('ul',null,'lib-examples');
    for (const word of item.examples) {
      const row = el('li');
      const target = link('',detail('word',word.text,word.sense));
      const form = el('strong',word.text);
      form.lang='zh-Hans';
      const words = el('span',null,'example-copy');
      words.append(form,el('span',word.meaning,'example-meaning'));
      const arrow = el('span','→');
      arrow.setAttribute('aria-hidden','true');
      target.append(words,el('small','HSK '+word.level),arrow);
      row.append(target);
      list.append(row);
    }
    entry.append(list);
  }
  const detailView = el('div',null,'lib-detail');
  detailView.append(link('← Dictionary',history.state?.dictionaryReturn??'#/library','button'),entry);
  root.append(detailView);
}

export function setup(ui) {
  setupGuide(ui,'library','Dictionary',dictionaryPages);
  ui.route('library', async context=>{
    const {root,parts}=context;
    const kind=parts[0]==='word'?'word':'character';
    if (parts[1]==='entry'){
      if(kind==='word' && Array.from(parts[2]??'').length===1){
        location.replace(detail('character',parts[2],parts[3]));
        return;
      }
      return renderDetail(root,kind,parts[2],parts[3],context.signal);
    }
    await renderList(context);
  });
}
