import {focusDeck} from './focus-deck.js';
import {icon} from '/icons.js';
const main=document.querySelector('main'), nav=document.querySelector('nav'), logout=document.querySelector('#logout'), notice=document.querySelector('#notice');
const tokenKey='dudian.admin.token';
const pages=['Overview','Users','Visits','Characters','Generate','Stories','Jobs','Inbox','Settings'];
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
function report(e){window.reportBrowserError?.(e);notice.textContent=e.message;}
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
  if(!response.ok)throw Object.assign(Error(result.error||'Request failed.'),{name:'HttpResponseError'});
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
  const archives=el('div'),recovery=el('p');
  recovery.setAttribute('role','status');
  let restorePending=false;
  let archiveListKey;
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
    const job=state.recovery;
    const restoring=['queued','preparing','switching'].includes(job?.phase);
    recovery.textContent=job?({
      queued:'Recovery queued for '+job.archive+'.',
      preparing:'Checking and migrating '+job.archive+'. The reader is still available.',
      switching:'Switching databases. Sign in again when the reader returns.',
      complete:'Recovered '+job.archive+'. Previous database: '+job.previous+'.',
      failed:'Recovery failed for '+job.archive+'. Your previous database is still live. Check the recovery service logs.'
    }[job.phase]??''):'';
    const disabled=!state.recoveryEnabled || restoring || restorePending;
    for(const b of archives.querySelectorAll('button'))b.disabled=disabled;
    const listKey=JSON.stringify([state.archives,state.archiveError]);
    if(listKey===archiveListKey)return;
    archiveListKey=listKey;
    const rows=(state.archives??[]).map(name=>{
      const row=el('div',undefined,'controls');
      const restore=button('Recover',async()=>{
        if(restorePending || !window.confirm('Recover '+name+' and switch the reader to this backup? Readers will briefly go offline. Changes made since this backup will remain in the previous database.'))return;
        restorePending=true;
        for(const b of archives.querySelectorAll('button'))b.disabled=true;
        try {
          await api('backups/restore',{archive:name});
          recovery.textContent='Recovery queued for '+name+'.';
        } finally {restorePending=false;}
      });
      restore.setAttribute('aria-label','Recover '+name);
      restore.disabled=disabled;
      row.append(el('span',name),restore);return row;
    });
    archives.replaceChildren(...(rows.length?rows:[el('p',state.archiveError?'Unable to read the backup folder.':'No backup archives found.')]));
  }
  draw(initial);
  main.append(el('h2','Backups'),summary,run,form,el('h3','Available backups'),recovery,archives);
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
for(const [page,mark] of [['Overview','flag'],['Users','person'],['Visits','activity'],['Characters','dictionary'],['Generate','pencil'],['Stories','book'],['Jobs','flag'],['Inbox','conversation']]){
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
function votes(stats,choice){return (stats?.guest[choice]??0)+(stats?.account[choice]??0);}
function finishRate(group){
  return group?.started?group.finished+' of '+group.started+' finished ('+Math.round(100*group.finished/group.started)+'%)':'No starts yet';
}
async function storyList(version){
  const [rows,stats]=await Promise.all([api('stories'),api('story-statistics')]);if(version!==revision)return;
  const list=el('section',undefined,'story-list');
  const order=select([['new','Newest'],['up','Most liked'],['total','Most feedback']]);
  const filter=input('checkbox');
  const controls=el('div',undefined,'controls');controls.append(field('Sort stories',order),field('Has open feedback',filter));main.append(controls,list);
  function draw(){
    const visible=rows.filter(s=>!filter.checked||stats.stories[s.id]?.open);
    const score=s=>order.value==='up'?votes(stats.stories[s.id],'up'):stats.stories[s.id]?.total??0;
    if(order.value!=='new')visible.sort((a,b)=>score(b)-score(a));
    browse(visible,makeRow,list,12);
  }
  order.onchange=filter.onchange=draw;draw();
  function makeRow(s){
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
    const format=s.format?.stage??(s.format?.type==='scenario'?'Scenario · '+s.format.subject.en:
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
          if(deleting){await render();notice.textContent='Story deleted.';}else submittedJob(result);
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
        if(version===revision)submittedJob(result);
      }finally{for(const b of actions.children)b.disabled=false;}
    }));
    actions.append(button('Regenerate artwork',async()=>{const result=await api(path+'/regenerate-artwork',{});if(version===revision)submittedJob(result);}));
    actions.append(button('Delete',()=>change(true),'delete-story'));
    const statsRow=stats.stories[s.id],menu=el('details',undefined,'story-menu'),toggle=el('summary','•••');
    toggle.setAttribute('aria-label','Actions for '+s.title);menu.append(toggle,actions);
    details.append(el('small',s.chapterCount+' chapters · 👍 '+votes(statsRow,'up')+' · 👎 '+votes(statsRow,'down')),
      el('small','Guests: '+finishRate(statsRow?.guest)+' · Accounts: '+finishRate(statsRow?.account)),
      link((statsRow?.total??0)+' feedback','inbox/'+id));
    row.append(thumb,details,menu);return row;
  }
}
function submittedJob(result,batch=false){
  notice.replaceChildren(document.createTextNode(batch?'Stories queued. ':'Job queued. '),link(batch?'View batch':'View job','jobs/'+result.id));
}

