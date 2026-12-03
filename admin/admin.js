import {focusDeck} from './focus-deck.js';
import {icon} from '/icons.js';
const main=document.querySelector('main'), nav=document.querySelector('nav'), logout=document.querySelector('#logout'), notice=document.querySelector('#notice');
const tokenKey='dudian.admin.token';
const pages=['Overview','Users','Characters','Generate','Stories','Settings'];
let data,revision=0,timer,cohort='active';
function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function button(text,action,cls){
  const b=el('button',text,cls);b.type='button';
  b.onclick=()=>Promise.resolve().then(action).catch(report);return b;
}
function report(e){notice.textContent=e.message;}
function field(name,control){const label=el('label',name);label.append(control);return label;}
function select(values,chosen){
  const input=el('select');
  for(const [v,label] of values){const o=el('option',label);o.value=v;input.append(o);}
  if(chosen!==undefined)input.value=chosen;
  return input;
}
function input(type,value){const n=el('input');n.type=type;n.value=value??'';return n;}
function metric(label,value){const box=el('div',undefined,'metric');box.append(el('small',label),el('strong',value));return box;}
function link(text,hash){const a=el('a',text);a.href='#'+hash;return a;}
async function api(path,payload){
  const token=sessionStorage.getItem(tokenKey);
  const headers=token?{Authorization:'Bearer '+token}:{};
  const upload=payload instanceof Blob;
  if(payload!==undefined&&!upload)headers['Content-Type']='application/json';
  const response=await fetch('/api/'+path,{method:payload===undefined?'GET':'POST',headers,body:upload?payload:JSON.stringify(payload)});
  const result=await response.json();
  if(response.status===401 && token){sessionStorage.removeItem(tokenKey);data=null;render();}
  if(!response.ok)throw Error(result.error||'Request failed.');
  return result;
}
function formAction(form,action){
  form.onsubmit=async event=>{
    event.preventDefault();notice.textContent='';
    const submit=form.querySelector('[type=submit]');submit.disabled=true;
    try{await action();}catch(e){report(e);}finally{submit.disabled=false;}
  };
}
function submit(text){const b=el('button',text,'primary');b.type='submit';return b;}
function backupPanel(initial,version){
  const form=el('form'),times=el('div'),choices=el('div'),summary=el('div'),zone=input('text',initial.zone);
  const zones=el('datalist');zones.id='backup-zones';zone.setAttribute('list',zones.id);zone.required=true;
  for(const name of ['UTC',...(Intl.supportedValuesOf?.('timeZone')??[])]){
    const option=el('option');option.value=name;zones.append(option);
  }
  const keep=input('number',initial.retention),paused=input('checkbox');
  keep.min='1';keep.step='1';keep.required=true;paused.checked=initial.paused;
  function addTime(value){
    const row=el('div',undefined,'controls'),time=input('time',value);
    time.required=true;
    row.append(field('Daily run time',time),button('Remove',()=>row.remove()));times.append(row);
    return time;
  }
  for(const value of initial.times)addTime(value);
  choices.append(times,button('Add time',()=>addTime('').focus()));
  form.append(choices,field('Time zone',zone),zones,field('Backups to keep',keep),
    field('Pause scheduled backups',paused),submit('Save backup settings'));
  const run=button('Back up now',async()=>{
    run.disabled=true;
    try{draw(await api('backups/run',{}));}catch(error){run.disabled=false;throw error;}
  });
  function draw(state){
    const format=value=>new Date(value).toLocaleString(undefined,{timeZone:state.zone,timeZoneName:'short'});
    const busy=state.online&&(state.running||state.requested);
    const status=!state.configured?'Backup location required. Set BACKUP_DIR before starting Admin.':
      !state.online?'Backup worker offline.':busy?(state.running?'Backup in progress.':'Backup queued.'):
      !state.writable?'Backup destination unavailable.':state.paused?'Schedule paused.':'Schedule active.';
    summary.replaceChildren(el('p',status),el('p','Last successful backup: '+(state.succeeded?format(state.succeeded):'None yet')));
    if(state.failed)summary.append(el('p','Latest failure: '+format(state.failed)+'. '+state.error));
    if(state.configured&&!state.paused&&state.next_at)summary.append(el('p','Next scheduled backup: '+format(state.next_at)));
    run.disabled=!state.configured||!state.online||!state.writable||busy;
  }
  draw(initial);
  main.append(el('h2','Backups'),summary,run,form);
  formAction(form,async()=>{
    const values=Array.from(times.querySelectorAll('input'),control=>control.value);
    draw(await api('backups',{times:values,zone:zone.value.trim(),retention:keep.valueAsNumber,paused:paused.checked}));
    notice.textContent='Backup settings saved.';
  });
  async function refresh(){
    try{const state=await api('backups');if(version===revision)draw(state);}
    catch(error){if(version===revision)report(error);}
    if(version===revision)timer=setTimeout(refresh,5000);
  }
  timer=setTimeout(refresh,5000);
}
function signIn(){
  main.replaceChildren(el('h1','Admin sign-in'));
  const form=el('form',undefined,'signin'),name=input('text'),password=input('password');
  name.required=password.required=true;name.autocomplete='username';password.autocomplete='current-password';
  form.append(field('Administrator',name),field('Password',password),submit('Sign in'));main.append(form);
  formAction(form,async()=>{
    const {token}=await api('login',{username:name.value,password:password.value});
    sessionStorage.setItem(tokenKey,token);await render();
  });
}
logout.onclick=async()=>{try{await api('logout',{});}finally{sessionStorage.removeItem(tokenKey);data=null;await render();}};
const account=document.querySelector('.account-menu');
account.querySelector('summary').append(icon('person'));
document.querySelector('#settings-link').prepend(icon('settings'));
logout.prepend(icon('logout'));
document.addEventListener('pointerdown',event=>{if(!account.contains(event.target))account.open=false;});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&account.open){account.open=false;account.querySelector('summary').focus();}});
document.querySelector('.skip').onclick=event=>{event.preventDefault();main.focus();};
for(const [page,mark] of [['Overview','flag'],['Users','person'],['Characters','dictionary'],['Generate','pencil'],['Stories','book']]){
  const tab=link(page,page.toLowerCase());tab.prepend(icon(mark));nav.append(tab);
}
function overview(){
  const segment=select([['active','Active in the past 30 days'],['all','All learners']],cohort);
  const panel=el('section');main.append(field('Chart population',segment),panel);
  function draw(){
    cohort=segment.value;const pop=data[cohort],metrics=el('div',undefined,'metrics');
    metrics.append(metric('Registered learners',data.all.count),metric('Active · 30 days',data.active.count),metric('Mean HSK progress',pop.count?pop.progress.toFixed(2):'—'));
    panel.replaceChildren(metrics,el('h2','HSK level distribution'));
    const chart=el('div',undefined,'chart'),max=Math.max(1,...pop.levels);
    pop.levels.forEach((count,i)=>{
      const row=el('div',undefined,'bar'),label=i===6?'Completed HSK 6':'Toward HSK '+(i+1);
      const meter=el('meter');meter.min=0;meter.max=max;meter.value=count;meter.setAttribute('aria-label',label);
      row.append(el('span',label),meter,el('strong',count));chart.append(row);
    });panel.append(chart);
    if(!pop.count)panel.append(el('p','No learners in this population yet.','empty'));
  }
  segment.onchange=draw;draw();
}
function browse(items,make,container,pageSize=48){
  let page=0;
  const results=el('div'),controls=el('div',undefined,'controls');
  function draw(){
    results.replaceChildren(...items.slice(page*pageSize,(page+1)*pageSize).map(make));
    results.className=container.dataset.grid?'grid':'';
    const prev=button('Previous',()=>{page--;draw();}),next=button('Next',()=>{page++;draw();});
    prev.disabled=!page;next.disabled=(page+1)*pageSize>=items.length;
    controls.replaceChildren(el('span',items.length?'Showing '+(page*pageSize+1)+'–'+Math.min((page+1)*pageSize,items.length)+' of '+items.length:'No matches.'));
    if(items.length>pageSize)controls.append(prev,next);
  }
  container.replaceChildren(results,controls);draw();
}
function characters(selected){
  const detail=el('section',undefined,'sheet detail');detail.hidden=true;
  const search=input('search'),band=select([['','All HSK levels'],...levels()]),results=el('div');results.dataset.grid='yes';
  const controls=el('div',undefined,'controls');controls.append(field('Search character, pinyin or meaning',search),field('HSK level',band));
  const sublevel=select([]);
  controls.append(field('Character sublevel',sublevel));
  main.append(detail,controls,results);
  function open(c){
    detail.hidden=false;const list=data.stories.filter(s=>s.focus.includes(c.text));
    detail.replaceChildren(el('span',c.text,'glyph'),el('strong',c.pinyin+' · HSK '+c.level+' · Sublevel '+c.sublevel.toFixed(1)),el('p',c.meaning),
      el('p',c.scored?'Average strength '+c.average.toFixed(2)+' · '+c.scored+' of '+data.all.count+' learners scored':'No recorded scores · '+data.all.count+' registered learners'),
      el('h3','Stories focused on '+c.text));
    if(!list.length)detail.append(el('p','No catalog stories focus on this character.'));
    for(const story of list)detail.append(storyRow(story));
    detail.scrollIntoView({block:'nearest'});
  }
  const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  function draw(){
    const q=normalize(search.value.trim());
    browse(data.characters.filter(c=>(!band.value||c.level===Number(band.value))&&(!sublevel.value||c.sublevel===Number(sublevel.value))&&normalize([c.text,c.pinyin,c.meaning].join(' ')).includes(q)),c=>{
      const tile=button('',()=>open(c),'tile');tile.append(el('strong',c.text),el('small',c.pinyin),el('small',c.stories+' stories'));return tile;
    },results);
  }
  band.onchange=()=>{
    const options=data.storyLevels.filter(s=>!band.value||s.band===Number(band.value)).map(s=>[s.level.toFixed(1),s.level.toFixed(1)]);
    sublevel.replaceChildren(...select([['','All sublevels'],...options]).options);
    draw();
  };
  search.oninput=sublevel.onchange=draw;band.onchange();
  const c=data.characters.find(c=>c.text===selected);if(c)open(c);
}
function upload(label,path){
  const file=input('file');file.accept='image/png,image/jpeg,image/webp';
  file.onchange=async()=>{
    if(!file.files.length)return;
    try{await api(path,file.files[0]);notice.textContent='Image saved.';}catch(e){report(e);}
  };
  return field(label,file);
}
function levels(){return Array.from({length:6},(_,i)=>[String(i+1),'HSK '+(i+1)]);}
function storyRow(s){
  const row=el('div',undefined,'row');row.append(link(s.title,'story/'+encodeURIComponent(s.id)),el('small',(s.band&&s.band<=6?'HSK '+s.band:'Unclassified')+' · '+(s.difficulty??'difficulty unknown')+' · '+(s.focus.join(' ')||'no recorded focus')));return row;
}
function storyChoices(title,name,options,selected){
  const group=el('fieldset'),cards=el('div',undefined,'choice-grid');
  group.append(el('legend',title),cards);
  for(const [value,label,mark] of options){
    const radio=input('radio',value);
    radio.name=name;radio.checked=value===selected;
    const card=el('label',undefined,'choice-card');
    card.append(radio);
    if(mark)card.append(icon(mark));
    card.append(el('span',label),el('span','✓','choice-check'));
    cards.append(card);
  }
  return group;
}
async function storyList(version){
  const rows=await api('stories');if(version!==revision)return;
  const list=el('section',undefined,'story-list');
  main.append(list);
  browse(rows,s=>{
    const id=encodeURIComponent(s.id),path='stories/'+id;
    const row=el('article',undefined,'story-line');
    const thumb=link('','story/'+id);thumb.className='story-thumb';
    thumb.setAttribute('aria-label','Open '+s.title);thumb.append(icon('book'));
    if(s.hasCover){
      fetch('/api/'+path+'/art/image',{headers:{Authorization:'Bearer '+sessionStorage.getItem(tokenKey)}})
        .then(async response=>{
          if(!response.ok)return;
          const blob=await response.blob();if(version!==revision||!thumb.isConnected)return;
          const img=el('img');img.alt='';
          const url=URL.createObjectURL(blob);img.onload=img.onerror=()=>URL.revokeObjectURL(url);
          img.src=url;thumb.replaceChildren(img);
        }).catch(()=>{ /* Keep the book icon when artwork is unavailable. */ });
    }
    const details=el('div',undefined,'story-meta');
    const format=s.format?.stage??(s.format?.type==='article'?[...new Set(s.format.documents)].join(', '):
      s.format?.type==='dialogue'?'Dialogue':'Book');
    details.append(link(s.title,'story/'+id),el('small',[s.band&&s.band<=6?'HSK '+s.band:'Unclassified',
      s.storyLevel==null?'':'Level '+s.storyLevel.toFixed(1),format].filter(Boolean).join(' · ')));
    const actions=el('div',undefined,'story-tools');
    async function change(deleting){
      const message=deleting?'Delete “'+s.title+'” for all readers? This removes the story and its reading records.':
        'Regenerate word practice for “'+s.title+'”? Answers to the replaced review cards will be cleared.';
      if(!window.confirm(message))return;
      for(const b of actions.children)b.disabled=true;
      try{
        const result=await api(path+(deleting?'/delete':'/regenerate-practice'),{});
        data=null;
        if(version===revision){
          await render();
          notice.textContent=deleting?'Story deleted.':result.cards+' review cards generated. Focus: '+(result.focus.join(' · ')||'none')+'.';
        }
      }finally{for(const b of actions.children)b.disabled=false;}
    }
    if(s.missingTranslations)actions.append(button('Fill missing translations ('+s.missingTranslations+')',async()=>{
      const {filled}=await api(path+'/fill-translations',{});
      if(version===revision){await render();notice.textContent=filled+' translations saved.';}
    }));
    actions.append(button('Regenerate word practice',()=>change(false)),button('Regenerate questions',async()=>{
      for(const b of actions.children)b.disabled=true;
      notice.textContent='Generating questions for '+s.title+'…';
      try{
        const result=await api(path+'/regenerate-questions',{});
        if(version===revision)notice.textContent=result.questions+' questions regenerated for '+s.title+'.';
      }finally{for(const b of actions.children)b.disabled=false;}
    }),button('Delete',()=>change(true),'delete-story'));
    row.append(thumb,details,actions);return row;
  },list,12);
}
async function generateStories(version){
  const banner=el('section',undefined,'sheet');
  banner.hidden=true;
  banner.setAttribute('aria-label','Reader setup');
  main.append(banner);
  const top=data.suggestions[0];
  const form=el('form',undefined,'story-options catalog-builder');
  const deck=focusDeck();
  const character=input('text');
  character.lang='zh-Hans';character.autocomplete='off';
  const slider=input('range');
  slider.min='0';slider.max='6';slider.step='0.1';slider.value='0';slider.id='story-level';
  const levelField=el('fieldset',undefined,'story-length'),levelLabel=el('label','Story level'),levelValue=el('output');
  levelLabel.htmlFor=slider.id;levelValue.htmlFor.add(slider.id);levelField.append(levelLabel,levelValue,slider);
  const profile=()=>data.storyLevels[Math.round(Number(slider.value)*10)];
  const types=storyChoices('Reading type','type',[
    ['book','Book','book'],['article','Article','newspaper'],['dialogue','Dialogue','conversation']
  ],'book');
  const difficultyGroup=storyChoices('Difficulty','difficulty',[
    ['easy','Easy','easy'],['medium','Medium','medium'],['hard','Hard','hard']
  ],top?.difficulty??'easy');
  const chapters=input('range','1');
  chapters.min='1';chapters.max='6';chapters.id='story-length';
  const lengthLabel=el('label','Story length');lengthLabel.htmlFor=chapters.id;
  const length=el('fieldset',undefined,'story-length'),lengthValue=el('output');
  lengthValue.htmlFor.add(chapters.id);length.append(lengthLabel,lengthValue,chapters);
  const subjectSlot=el('div'),focusOptions=el('div',undefined,'focus-options');
  const focus=el('fieldset');focus.append(el('legend','Character focus'),el('p','Toggle a focus card or use ↻ to replace it. New characters needed for its example word also use a slot.','focus-note'),focusOptions);
  const overrides=el('div',undefined,'controls');overrides.append(field('Custom character',character),button('Include character',includeCustom));
  const plan=el('aside',undefined,'sheet plan-preview');
  plan.setAttribute('aria-label','Story preview');
  const jobList=el('section'),choices=el('div'),catalog=el('section'),ranks=el('details');
  ranks.append(el('summary','Browse ranked suggestions ('+data.suggestions.length+')'),choices);
  const generate=submit('Generate story');generate.append(icon('arrow'));
  form.append(levelField,types,difficultyGroup,length,subjectSlot,focus,overrides,ranks,generate);
  const layout=el('div',undefined,'practice-layout');layout.append(form,plan);
  main.append(el('h2','Create a story'),layout,el('h2','Recent generation'),jobList,el('h2','Catalog coverage'),catalog);
  let requestId=crypto.randomUUID(),previousBand;
  const entryByText=new Map(data.characters.map(c=>[c.text,c]));
  const difficulty=()=>form.elements.namedItem('difficulty').value;

  function updateSubjects(){
    const band=profile().band;
    if(previousBand===band)return;
    previousBand=band;
    const previous=form.elements.namedItem('subject')?.value??'';
    const available=data.subjects.filter(s=>s.level<=band).sort((a,b)=>b.level-a.level).slice(0,5);
    const options=[['','Any subject'],...available.map(s=>[s.zh,s.zh+' · '+s.en])];
    const group=storyChoices('Subject','subject',options,available.some(s=>s.zh===previous)?previous:'');
    group.lastChild.className='topic-options';
    subjectSlot.replaceChildren(group);
  }
  function preview(){
    requestId=crypto.randomUUID();updateSubjects();
    lengthValue.value=chapters.value+(chapters.value==='1'?' chapter':' chapters');
    chapters.setAttribute('aria-valuetext',lengthValue.value);
    const {level,hskLabel:audience,focusPool}=profile(),task=difficulty();
    levelValue.value=level.toFixed(1)+' · HSK '+audience;slider.setAttribute('aria-valuetext',levelValue.value);
    const matching=data.suggestions.filter(s=>s.band===audience&&s.difficulty===task&&focusPool.includes(s.character));
    const demand=new Map(matching.map(s=>[s.character,s]));
    const bandDemand=new Map();
    for(const suggestion of data.suggestions){
      if(suggestion.band===audience)bandDemand.set(suggestion.character,(bandDemand.get(suggestion.character)??0)+suggestion.total);
    }
    const curriculum=data.characters.filter(c=>focusPool.includes(c.text)).sort((a,b)=>
      (bandDemand.get(b.text)??0)-(bandDemand.get(a.text)??0)||a.stories-b.stories||Number(b.level===audience)-Number(a.level===audience));
    const ranked=[...new Set([...demand.keys(),...curriculum.map(c=>c.text)])];
    const limit=data.focusBudgets[task][Number(chapters.value)-1];
    const examples=profile().examples;
    function plannedCharacters(selected){
      const planned=new Set(selected);
      for(const c of selected)for(const companion of examples[c]??''){
        if(entryByText.get(companion)?.sublevel>level)planned.add(companion);
      }
      return planned;
    }
    const cards=deck.fill(level+'/'+task,ranked.filter(c=>examples[c]),limit,selected=>plannedCharacters(selected).size);
    const previousFocus=document.activeElement?.dataset.focusControl;
    focusOptions.replaceChildren(...cards.map(({text,selected},index)=>{
      const item=entryByText.get(text),suggestion=demand.get(text);
      const card=el('article',undefined,'focus-card focus-slot');
      const toggle=el('button',undefined,'focus-toggle');
      toggle.type='button';toggle.dataset.focusControl='toggle-'+index;
      toggle.setAttribute('aria-label','Include '+text);toggle.setAttribute('aria-pressed',String(selected));
      toggle.onclick=()=>{deck.toggle(index);preview();};
      const glyph=el('strong',text);glyph.lang='zh-Hans';
      toggle.append(glyph,el('span',item.pinyin),el('small',item.meaning));
      const refresh=el('button','↻','focus-reroll');refresh.type='button';
      refresh.dataset.focusControl='reroll-'+index;refresh.title='Reroll '+text;
      refresh.setAttribute('aria-label',refresh.title);refresh.disabled=!deck.canReroll();
      refresh.onclick=()=>{deck.reroll(index);preview();};
      const evidence=suggestion?suggestion.review+' review · '+suggestion.first+' first exposure':
        bandDemand.has(text)?bandDemand.get(text)+' need practice across difficulties':item.stories+' catalog '+(item.stories===1?'story':'stories');
      card.append(toggle,refresh,el('small',evidence));return card;
    }));
    if(previousFocus)focusOptions.querySelector('[data-focus-control="'+previousFocus+'"]')?.focus({preventScroll:true});
    const selected=deck.selected(),planned=plannedCharacters(selected);
    generate.disabled=!selected.length||planned.size>limit||selected.some(c=>!examples[c]);
    const subject=form.elements.namedItem('subject').value;
    const readingType=form.elements.namedItem('type').value;
    plan.replaceChildren(el('h3','Story preview'),el('p',[readingType,difficulty(),levelValue.value,lengthValue.value,subject].filter(Boolean).join(' · '),'plan-format'));
    plan.append(el('h4','Requested focus · '+planned.size+' of '+limit));
    const targets=el('div',undefined,'background-cards');
    for(const text of planned){
      const tile=el('span'),glyph=el('b',text);glyph.lang='zh-Hans';
      tile.append(glyph,el('small',selected.includes(text)?examples[text]:'Companion'));targets.append(tile);
    }
    if(planned.size>limit)plan.append(el('p','Companions count toward the limit. Remove or reroll a selected card.'));
    plan.append(selected.length?targets:el('p','Select at least one focus card.'));
    plan.append(el('h4','Available background vocabulary'));
    const background=el('details'),available=data.characters.filter(c=>c.sublevel<=level);
    const glyphs=el('p',available.map(c=>c.text).join(' '));glyphs.lang='zh-Hans';
    background.append(el('summary',available.length+' familiar characters'),glyphs);
    plan.append(background);
  }
  function choose(s){
    const options=data.storyLevels.filter(p=>p.examples[s.character]);
    const nearest=options.sort((a,b)=>Math.abs(a.hskLabel-s.band)-Math.abs(b.hskLabel-s.band) ||
      Math.abs(a.level-profile().level)-Math.abs(b.level-profile().level))[0];
    slider.value=String(nearest.level);form.elements.namedItem('difficulty').value=s.difficulty;
    preview();deck.include(s.character);preview();plan.scrollIntoView({block:'nearest'});
  }
  function includeCustom(){
    const text=character.value.trim(),item=entryByText.get(text);
    if(!item||!profile().examples[text]){report(Error('Choose a focus character eligible at this story level.'));return;}
    deck.include(text);character.value='';notice.textContent='';preview();
  }
  character.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();includeCustom();}};
  form.oninput=event=>{if(event.target!==character)preview();};preview();
  browse(data.suggestions,s=>{
    const row=el('div',undefined,'row');row.append(el('strong',s.character),el('span','HSK '+s.band+' · '+s.difficulty),el('small',s.review+' review · '+s.first+' first exposure'),button('Include suggestion',()=>choose(s)));return row;
  },choices,10);
  const filter=select([['all','All characters'],['gaps','No focus stories'],['covered','Has focus stories']]),coverage=el('div');
  const audience=select([['','All HSK bands'],...levels()]),task=select([['','All difficulties'],...['easy','medium','hard'].map(v=>[v,v])]);
  const filters=el('div',undefined,'controls');filters.append(field('Coverage',filter),field('Story audience',audience),field('Story difficulty',task));
  catalog.append(filters,coverage);
  function coverageTable(){
    const matching=data.stories.filter(s=>(!audience.value||s.band===Number(audience.value))&&(!task.value||s.difficulty===task.value));
    const counts=new Map();
    for(const story of matching)for(const c of story.focus)counts.set(c,(counts.get(c)??0)+1);
    const chars=data.characters.filter(c=>(!audience.value||c.level<=Number(audience.value))&&(filter.value==='all'||(filter.value==='covered')===counts.has(c.text)));
    chars.sort((a,b)=>(counts.get(b.text)??0)-(counts.get(a.text)??0));
    browse(chars,c=>{const row=el('div',undefined,'row');row.append(link(c.text,'characters/'+encodeURIComponent(c.text)),el('span',c.pinyin),el('small',(counts.get(c.text)??0)+' focus stories'));return row;},coverage,12);
  }
  filter.onchange=audience.onchange=task.onchange=coverageTable;coverageTable();
  let lastStatus='';
  function showReadiness(status){
    const snapshot=JSON.stringify(status);
    if(snapshot===lastStatus)return;
    lastStatus=snapshot;
    banner.hidden=status.ready;
    const count=status.total-status.missing.length;
    const progress=el('progress');progress.max=status.total;progress.value=count;
    progress.setAttribute('aria-label','Ready story levels');
    banner.replaceChildren(el('h2',count+' of '+status.total+' levels ready'),progress);
    if(!status.ready){
      const active=status.pending.filter(job=>job.stage!=='failed');
      const failed=status.pending.filter(job=>job.stage==='failed');
      const action=button('Generate missing stories',async()=>{
        action.disabled=true;
        try{await api('catalog-readiness',{});lastStatus='';await jobs();}catch(error){action.disabled=false;throw error;}
      },'primary');
      action.disabled=status.missing.length===active.length;
      banner.append(el('p','Missing levels: '+status.missing.map(level=>level.toFixed(1)).join(', ')));
      if(active.length)banner.append(el('p','Queued or generating: '+active.map(job=>job.level.toFixed(1)).join(', ')));
      if(failed.length)banner.append(el('p','Ready to retry: '+failed.map(job=>job.level.toFixed(1)).join(', ')));
      banner.append(action);
    }
  }
  function pollJobs(delay){
    clearTimeout(timer);
    timer=setTimeout(()=>jobs().catch(error=>{
      if(version===revision){report(error);pollJobs(10000);}
    }),delay);
  }
  async function jobs(){
    const [rows,status]=await Promise.all([api('jobs'),api('catalog-readiness')]);if(version!==revision)return;
    showReadiness(status);
    jobList.replaceChildren();
    if(!rows.length)jobList.append(el('p','No catalog generation requests yet.','empty'));
    for(const j of rows){
      const row=el('div',undefined,'row');row.append(el('strong',j.stage),el('span','Requested '+(j.request.plannedCharacters??j.request.characters??[j.request.character]).join(' · ')));
      if(j.story_id)row.append(link(j.title,'story/'+j.story_id),el('span','Verified '+j.focus.map(c=>c.text).join(' ')));
      if(j.stage==='failed')row.append(button(j.resumable?'Resume':'Retry',async()=>{await api('jobs/'+j.id+'/retry',{});await jobs();}));
      if(j.fallbacks?.length)row.append(el('small','General meanings · '+j.fallbacks.map(f=>f.form+' ('+f.location+')').join(', ')));
      if(j.error)row.append(el('span',j.error));jobList.append(row);
    }
    if(rows.some(j=>j.story_id&&!data.stories.some(story=>story.id===j.story_id))){
      data=null;await render();return;
    }
    clearTimeout(timer);
    if(status.pending.some(job=>job.stage!=='failed')||rows.some(j=>!['published','failed','deleted'].includes(j.stage)))pollJobs(1500);
    else if(jobList.dataset.waiting){data=null;await render();}
    else pollJobs(10000);
    jobList.dataset.waiting=rows.some(j=>!['published','failed','deleted'].includes(j.stage))?'yes':'';
  }
  formAction(form,async()=>{await api('jobs',{id:requestId,characters:deck.selected(),storyLevel:profile().level,difficulty:difficulty(),type:form.elements.namedItem('type').value,chapterCount:Number(chapters.value),subject:form.elements.namedItem('subject').value});requestId=crypto.randomUUID();await jobs();});
  await jobs();
}
async function render(){
  const version=++revision;clearTimeout(timer);notice.textContent='';
  const signed=!!sessionStorage.getItem(tokenKey);nav.hidden=account.hidden=!signed;account.open=false;
  if(!signed){signIn();return;}
  const [page='overview',part]=(location.hash.slice(1)||'overview').split('/');
  for(const a of nav.children){if(a.hash==='#'+(page==='story'?'stories':page))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
  const title=pages.find(p=>p.toLowerCase()===page)??'Story';
  main.replaceChildren(el('h1',title),el('p','Loading…'));document.title=title+' · Dudian';
  try{
    if(['overview','characters','generate'].includes(page)&&!data){const latest=await api('insights');if(version!==revision)return;data=latest;}
    if(version!==revision)return;
    const heading=el('div',undefined,'page-heading');heading.append(el('h1',title));main.replaceChildren(heading);
    if(['overview','characters','generate','stories'].includes(page))heading.append(button('Refresh data',async()=>{data=null;await render();}));
    if(page==='overview')overview();
    else if(page==='characters')characters(decodeURIComponent(part??''));
    else if(page==='generate')await generateStories(version);
    else if(page==='stories')await storyList(version);
    else if(page==='users'){
      const users=await api('users');if(version!==revision)return;
      const form=el('form'),name=input('text'),result=el('section');
      name.required=true;name.maxLength=40;
      form.append(field('New learner username',name),submit('Create learner account'));
      const showLink=({username,setupLink})=>{
        const address=input('text',setupLink);address.readOnly=true;
        result.replaceChildren(field('Password setup link for '+username,address),
          button('Copy link',async()=>{await navigator.clipboard.writeText(setupLink);notice.textContent='Link copied.';}));
        address.select();
      };
      formAction(form,async()=>{
        const account=await api('users',{username:name.value.trim()});
        users.push({id:account.id,username:account.username,pending:true});name.value='';draw();showLink(account);
      });
      const search=input('search'),list=el('section');main.append(form,result,field('Find a username',search),list);
      const draw=()=>browse(users.filter(u=>u.username.toLowerCase().includes(search.value.toLowerCase())),u=>{
        const row=el('div',u.username,'row');
        if(u.pending)row.append(button('Create new setup link',async()=>showLink(await api('users/setup-link',{username:u.username}))));
        const remove=button('Delete user',async()=>{
          if(!window.confirm('Permanently delete “'+u.username+'” and all their learning data? This also revokes their sign-ins and setup links.'))return;
          remove.disabled=true;
          try{
            await api('users/delete',{id:u.id,username:u.username});
            data=null;
            if(version===revision){
              users.splice(users.indexOf(u),1);result.replaceChildren();draw();
              notice.textContent='Deleted '+u.username+' and their learning data.';
            }
          }finally{remove.disabled=false;}
        });
        remove.setAttribute('aria-label','Delete user '+u.username);
        row.append(remove);
        return row;
      },list);
      search.oninput=draw;draw();
    }else if(page==='story'){
      const s=await api('story?id='+encodeURIComponent(part));if(version!==revision)return;
      main.replaceChildren(link('← Stories','stories'),el('h1',s.title));
      if(s.cover){
        const art='stories/'+encodeURIComponent(s.id)+'/art';
        const tools=el('details'),prompt=el('textarea');prompt.readOnly=true;prompt.value=s.cover.prompt;
        const state=await api(art+'/status');if(version!==revision)return;
        tools.append(el('summary','Cover artwork'),field('Illustration prompt',prompt),el('p',state.error??state.status),
          upload('Import cover',art+'/image'),button('Generate or retry cover',async()=>{await api(art+'/retry',{});notice.textContent='Cover request accepted.';}));
        if(s.cover.reference!==false)tools.append(button('Download reference portrait',async()=>{
          const r=await fetch('/api/cast/baobao/portrait',{headers:{Authorization:'Bearer '+sessionStorage.getItem(tokenKey)}});
          if(!r.ok)throw Error('Portrait unavailable.');
          const url=URL.createObjectURL(await r.blob()),a=el('a');a.href=url;a.download='baobao';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        }));
        if(state.drawingDark)tools.append(el('p','Drawing dark cover…'));
        if(state.darkError)tools.append(el('p',state.darkError),button('Retry dark cover',()=>api(art+'/retry-dark',{})));
        main.append(tools);
      }
      for(const c of s.chapters){
        main.append(el('h2',c.title));
        for(const p of c.paragraphs)main.append(el('p',p.map(t=>t.text).join('')));
        if(c.checks?.length){
          const checks=el('details');checks.append(el('summary','Comprehension questions'));
          for(const q of c.checks){
            const choices=el('ul');
            q.choices.forEach((text,i)=>choices.append(el('li',text+(i===q.correct?' ✓':''))));
            checks.append(el('p',q.prompt),choices);
          }
          main.append(checks);
        }
      }
    }else if(page==='settings'){
      const backups=await api('backups');if(version!==revision)return;
      backupPanel(backups,version);
      const generation=await api('generation-settings');if(version!==revision)return;
      const queueForm=el('form'),limit=input('number',generation.concurrency);
      limit.min='1';limit.max='12';limit.step='1';limit.required=true;
      queueForm.append(field('Maximum simultaneous stories (1–12)',limit),submit('Save generation setting'));
      main.append(el('h2','Story generation'),el('p','Applies to startup and manually queued stories. Stories already running can finish.'),queueForm);
      formAction(queueForm,async()=>{
        await api('generation-settings',{concurrency:limit.valueAsNumber});
        notice.textContent='Generation setting saved.';
      });
      const registration=await api('registration');if(version!==revision)return;
      const signup=el('form'),allow=input('checkbox');allow.checked=registration.enabled;
      signup.append(field('Allow self-service registration',allow),submit('Save registration setting'));
      main.append(el('h2','Reader registration'),signup);
      formAction(signup,async()=>{await api('registration',{enabled:allow.checked});notice.textContent='Registration setting saved.';});
      const status=await api('provider/status');if(version!==revision)return;
      const signin=el('a','Connect catalog AI');signin.href=status.hostSignIn;signin.target='_blank';signin.rel='noreferrer';
      main.append(el('h2','Catalog AI connection'),el('p',status.connected?'Connected':'Awaiting sign-in'),signin);
      if(status.connected){
        const models=await api('provider/models');if(version!==revision)return;
        const model=select([...new Set(['',...models.models,models.selected])].map(v=>[v,v||'Automatic']),models.selected);
        main.append(field('Text model',model),button('Save text model',async()=>{await api('provider/models',{model:model.value});notice.textContent='Text model saved.';}),
          button('Try a short passage',async()=>{const result=await api('provider/passage',{});notice.textContent=result.entries.map(e=>e.text).join('');}));
      }
      const arts=await api('art-settings');if(version!==revision)return;
      const form=el('form'),enabled=input('checkbox');enabled.checked=arts.enabled;
      const provider=select([['subscription','Subscription worker'],['api','Paid API']],arts.provider),key=input('password');
      const imageModel=select(arts.imageModels.map(v=>[v,v]),arts.apiModel),codex=select([...new Set(['',...arts.codexModels,arts.codexModel])].map(v=>[v,v||'Default']),arts.codexModel);
      form.append(field('API image model',imageModel),field('Subscription cover model',codex));
      form.append(field('Automatic covers',enabled),field('Artwork provider',provider),field('New API key (optional)',key),submit('Save artwork settings'));
      main.append(el('h2','Cover artwork'),el('p',arts.workerOnline?'Cover worker online':'Cover worker offline'),form,upload('Replace reference portrait','cast/baobao/portrait'));
      formAction(form,async()=>{await api('art-settings',{enabled:enabled.checked,provider:provider.value,key:key.value,apiModel:imageModel.value,codexModel:codex.value});key.value='';notice.textContent='Artwork settings saved.';});
    }else main.append(link('Open overview','overview'));
  }catch(e){if(version===revision)report(e);}
}
window.addEventListener('hashchange',render);render();