function createRequestId(){
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  // Set the UUIDv4 version and variant bits.
  bytes[6]=(bytes[6]&0x0f)|0x40;
  bytes[8]=(bytes[8]&0x3f)|0x80;
  const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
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
  const end=slider.cloneNode();end.id='story-level-end';end.value=slider.value;
  slider.setAttribute('aria-label','Starting story level');end.setAttribute('aria-label','Ending story level');
  const range=el('div',undefined,'level-range');
  const rangeLabels=el('div',undefined,'range-labels'),startLabel=el('label'),endLabel=el('label');
  startLabel.htmlFor=slider.id;endLabel.htmlFor=end.id;rangeLabels.append(startLabel,endLabel);
  range.append(slider,end);levelField.append(rangeLabels,range);
  range.onpointerdown=event=>{
    if(event.target!==range)return;
    const rect=range.getBoundingClientRect();
    const level=Math.max(0,Math.min(6,Math.round((event.clientX-rect.left)/rect.width*60)/10));
    const handle=Math.abs(level-Number(slider.value))<Math.abs(level-Number(end.value))?slider:end;
    handle.value=String(level);handle.focus();handle.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const count=input('range');count.min='0';count.step='1';
  const countLabel=field('Focus character limit',count),countValue=el('output');countLabel.append(countValue);
  let desiredCount;
  const profile=()=>data.storyLevels[Math.round(Number(slider.value)*10)];
  const types=storyChoices('Reading type','type',[
    ['book','Book','book'],['scenario','Scenario','newspaper'],['dialogue','Dialogue','conversation']
  ],'book');
  const scenarioOption=types.querySelector('[value="scenario"]');
  const scenarioFloor=el('small','Available from story level 2.5','scenario-floor');
  scenarioOption.parentElement.append(scenarioFloor);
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
  const generate=submit('Generate story');
  generate.addEventListener('click',event=>{if(event.detail>1)event.preventDefault();});
  form.append(levelField,types,difficultyGroup,length,subjectSlot,countLabel,focus,overrides,ranks,generate);
  const layout=el('div',undefined,'practice-layout');layout.append(form,plan);
  main.append(el('h2','Create a story'),layout,jobList,el('h2','Catalog coverage'),catalog);
  let requestId=createRequestId(),previousBand;
  const entryByText=new Map(data.characters.map(c=>[c.text,c]));
  const difficulty=()=>form.elements.namedItem('difficulty').value;

  function updateSubjects(){
    const band=profile().band;
    scenarioOption.disabled=Number(slider.value)<2.5;
    scenarioFloor.hidden=!scenarioOption.disabled;
    if(scenarioOption.disabled && scenarioOption.checked)types.querySelector('[value="book"]').checked=true;
    const key=scenarioOption.checked?'scenario/'+slider.value:'other/'+band;
    if(previousBand===key)return;
    previousBand=key;
    const previous=form.elements.namedItem('subject')?.value??'';
    const available=scenarioOption.checked?data.scenarioSubjects.filter(s=>s.level<=Number(slider.value)):data.subjects.filter(s=>s.level<=band).sort((a,b)=>b.level-a.level).slice(0,5);
    const options=[['','Any subject'],...available.map(s=>[s.zh,s.zh+' · '+s.en])];
    const group=storyChoices('Subject','subject',options,available.some(s=>s.zh===previous)?previous:'');
    group.lastChild.className='topic-options';
    subjectSlot.replaceChildren(group);
  }
  function preview(){
    requestId=createRequestId();updateSubjects();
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
    const maximum=data.focusBudgets[task][Number(chapters.value)-1];
    const limit=Math.min(desiredCount??maximum,maximum);
    count.max=String(maximum);count.value=String(limit);countValue.value=limit+' of '+maximum;
    const batch=Number(end.value)>level;
    startLabel.textContent='From '+level.toFixed(1);endLabel.textContent='Through '+Number(end.value).toFixed(1);
    end.setAttribute('aria-valuetext',Number(end.value).toFixed(1));
    for(const node of [subjectSlot,focus,overrides,ranks])node.hidden=batch;
    if(batch){
      const size=Math.round((Number(end.value)-level)*10)+1;
      levelValue.value=level.toFixed(1)+' – '+Number(end.value).toFixed(1);
      generate.textContent='Generate '+size+' stories';generate.disabled=false;
      plan.replaceChildren(el('h3','Batch preview'),el('p',levelValue.value+' · '+form.elements.namedItem('type').value+' · '+task+' · '+lengthValue.value),
        el('p','Random subject per level. '+(limit?'Up to '+limit+' eligible focus characters per story.':'Familiar vocabulary only.')));
      return;
    }
    generate.textContent='Generate story';
    const examples=profile().examples;
    const subject=form.elements.namedItem('subject').value;
    const readingType=form.elements.namedItem('type').value;
    const topicCharacters=readingType==='scenario'?data.scenarioSubjects.find(s=>s.zh===subject)?.characters:'';
    function plannedCharacters(selected){
      const planned=new Set(selected);
      for(const c of selected)for(const companion of examples[c]??''){
        if(entryByText.get(companion)?.sublevel>level && !topicCharacters?.includes(companion))planned.add(companion);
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
    generate.disabled=(!selected.length&&limit>0)||planned.size>limit||selected.some(c=>!examples[c]);
    plan.replaceChildren(el('h3','Story preview'),el('p',[readingType,difficulty(),levelValue.value,lengthValue.value,subject].filter(Boolean).join(' · '),'plan-format'));
    plan.append(el('h4','Requested focus · '+planned.size+' of '+limit));
    const targets=el('div',undefined,'background-cards');
    for(const text of planned){
      const tile=el('span'),glyph=el('b',text);glyph.lang='zh-Hans';
      tile.append(glyph,el('small',selected.includes(text)?examples[text]:'Companion'));targets.append(tile);
    }
    if(planned.size>limit)plan.append(el('p','Companions count toward the limit. Remove or reroll a selected card.'));
    plan.append(selected.length?targets:el('p',limit?'Select a focus character.':'Familiar vocabulary only.'));
    plan.append(el('h4','Available background vocabulary'));
    const background=el('details'),available=data.characters.filter(c=>c.sublevel<=level);
    const glyphs=el('p',available.map(c=>c.text).join(' '));glyphs.lang='zh-Hans';
    background.append(el('summary',available.length+' familiar characters'),glyphs);
    plan.append(background);
    if(topicCharacters)plan.append(el('p','Subject characters · '+topicCharacters));
  }
  function choose(s){
    const options=data.storyLevels.filter(p=>p.examples[s.character]);
    const nearest=options.sort((a,b)=>Math.abs(a.hskLabel-s.band)-Math.abs(b.hskLabel-s.band) ||
      Math.abs(a.level-profile().level)-Math.abs(b.level-profile().level))[0];
    slider.value=end.value=String(nearest.level);form.elements.namedItem('difficulty').value=s.difficulty;
    if(desiredCount===0)desiredCount=undefined;
    preview();deck.include(s.character);preview();plan.scrollIntoView({block:'nearest'});
  }
  function includeCustom(){
    const text=character.value.trim(),item=entryByText.get(text);
    if(!item||!profile().examples[text]){report(Error('Choose a focus character eligible at this story level.'));return;}
    if(Number(count.value)===0){report(Error('Increase the focus limit to include a character.'));return;}
    deck.include(text);character.value='';notice.textContent='';preview();
  }
  character.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();includeCustom();}};
  form.oninput=event=>{
    if(event.target===count)desiredCount=Number(count.value);
    if(event.target===slider && Number(slider.value)>Number(end.value))end.value=slider.value;
    if(event.target===end && Number(end.value)<Number(slider.value))slider.value=end.value;
    if(event.target!==character)preview();
  };preview();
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
    const status=await api('catalog-readiness');if(version!==revision)return;
    showReadiness(status);
    pollJobs(status.pending.some(job=>job.stage!=='failed')?1500:10000);
  }
  formAction(form,async()=>{
    const start=profile().level,through=Number(end.value),batch=start!==through;
    const settings={id:requestId,type:form.elements.namedItem('type').value,difficulty:difficulty(),
      chapterCount:Number(chapters.value),focusCount:Number(count.value)};
    const result=batch?await api('job-batches',{...settings,start,end:through}):
      await api('jobs',{...settings,storyLevel:start,characters:deck.selected(),subject:form.elements.namedItem('subject').value});
    requestId=createRequestId();
    if(version===revision)jobList.replaceChildren(link(batch?'View submitted batch':'View submitted job','jobs/'+result.id));
  });
  await jobs();
}
async function showJobs(version,part){
  const page=part?.startsWith('page-')?Number(part.slice(5)):1;
  const group=part&&!part.startsWith('page-')?part:'';
  const list=el('section',undefined,'job-history');main.append(list);
  const open=new Set(group?[group]:[]);
  let previous;
  const terminal=new Set(['published','completed','failed','deleted']);
  const names={'regenerate-questions':'Regenerate questions','regenerate-practice':'Regenerate word practice','regenerate-artwork':'Regenerate artwork'};
  const states={
    failed:['Failed','alert'],running:['Running','activity'],queued:['Queued','short'],
    completed:['Completed','check'],deleted:['Deleted','minus']
  };
  function stateFor(stage){
    if(stage==='published')return 'completed';
    return Object.hasOwn(states,stage)?stage:'running';
  }
  function badge(state,label=states[state][0]){
    const tag=el('span',label,'job-badge '+state);
    tag.prepend(icon(states[state][1]));return tag;
  }
  function disclosure(id,title,badges,detail){
    const details=el('details');details.open=open.has(id);
    const summary=el('summary'),text=el('span',title,'job-title'),status=el('span',undefined,'job-states');
    if(detail)text.append(el('small',detail));
    status.append(...badges);summary.append(text,status);details.append(summary);
    details.ontoggle=()=>{if(details.isConnected){if(details.open)open.add(id);else open.delete(id);}};
    return details;
  }
  function job(row){
    const r=row.request,focus=r.plannedCharacters??r.characters??(r.character?[r.character]:[]);
    const state=stateFor(row.stage);
    const published=!!row.story_id&&!r.action;
    const label=[names[r.action]??'Create story',r.storyLevel!=null?'Level '+r.storyLevel.toFixed(1):'',row.title??r.title].filter(Boolean).join(' · ');
    const step=[published&&state!=='completed'?'Story published':'',state==='running'?row.stage:'',row.detail].filter(Boolean).join(' · ');
    const statusLabel=published&&state==='failed'?'Artwork failed':row.stage==='published'?'Published':states[state][0];
    const details=disclosure(row.id,label,[badge(state,statusLabel)],step);
    details.append(el('small',new Date(row.created_at).toLocaleString()));
    if(!r.action){
      details.append(el('p',[r.type,r.difficulty,r.chapterCount+' chapters',r.subject??r.resolvedSubject,r.startup?'Startup catalog':''].filter(Boolean).join(' · ')),
        el('p',focus.length+(r.focusCount!=null?' of '+r.focusCount:'')+' focus characters'+(focus.length?' · '+focus.join(' '):'')));
    }
    if(row.focus && !r.action)details.append(el('p','Verified focus · '+(row.focus.map(c=>c.text).join(' ')||'Reinforcement only')));
    if(row.story_id)details.append(link(row.title??'Open story','story/'+encodeURIComponent(row.story_id)));
    if(row.timeline.length){
      const steps=el('ol',undefined,'job-timeline');
      for(const event of row.timeline){
        const item=el('li',[event.stage,event.detail,event.error].filter(Boolean).join(' · '));
        item.prepend(el('time',new Date(event.time).toLocaleTimeString()));steps.append(item);
      }
      details.append(steps);
    }
    if(row.error)details.append(el('p',row.error));
    if(row.fallbacks?.length)details.append(el('p','General meanings · '+row.fallbacks.map(f=>f.form+' ('+f.location+')').join(', ')));
    if(row.stage==='failed')details.append(button('Retry',async()=>{await api('jobs/'+row.id+'/retry',{});await refresh();}));
    return details;
  }
  async function refresh(){
    const rows=await api('jobs?page='+page+(group?'&group='+encodeURIComponent(group):''));
    if(version!==revision)return;
    const snapshot=JSON.stringify(rows);
    if(previous!==snapshot){
      previous=snapshot;const grouped=new Map();
      for(const row of rows){const key=row.batch_id??row.id;if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(row);}
      const items=[];
      if(group)items.push(link('← All jobs','jobs'));
      for(const [key,children] of grouped){
        if(!children[0].batch_id){items.push(job(children[0]));continue;}
        const counts=new Map();
        for(const row of children){
          const state=stateFor(row.stage);
          counts.set(state,(counts.get(state)??0)+1);
        }
        const badges=Object.keys(states).filter(state=>counts.has(state)).map(state=>badge(state,counts.get(state)+' '+state));
        const batch=disclosure(key,'Story batch · '+children[0].request.storyLevel.toFixed(1)+' – '+children.at(-1).request.storyLevel.toFixed(1),badges);
        batch.append(...children.map(job));items.push(batch);
      }
      if(!rows.length)items.push(el('p','No generation jobs here yet.'));
      if(!group && page>1)items.push(link('Newer jobs','jobs/page-'+(page-1)));
      if(!group && rows[0]?.has_more)items.push(link('Older jobs','jobs/page-'+(page+1)));
      list.replaceChildren(...items);
    }
    clearTimeout(timer);
    timer=setTimeout(()=>refresh().catch(report),rows.some(j=>!terminal.has(j.stage))?1500:10000);
  }
  await refresh();
}

function resetPassword(user){
  const dialog=el('dialog',undefined,'password-dialog');
  const title=el('h2','Reset password for '+user.username);
  title.id='reset-title';dialog.setAttribute('aria-labelledby',title.id);
  const form=el('form'),password=input('password'),confirmation=input('password');
  for(const control of [password,confirmation]){
    control.required=true;control.minLength=8;control.maxLength=256;control.autocomplete='new-password';
  }
  const message=el('p');message.setAttribute('role','alert');
  const save=submit('Reset password');
  form.append(field('New password',password),field('Confirm password',confirmation),message,
    button('Cancel',()=>dialog.close()),save);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(password.value!==confirmation.value){
      message.textContent='The passwords don’t match.';confirmation.focus();return;
    }
    form.inert=true;
    try{
      await api('users/reset-password',{id:user.id,password:password.value});
      dialog.close();notice.textContent='Password reset for '+user.username+'.';
    }catch(error){message.textContent=error.message;}
    finally{form.inert=false;}
  };
  dialog.oncancel=event=>{if(form.inert)event.preventDefault();};
  dialog.onclose=()=>dialog.remove();
  dialog.append(title,el('p','Resetting the password signs this learner out on all devices.'),form);
  main.append(dialog);dialog.showModal();
}

const inboxKinds={request:'Story request',story:'Story feedback',app:'App feedback',feature:'Feature request'};
function displayInboxCount(count){
  const tab=nav.querySelector('[href="#inbox"]');
  tab.lastChild.textContent=count?'Inbox ('+count+')':'Inbox';
}
async function refreshInboxCount(){
  if(!sessionStorage.getItem(tokenKey))return;
  try{const {count}=await api('inbox/count');displayInboxCount(count);}catch(error){report(error);}
}
setInterval(()=>{if(!document.hidden)void refreshInboxCount();},15000);

async function showInbox(version,storyId){
  const state=select([['open','Open'],['resolved','Resolved'],['all','All statuses']],storyId?'all':'open');
  const kind=select([['','All types'],...Object.entries(inboxKinds)],storyId?'story':'');
  const list=el('section'),controls=el('div',undefined,'controls');
  controls.append(field('Status',state),field('Type',kind));main.append(controls,list);
  if(storyId)controls.append(link('Show all stories','inbox'));
  let rows=[],previous;
  function draw(){
    const visible=rows.filter(r=>(state.value==='all'||r.resolved===(state.value==='resolved'))&&(!kind.value||r.kind===kind.value)&&(!storyId||r.story_id===storyId));
    browse(visible,r=>{
      const row=el('details',undefined,'inbox-item'),header=el('summary');
      const c=r.context??{};
      const subject=r.kind==='request'?'HSK '+(r.level_step/10).toFixed(1):c.title||c.page;
      header.append(el('strong',inboxKinds[r.kind]+' · '+subject),el('small',new Date(r.created_at).toLocaleString()));
      if(r.message)header.append(el('span',r.message.slice(0,120)));
      row.append(header);
      if(r.message)row.append(el('p',r.message));
      if(c.page)row.append(el('small','Sent from '+c.page));
      if(r.story_id)row.append(link(c.title,'story/'+encodeURIComponent(r.story_id)));
      if(c.chapter)row.append(el('p',c.chapter));
      if(Number.isInteger(c.paragraph))row.append(el('small','Paragraph '+(c.paragraph+1)));
      if(c.quote){
        const quote=el('blockquote'),sentence=c.sentence||c.quote,offset=c.quoteOffset??sentence.indexOf(c.quote);
        if(offset>=0&&sentence.slice(offset,offset+c.quote.length)===c.quote)
          quote.append(sentence.slice(0,offset),el('mark',c.quote),sentence.slice(offset+c.quote.length));
        else quote.textContent=c.quote;
        row.append(quote);
      }
      if(c.pinyin)row.append(el('p',c.pinyin));
      if(r.kind==='request')row.append(el('p',r.username+' · '+r.status));
      const actions=el('div',undefined,'controls');
      const choices=r.kind==='request'?(r.resolved?[]:[['Complete','completed'],['Cancel','cancelled']]):[[r.resolved?'Reopen':'Resolve',!r.resolved]];
      for(const [label,value] of choices)actions.append(button(label,async()=>{
        actions.inert=true;
        try{
          if(r.kind==='request')await api('requests/'+r.id,{status:value});
          else await api('inbox/'+r.id,{resolved:value});
          await refresh();
        }finally{actions.inert=false;}
      }));
      row.append(actions);return row;
    },list);
  }
  async function refresh(){
    clearTimeout(timer);
    try{
      const latest=await api('inbox');if(version!==revision)return;
      const snapshot=JSON.stringify(latest);
      if(previous!==snapshot){rows=latest;previous=snapshot;displayInboxCount(rows.filter(r=>!r.resolved).length);draw();}
    }finally{if(version===revision){clearTimeout(timer);timer=setTimeout(()=>refresh().catch(report),10000);}}
  }
  state.onchange=kind.onchange=draw;await refresh();
}

async function render(){
  const version=++revision;clearTimeout(timer);notice.textContent='';
  const signed=!!sessionStorage.getItem(tokenKey);nav.hidden=account.hidden=!signed;account.open=false;
  if(!signed){signIn();return;}
  void refreshInboxCount();
  const [page='overview',part]=(location.hash.slice(1)||'overview').split('/');
  for(const a of nav.children){if(a.hash==='#'+(page==='story'?'stories':page))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
  const title=pages.find(p=>p.toLowerCase()===page)??'Story';
  main.replaceChildren(el('h1',title),el('p','Loading…'));document.title=title+' · Dudian';
  try{
    if(page==='generate'||['overview','characters'].includes(page)&&!data){const latest=await api('insights');if(version!==revision)return;data=latest;}
    if(version!==revision)return;
    const heading=el('div',undefined,'page-heading');heading.append(el('h1',title));main.replaceChildren(heading);
    if(['overview','characters','generate','stories'].includes(page))heading.append(button('Refresh data',async()=>{data=null;await render();}));
    if(page==='visits')await visitsPage(version);
    else if(page==='overview')overview();
    else if(page==='characters')characters(decodeURIComponent(part??''));
    else if(page==='generate')await generateStories(version);
    else if(page==='jobs')await showJobs(version,part);
    else if(page==='inbox'||page==='requests')await showInbox(version,part&&decodeURIComponent(part));
    else if(page==='stories')await storyList(version);
    else if(page==='users'){
      const users=await api('users');if(version!==revision)return;
      const form=el('form'),name=input('text'),email=input('email'),result=el('section');
      name.required=true;name.maxLength=40;email.required=true;email.maxLength=254;
      form.append(field('New learner username',name),field('Email',email),submit('Create learner account'));
      const showLink=({username,setupLink})=>{
        const address=input('text',setupLink);address.readOnly=true;
        result.replaceChildren(field('Password setup link for '+username,address),
          button('Copy link',async()=>{await navigator.clipboard.writeText(setupLink);notice.textContent='Link copied.';}));
        address.select();
      };
      formAction(form,async()=>{
        const account=await api('users',{username:name.value.trim(),email:email.value.trim()});
        users.push({id:account.id,username:account.username,masked_email:email.value.slice(0,1)+'…@'+email.value.split('@')[1],pending:true});
        form.reset();draw();showLink(account);
      });
      const search=input('search'),list=el('section');main.append(form,result,field('Find a username',search),list);
      const draw=()=>browse(users.filter(u=>u.username.toLowerCase().includes(search.value.toLowerCase())),u=>{
        const row=el('div',u.username,'row');
        row.append(el('small',u.masked_email??'No email on file'));
        if(u.pending)row.append(button('Create new setup link',async()=>showLink(await api('users/setup-link',{username:u.username}))));
        else row.append(button('Reset password',()=>resetPassword(u)));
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
      const stats=await api('story-statistics');if(version!==revision)return;
      main.append(el('h2','Reading activity since '+new Date(stats.since).toLocaleDateString()));
      for(const [key,label] of [['guest','Guests (distinct IPs)'],['account','Signed-in learners']]){
        const group=stats.stories[s.id]?.[key]??{};
        main.append(el('h3',label),el('p',[
          (group.opened??0)+' opened',(group.started??0)+' started',(group.answered??0)+' answered a question',
          ((group.started??0)-(group.finished??0))+' started, unfinished',finishRate(group),
          'Lifetime votes: 👍 '+(group.up??0)+' · 👎 '+(group.down??0)].join(' · ')));
      }
      main.append(link((stats.stories[s.id]?.total??0)+' story feedback','inbox/'+encodeURIComponent(s.id)));
      if(!s.cover)main.append(button('Regenerate artwork',async()=>submittedJob(await api('stories/'+encodeURIComponent(s.id)+'/regenerate-artwork',{}))));
      if(s.cover){
        const art='stories/'+encodeURIComponent(s.id)+'/art';
        const tools=el('details'),prompt=el('textarea');prompt.readOnly=true;prompt.value=s.cover.prompt;
        const state=await api(art+'/status');if(version!==revision)return;
        tools.append(el('summary','Cover artwork'),field('Illustration prompt',prompt),el('p',state.error??state.status),
          upload('Import cover',art+'/image'),button('Regenerate artwork',async()=>submittedJob(await api('stories/'+encodeURIComponent(s.id)+'/regenerate-artwork',{}))));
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

async function visitsPage(version){
  const current=el('section'),past=el('section'),history=el('div');
  past.append(el('h2','Visit history'),history);
  main.append(current,past);
  let page=0;
  function currentRows(entries){
    const list=el('ul',undefined,'visits-list');
    for(const visit of entries){
      const label=visit.username??'Guest';
      const item=el('li');
      const times='First seen '+new Date(visit.first_seen).toLocaleString()+' · Last seen '+new Date(visit.last_seen).toLocaleString();
      item.append(el('strong',label),el('p',[visit.ip,visit.browser,visit.screen].filter(Boolean).join(' · ')),el('small',times));
      list.append(item);
    }
    return entries.length?list:el('p','No current visits.');
  }
  function historyRows(entries){
    if(!entries.length)return el('p','No visits recorded.');
    const wrap=el('div',undefined,'visit-history-scroll'),table=el('table'),head=table.createTHead().insertRow();
    table.setAttribute('aria-label','Visit history');
    for(const title of ['Visitor','IP address','First seen','Last seen','Browser','Screen','Activity']){
      const header=el('th',title);header.scope='col';head.append(header);
    }
    const body=table.createTBody();
    const events={explored:'Explored',opened:'Opened a story',signed_in:'Signed in',registered:'Created an account'};
    for(const visit of entries){
      const row=body.insertRow();
      const activity=Object.entries(events).filter(([key])=>visit[key]).map(([,label])=>label);
      for(const value of [visit.username??(visit.account?'Username unavailable':'Guest'),visit.ip??'—',new Date(visit.first_seen).toLocaleString(),new Date(visit.last_seen).toLocaleString(),visit.browser,visit.screen,activity.join(' · ') || '—']){
        row.insertCell().textContent=value;
      }
    }
    wrap.append(table);return wrap;
  }
  let serial=0;
  async function refresh(){
    clearTimeout(timer);
    const request=++serial;
    try{
      const data=await api('visits?page='+page);
      if(version!==revision || request!==serial)return;
      current.replaceChildren(el('h2','Current visits'),currentRows(data.current));
      history.replaceChildren(historyRows(data.history));
      if(page)history.append(button('Previous',()=>{page--;return refresh();}));
      if(data.more)history.append(button('Next',()=>{page++;return refresh();}));
    }catch(error){if(version===revision)report(error);}
    if(version===revision && request===serial)timer=setTimeout(refresh,15000);
  }
  await refresh();
}
