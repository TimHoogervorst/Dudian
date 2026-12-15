const joined=p=>p.map(t=>t.text).join('');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// A selection can cover several paragraphs. Include each overlapping report once.
export function passageComments(selection,findings,feedback,anchors,resolutions){
  const {chapter,first,last}=selection;
  const comments=[];
  for(const f of findings){
    if(f.round||f.question!=null||f.stale||f.chapter!==chapter||!Number.isInteger(f.paragraph)||f.paragraph<first||f.paragraph>last)continue;
    comments.push({findingId:f.findingId,fix:f.fix,source:f.label,paragraph:f.paragraph,problem:f.problem,evidence:f.reports?.length>1?f.reports.join('\n'):f.evidence,suggestion:f.replacement});
  }
  for(const r of feedback){
    const a=anchors.get(r.id);
    if(!a||a.chapter!==chapter||a.last<first||a.first>last||(resolutions[r.id]??r.resolved))continue;
    comments.push({source:'Reader',paragraph:a.first,problem:r.message,evidence:r.context?.quote});
  }
  return comments;
}

function initialAnchor(context,chapters){
  if(Object.hasOwn(context,'editorAnchor')){
    const a=context.editorAnchor,paragraphs=chapters[a?.chapter]?.paragraphs;
    if(!a||!paragraphs?.[a.first]||!paragraphs[a.last])return null;
    const quote=paragraphs.slice(a.first,a.last+1).map(({text},i)=>
      text.slice(i===0?a.start:0,i===a.last-a.first?a.end:undefined)).join('\n');
    return quote===context.quote?a:null;
  }
  const chapter=Number(/^Chapter (\d+)/.exec(context.chapter)?.[1])-1;
  const first=context.paragraph,quote=context.quote,sentence=context.sentence||quote;
  if(!quote||!Number.isInteger(first)||!chapters[chapter]?.paragraphs[first])return null;
  const parts=quote.split('\n'),last=first+parts.length-1;
  const text=chapters[chapter].paragraphs.slice(first,last+1).map(p=>p.text).join('\n');
  const at=Number.isInteger(context.paragraphOffset)?context.paragraphOffset-(context.quoteOffset??0):text.indexOf(sentence);
  if(at<0||text.slice(at,at+sentence.length)!==sentence||(!Number.isInteger(context.paragraphOffset)&&text.indexOf(sentence,at+1)>=0))return null;
  const start=at+(context.quoteOffset??sentence.indexOf(quote));
  if(start<0||text.slice(start,start+quote.length)!==quote)return null;
  return {chapter,first,last,start,end:parts.length===1?start+quote.length:parts.at(-1).length};
}
function questionText(q){
  return [q.prompt.en||q.prompt.zh,...q.choices.map((p,i)=>(i===q.correct?'✓ ':'')+(p.en||p.zh))].join('\n');
}
export async function storyEditor(id,{main,api,el,button,field,link,upload,finishRate,tokenKey,active,refresh},initialPage){
  const path='stories/'+encodeURIComponent(id),editor=path+'/editor';
  const [meta,stats]=await Promise.all([api(editor+(initialPage?.version?'?version='+initialPage.version:'')),api('story-statistics')]);
  const {story,words,edition,feedback}=meta;
  const outcome=initialPage?.outcome;
  initialPage=initialPage?.page??initialPage;
  if(!active())return;
  const chapters=story.chapters.map(c=>({title:c.title,paragraphs:c.paragraphs.map((p,j)=>({text:joined(p),english:c.translations?.[j]??'',translate:false}))}));
  const draft={edition,plan:meta.plan,questions:{},acceptedFindings:[],revision:meta.revision,title:story.title,teaser:story.cover?.teaser??'',chapters,review:{},resolutions:{},
    focus:[...new Set([...(story.preview?.characters??[]).map(c=>c.text),...story.chapters.flatMap(c=>c.focus??[]).filter(f=>[...f].length===1)])]};
  const anchors=new Map(feedback.map(r=>{
    const context={...r.context};
    if(!meta.editing)delete context.editorAnchor;
    return [r.id,initialAnchor(context,chapters)];
  }));
  let baseline=JSON.stringify(draft);
  let page=Number.isInteger(initialPage)?initialPage:-1,epoch=0,selection,openReport,saveJob,revisionJob;
  const proposals=[],status=el('span'),save=button('Save',submit),cancel=button('Cancel',()=>{epoch++;return refresh(page);});
  status.setAttribute('role','status');
  if(outcome)status.textContent=outcome;
  const actions=el('div',undefined,'editor-actions'),header=el('header',undefined,'editor-bar');
  const versionPicker=el('select');versionPicker.setAttribute('aria-label','Story version');
  for(const n of [meta.draft,...meta.versions].filter(Boolean)){
    const o=el('option','Version '+n+(n===meta.draft?' · Draft':n===meta.live?' · Published':''));
    o.value=n;versionPicker.append(o);
  }
  versionPicker.value=meta.version;
  const dirty=()=>JSON.stringify(draft)!==baseline;
  const choose=(version,to=-1)=>{
    if(dirty()&&!confirm('Discard unsaved edits?')){versionPicker.value=meta.version;return;}
    epoch++;return refresh({version,page:to});
  };
  versionPicker.onchange=()=>choose(Number(versionPicker.value));
  const checkPage=chapters.length+2;
  const rounds=story.chapters.flatMap((c,chapter)=>[...new Set((c.questions??[]).map(q=>q.reviewRound).filter(Boolean))]
    .map(round=>({round,chapter,index:checkPage+round})));
  let filter='Critical',selectedStage;
  const staged=meta.editing&&typeof meta.textApproved==='boolean';
  const stages=[['text','Chapter text'],['coherence','Cohesion'],['exercises','Exercises'],['final','Publication']];
  const stagePassed=key=>meta.checks.filter(c=>c.stage===key).every(c=>c.status==='Passed'&&!c.progress&&!c.staged);
  const currentStage=()=>stages.find(([key])=>!stagePassed(key))?.[0]??'final';
  let unlocked=false;
  const locked=()=>staged&&meta.textApproved&&!unlocked;
  const exerciseCount=story.chapters.flatMap(c=>c.questions??[]);
  const canExercise=()=>!staged||meta.textApproved&&!dirty();
  function exerciseReview(exercises){
    if(!canExercise())return;
    if(exercises==='fresh'&&exerciseCount.length&&!confirm('Replace all questions and word practice in this draft? The approved reading text stays unchanged.'))return;
    return run('review',{exercises,revision:meta.revision,retry:true});
  }
  let allFindings,findings,warnings;
  function collectFindings(){
    allFindings=meta.checks.filter(c=>!staged||c.stage!=='exercises'||meta.textApproved).flatMap(c=>c.findings.map(f=>({...f,label:c.label,stale:['Outdated','Unavailable'].includes(c.status)})));
    findings=allFindings.filter(f=>f.severity!=='warning');
    warnings=allFindings.filter(f=>f.severity==='warning');
  }
  collectFindings();
  function counts(items){
    const n=items.filter(f=>f.severity==='warning').length;
    return (items.length-n)+' critical · '+n+' warning'+(n===1?'':'s');
  }
  function warningList(items){
    if(!items.length)return;
    const details=el('details');
    details.append(el('summary',items.length+' optional warning'+(items.length===1?'':'s')));
    for(const f of items)details.append(finding(f));
    article.append(details);
  }
  const passed=meta.checks.length&&meta.checks.every(c=>c.status==='Passed');
  const outdated=meta.checks.some(c=>['Waiting','Outdated'].includes(c.status));
  const retryable=meta.checks.some(c=>(!staged||c.stage===currentStage())&&(c.status==='Unavailable'||c.hash&&c.status==='Failed'));
  const primary=button('',async()=>{
    if(busy)return;
    if(!dirty()&&staged&&!passed&&meta.textApproved){
      selectedStage=currentStage();filter='Critical';navigate(checkPage);return;
    }
    if(!dirty()&&meta.editing&&retryable)return run('review',{retry:true});
    if(!dirty()&&meta.editing&&findings.length&&!outdated){filter='Critical';navigate(checkPage);return;}
    if(!dirty()&&((!meta.editing&&meta.version!==meta.live)||passed)){
      await api(path+'/publish',{version:meta.version,revision:meta.revision});return refresh({version:meta.version,page});
    }
    await run('review');
  },'primary');
  function source(){
    if(meta.editing)return {version:meta.version};
    if(meta.draft&&!confirm('Replace the existing draft with a copy of version '+meta.version+'?'))return;
    return {version:meta.version,replace:!!meta.draft};
  }
  async function persist(){
    const base=source();if(!base)return false;
    await api(editor+'/check-edits',{...draft,...base,anchors:Object.fromEntries(anchors)});
    baseline=JSON.stringify(draft);return true;
  }
  let busy=false;
  async function run(action,options={}){
    if(busy||saveJob||revisionJob)return;
    const editing=dirty();
    const base=editing?{}:source();if(!base)return;
    busy=true;controls();article.inert=true;
    let submitted=false,result;
    try{
      if(editing&&!await persist())return;
      submitted=true;
      const data=await api(path+'/'+action,{...base,...options});
      result=await poll(data.id,msg=>{primary.textContent=action==='review'?'Reviewing…':'Working…';progress(status,msg);});
    }finally{
      busy=false;progress(status,'');article.inert=false;controls();if(active()&&submitted)
        await refresh(result?.detail?{page,outcome:result.detail}:page);
    }
  }
  function checkSummary(c){
    return (c.progress??(c.staged?'Awaiting verification':c.status))+(c.findings.length?' · '+counts(c.findings):'')+
      (c.shared?.length?' · Shared with '+c.shared.join(', '):'');
  }
  const summary=el('div',undefined,'checks-summary');
  function showSummary(){
    summary.replaceChildren();
    for(const c of meta.checks){
      if(staged&&c.stage==='exercises'&&!meta.textApproved)continue;
      const row=el('div',c.label,c.staged||c.progress?'outdated':c.status.toLowerCase());
      row.append(el('strong',checkSummary(c)));summary.append(row);
    }
  }
  showSummary();
  const wrap=el('div',undefined,'review-action');
  wrap.append(primary);if(meta.editing)wrap.append(summary);
  actions.append(versionPicker,status,cancel,save,wrap);
  if(!meta.editing&&meta.live!==meta.version)actions.append(button('Review as draft',()=>run('review')));
  if(meta.editing&&meta.live)actions.append(button('Discard draft',async()=>{
    if(confirm('Discard this draft and all its edits?')){await api(path+'/discard',{version:meta.version});await refresh(-1);}
  }));
  const fixAll=button(staged?'Fix text':'Fix all critical',()=>run('fix'));
  const showWarnings=button('',()=>{filter='Warnings';selectedStage=meta.checks.find(c=>c.findings.some(f=>f.severity==='warning'))?.stage;navigate(checkPage);});
  function findingActions(){
    fixAll.remove();showWarnings.remove();
    if(!meta.editing)return;
    if(findings.some(f=>!f.stale)&&(!staged||!meta.textApproved))actions.append(fixAll);
    if(warnings.length){
      showWarnings.textContent=warnings.length+' warning'+(warnings.length===1?'':'s');
      actions.append(showWarnings);
    }
  }
  findingActions();
  if(meta.editing&&meta.canUndo)actions.append(button('Undo fix',()=>decision('undo')));
  async function decision(action,key){
    if(busy||saveJob)return;
    if(dirty()){status.textContent='Save edits before changing review decisions.';return;}
    busy=true;controls();article.inert=true;
    try{
      await api(path+'/'+action,{version:meta.version,revision:meta.revision,key});
      await refresh(page);
    }finally{busy=false;controls();article.inert=false;}
  }
  function finding(f){
    const card=el('section',undefined,'editor-comment');
    card.dataset.severity=f.severity??'critical';
    card.append(el('strong',(f.severity==='warning'?'Warning':'Critical')+' · '+f.label+(f.stale?' · Awaiting verification':'')),el('p',f.problem));
    if(f.impact)card.append(el('p',f.impact));
    if(f.fix)card.append(el('p',f.fix));
    if(f.reports?.length>1){
      const reports=el('details');reports.append(el('summary',f.reports.length+' reports'));
      for(const report of f.reports)reports.append(el('blockquote',report));
      card.append(reports);
    }else if(f.evidence)card.append(el('blockquote',f.evidence));
    if(f.history?.length){
      const history=el('details');history.append(el('summary','Correction history'));
      for(const entry of f.history)history.append(el('p',entry));
      card.append(history);
    }
    if(f.rule&&!f.stale){
      const ignore=button('Ignore',()=>decision('ignore',f.rule.key));
      ignore.title='Ignore this issue throughout this story and future drafts';
      card.append(ignore);
    }
    if(f.round){
      if(page!==checkPage+f.round)card.append(button('Word practice '+f.round,()=>navigate(checkPage+f.round)));
      return card;
    }
    const p=chapters[f.chapter]?.paragraphs[f.paragraph];
    if(f.replacement&&p&&!locked()){
      card.append(el('p',f.replacement));
      if(!f.stale&&p.text===joined(story.chapters[f.chapter].paragraphs[f.paragraph]))
        card.append(button('Accept suggestion',()=>{updateText(f.chapter,f.paragraph,f.replacement);draw();}));
    }
    if(chapters[f.chapter]&&page!==f.chapter)card.append(button('Chapter '+(f.chapter+1),()=>{
      navigate(f.chapter);
      const target=article.querySelector(f.question!=null?'[data-question="'+f.question+'"]':'[data-p="'+f.paragraph+'"]');
      if(target){const details=target.closest('details');if(details)details.open=true;target.scrollIntoView({block:'center'});}
    }));
    if(!locked()&&p&&page===f.chapter)card.append(button('Request another revision',()=>{
      openReport=null;selection={chapter:page,first:f.paragraph,last:f.paragraph,start:0,end:p.text.length};draw();
      article.querySelector('.revision-instructions')?.focus();
    }));
    return card;
  }
  function stageTabs(){
    const current=currentStage(),key=selectedStage??current;
    const tabs=el('div',undefined,'review-stages');
    tabs.setAttribute('role','tablist');
    tabs.setAttribute('aria-label','Review stages');
    const activeIndex=stages.findIndex(([id])=>id===current);
    stages.forEach(([id,label],i)=>{
      const done=i<activeIndex||passed;
      const select=()=>{
        selectedStage=id;filter='Critical';draw();
        article.querySelector('[aria-selected="true"]')?.focus();
      };
      const tab=button('',select);
      tab.append(el('strong',(done?'✓ ':i+1+' · ')+label),el('small',done?'Complete':i===activeIndex?'Current':'Waiting'));
      tab.id='stage-'+id;
      tab.setAttribute('role','tab');
      tab.setAttribute('aria-selected',String(id===key));
      tab.setAttribute('aria-controls','stage-panel');
      tab.tabIndex=id===key?0:-1;
      tab.dataset.done=String(done);
      tab.onkeydown=e=>{
        const next={ArrowLeft:(i+3)%4,ArrowRight:(i+1)%4,Home:0,End:3}[e.key];
        if(next===undefined)return;
        e.preventDefault();tabs.children[next].click();
      };
      tabs.append(tab);
    });
    const panel=el('div',undefined,'stage-panel');
    panel.id='stage-panel';panel.setAttribute('role','tabpanel');
    panel.setAttribute('aria-labelledby','stage-'+key);
    article.append(tabs,panel);
    if(dirty())panel.append(el('p','Stages reflect the saved draft. Review your edits to update them.'));
    if(key==='text')panel.append(el('p','Check length, vocabulary, meanings and translations in each chapter. Existing exercises are set aside.'));
    if(key==='coherence')panel.append(el('p','Read across chapters for consistency in the characters, events and ending.'));
    if(key==='final'){
      panel.append(el('p',passed?'All checks passed. Publish when you’re ready.':'Complete all stages and required artwork before publication.'));
      for(const [id,label] of stages.slice(0,3))panel.append(el('p',(stagePassed(id)?'✓ ':'○ ')+label));
    }
    if(key==='exercises'){
      const cards=exerciseCount.filter(q=>q.reviewRound).length;
      if(exerciseCount.length)panel.append(el('p','Found '+(exerciseCount.length-cards)+' comprehension questions and '+cards+' word practice cards.'));
      if(!canExercise()){
        panel.append(el('p','Approve chapter text and cohesion first. Your existing exercises will stay intact.'));
        return;
      }
      panel.append(el('p','Text locked. Exercise generation preserves the approved reading.'));
      const choices=el('div',undefined,'editor-paragraph-tools');
      if(exerciseCount.length)choices.append(button('Keep and verify',()=>exerciseReview('keep'),'primary'));
      choices.append(button(exerciseCount.length?'Regenerate all':'Generate exercises',()=>exerciseReview('fresh')));
      panel.append(choices);
    }
    if(key==='coherence'&&!stagePassed('text')){
      panel.append(el('p','Cohesion runs once every chapter passes.'));return;
    }
    return panel;
  }
  function showChecks(){
    article.append(el('h1','Checks'));
    const panel=staged?stageTabs():article;
    if(!panel)return;
    const checks=meta.checks.filter(c=>!staged||c.stage===(selectedStage??currentStage()));
    const visible=items=>items.filter(f=>checks.some(c=>c.label===f.label));
    const critical=visible(findings),optional=visible(warnings);
    if(meta.editing){
      const tabs=el('div',undefined,'editor-paragraph-tools');
      for(const name of ['Critical','Warnings','Resolved','Ignored']){
        const label=name==='Critical'?name+' ('+critical.length+')':name==='Warnings'?name+' ('+optional.length+')':name;
        const b=button(label,()=>{filter=name;draw();});
        b.setAttribute('aria-pressed',String(filter===name));b.disabled=filter===name;tabs.append(b);
      }
      panel.append(tabs);
      if(filter==='Warnings'){
        panel.append(el('p',optional.length?'Warnings are optional and do not prevent publication.':'No warnings.'));
        for(const f of optional)panel.append(finding(f));
        return;
      }
      if(filter==='Ignored'){
        for(const rule of meta.exceptions??[]){
          const card=el('section',undefined,'editor-comment');
          card.append(el('strong',rule.category+' · '+rule.subject),el('p',rule.problem),button('Revoke',()=>decision('revoke',rule.key)));
          panel.append(card);
        }
        if(!meta.exceptions?.length)panel.append(el('p','No story exceptions.'));
        return;
      }
      if(filter==='Resolved'){
        const history=checks.flatMap(c=>(c.resolved??[]).map(f=>({...f,label:c.label})));
        for(const item of history){
          const card=el('section',undefined,'editor-comment');
          card.append(el('strong',item.label+(item.pending?' · Awaiting verification':'')),el('p',item.problem));
          for(const event of item.history??[])card.append(el('small',event));
          panel.append(card);
        }
        if(!history.length)panel.append(el('p','No resolved findings yet.'));
        return;
      }
    }
    if(!meta.editing)article.append(el('p','This version was approved for publication. Review a draft to run current checks.'));
    if(!staged&&dirty())article.append(el('p','Results apply to the saved draft. Review to include your edits.'));
    for(const c of checks){
      const section=el('section',undefined,'review-check'),details=el('details');
      section.dataset.state=c.staged||c.progress?'Outdated':c.status;
      section.append(el('h3',(c.staged||c.progress?'○ ':c.status==='Passed'?'✓ ':c.status==='Failed'?'✕ ':'○ ')+c.label+' · '+checkSummary(c)));
      details.append(el('summary','Instructions and attempts'),el('p',c.instruction));
      c.attempts.forEach((v,i)=>details.append(el('p','Attempt '+(i+1)+' · '+v)));
      section.append(details);
      if(c.error)section.append(el('p',c.error));
      if(c.hash&&(!staged||c.key!=='coherence'||stagePassed('text')))section.append(button('Run again',()=>run('review',{only:c.key})));
      if(c.key==='questions'){
        for(const chapter of new Set(c.findings.map(f=>f.chapter)))section.append(button('Regenerate chapter '+(chapter+1)+' questions',()=>run('regenerate-questions',{chapter})));
      }
      if(c.key.startsWith('cards-'))section.append(button('Open round',()=>navigate(checkPage+Number(c.key.slice(6)))));
      if(c.key==='translations'&&c.findings.length)section.append(button('Fix all critical',()=>run('fix')));
      if(c.key==='art')section.append(button('Generate covers',()=>run('regenerate-artwork')));
      for(const f of findings.filter(f=>f.label===c.label))section.append(finding(f));
      panel.append(section);
    }
  }
  function editQuestion(q,k){
    const key=page+'-'+k,box=el('section',undefined,'review-check');
    box.dataset.question=k;
    if(q.reviewRound){box.append(el('p',questionText(q)));return box;}
    const current=draft.questions[key]??structuredClone(q);
    const changed=()=>{draft.questions[key]=current;markDirty();};
    box.append(el('h3','Question '+(k+1)));
    [current.prompt,...current.choices].forEach((part,index)=>{
      for(const lang of ['zh','en']){
        const label=(index?'Option '+index:'Prompt')+' · '+lang;
        box.append(field(label,editable(label,part[lang]??'',v=>{part[lang]=v;changed();})));
      }
    });
    const correct=el('select'),evidence=el('select');
    current.choices.forEach((_,i)=>{const o=el('option','Option '+(i+1));o.value=i;correct.append(o);});
    correct.value=current.correct;correct.onchange=()=>{current.correct=Number(correct.value);changed();};
    story.chapters[page].paragraphs.forEach((p,j)=>p.forEach((t,i)=>{
      if(!t.entry&&!(j===current.paragraph&&i===current.token))return;
      const o=el('option',(j+1)+' · '+t.text+' ('+(i+1)+')');o.value=j+':'+i;evidence.append(o);
    }));
    evidence.value=current.paragraph+':'+current.token;
    evidence.onchange=()=>{[current.paragraph,current.token]=evidence.value.split(':').map(Number);changed();};
    box.append(field('Answer',correct),field('Evidence',evidence),button('Verify question',()=>run('review',{only:'answers-'+page,question:k})),button('Regenerate question',()=>run('regenerate-questions',{chapter:page,question:k})));
    for(const f of findings.filter(f=>!f.round&&f.chapter===page&&f.question===k))box.append(finding(f));
    return box;
  }
  header.append(link('← Stories','stories'),actions);
  const grid=el('div',undefined,'reader-grid story-editor'),nav=el('aside',undefined,'chapter-list'),article=el('article',undefined,'reader-center');
  grid.append(nav,article);main.replaceChildren(header,grid);
  function controls(){
    const dirty=JSON.stringify(draft)!==baseline;
    primary.disabled=busy||!!saveJob;
    primary.title=!dirty&&retryable?'Retry all outstanding AI checks. Passed checks are reused.':meta.editing&&(dirty||outdated)?'Review changed or incomplete checks and reuse current results.':'';
    primary.textContent=busy?'Working…':dirty?'Review':!meta.editing?(meta.version===meta.live?'Review as draft':'Publish'):passed?'Publish':staged&&meta.textApproved?(currentStage()==='final'?'View final checks':'Review exercises'):retryable?'Retry review':outdated?'Review':findings.length+' critical';
    versionPicker.disabled=busy||!!saveJob;
    save.disabled=!dirty||busy||!!saveJob;cancel.disabled=!dirty&&!revisionJob&&!proposals.length&&!saveJob;
  }
  function markDirty(){controls();chapterMarks();}
  function editable(label,value,oninput,multiline=false){
    const node=el(multiline?'textarea':'input');node.value=value;node.setAttribute('aria-label',label);
    node.oninput=()=>{oninput(node.value);markDirty();};return node;
  }
  function navigate(to){page=to;selection=null;openReport=null;draw();}
  function chapterMarks(){
    const saved=dirty()?JSON.parse(baseline):null;
    for(const b of nav.querySelectorAll('[data-chapter-index]')){
      const i=Number(b.dataset.chapterIndex);
      const changed=saved&&(saved.plan!==draft.plan||JSON.stringify(saved.focus)!==JSON.stringify(draft.focus)||
        JSON.stringify(saved.chapters[i])!==JSON.stringify(chapters[i])||
        Object.keys(draft.questions).some(k=>k.startsWith(i+'-')&&JSON.stringify(saved.questions[k])!==JSON.stringify(draft.questions[k])));
      const checks=(staged?['language-'+i]:['language-'+i,'answers-'+i]).map(key=>meta.checks.find(c=>c.key===key));
      const complete=!changed&&checks.every(c=>c?.status==='Passed'&&!c.progress&&!c.staged)&&
        !findings.some(f=>!f.round&&f.chapter===i&&(!staged||f.question==null));
      b.classList.toggle('chapter-passed',complete);
      if(complete)b.setAttribute('aria-label',chapters[i].title+' · Chapter checks passed');
      else b.removeAttribute('aria-label');
    }
  }
  function navigation(){
    const list=el('ol');
    ['Introduction',...chapters.map(c=>c.title),'Activity','Plan','Checks'+(findings.length?' ('+findings.length+')':'')].forEach((label,i)=>{
      const item=el('li'),b=button(label,()=>navigate(i-1));
      if(chapters[i-1])b.dataset.chapterIndex=i-1;
      if(page===i-1)b.setAttribute('aria-current','page');
      item.append(b);list.append(item);
      for(const r of rounds.filter(r=>r.chapter===i-1)){
        const li=el('li'),practice=button('Word practice '+r.round,()=>navigate(r.index));
        if(page===r.index)practice.setAttribute('aria-current','page');
        li.append(practice);list.append(li);
      }
    });
    nav.replaceChildren(el('h2','Contents'),list);chapterMarks();
  }
  function updateText(chapter,index,text,hint){
    const p=chapters[chapter].paragraphs[index],old=p.text;
    if(old===text)return;
    let left=0,right=0;
    while(left<old.length&&left<text.length&&old[left]===text[left])left++;
    while(right<old.length-left&&right<text.length-left&&old[old.length-right-1]===text[text.length-right-1])right++;
    // The browser knows which occurrence was typed over, even when two words are identical.
    if(hint && old.slice(0,hint.start)===text.slice(0,hint.start) && text.endsWith(old.slice(hint.end)) &&
        text.length>=hint.start+old.length-hint.end){left=hint.start;right=old.length-hint.end;}
    const previousEnd=old.length-right,newEnd=text.length-right;
    for(const task of [...proposals,...(revisionJob?[revisionJob]:[])]){
      const a=task.live;
      if(a.chapter!==chapter||index<a.first||index>a.last)continue;
      if(index===a.first)a.start=a.start<=left?a.start:a.start>=previousEnd?a.start+newEnd-previousEnd:left;
      if(index===a.last)a.end=a.end<left?a.end:a.end>=previousEnd?a.end+newEnd-previousEnd:newEnd;
    }
    for(const [key,a] of anchors){
      if(!a||a.chapter!==chapter||index<a.first||index>a.last)continue;
      const start=index===a.first?a.start:0,end=index===a.last?a.end:old.length;
      if(old.length-right<=start){
        const delta=text.length-old.length;
        anchors.set(key,{...a,start:a.start+(index===a.first?delta:0),end:a.end+(index===a.last?delta:0)});
      }else if(left<end)anchors.set(key,null);
    }
    p.text=text;p.translate=true;delete p.senses;
    delete draft.review['chapter-'+chapter];
    story.chapters.forEach((c,i)=>(c.questions??[]).forEach((q,k)=>{
      if(q.reviewRound&&(q.sourceChapter??i)===chapter&&q.paragraph===index)delete draft.review['card-'+i+'-'+k];
    }));
    markDirty();
  }
  function feedbackCard(r){
    const box=el('section',undefined,'editor-comment'),resolved=draft.resolutions[r.id]??r.resolved;
    const version=r.context?.version??1;
    const original={...r.context};delete original.editorAnchor;
    const sourcePage=initialAnchor(original,chapters)?.chapter??(Number(/^Chapter (\d+)/.exec(original.chapter)?.[1])||chapters.length+1)-1;
    if(meta.versions.includes(version))box.append(button('Version '+version,()=>choose(version,sourcePage)));
    if(r.context?.quote)box.append(el('blockquote',r.context.quote));
    box.append(el('p',r.message),button(resolved?'Reopen':'Resolve',()=>{
      if(!resolved===r.resolved)delete draft.resolutions[r.id];else draft.resolutions[r.id]=!resolved;
      draw();
    }));
    const anchor=anchors.get(r.id);
    if(anchor)box.append(button(page===chapters.length?'Go to passage':'Request changes',()=>{
      const request=page!==chapters.length;
      page=anchor.chapter;selection=request?{...anchor}:null;openReport=r.id;draw();
      article.querySelector('[data-p="'+anchor.first+'"]')?.scrollIntoView({block:'center'});
      if(request)article.querySelector('.revision-instructions')?.focus();
    }));
    return box;
  }
  function activity(){
    article.append(el('h1','Activity'),el('h2','Reading activity'),el('small','Since '+new Date(stats.since).toLocaleDateString()));
    for(const [key,label] of [['guest','Guests (distinct IPs)'],['account','Signed-in learners']]){
      const group=stats.stories[id]?.[key]??{};
      article.append(el('h3',label),el('p',[(group.opened??0)+' opened',(group.started??0)+' started',(group.answered??0)+' answered a question',
        ((group.started??0)-(group.finished??0))+' started, unfinished',finishRate(group),'Lifetime votes: 👍 '+(group.up??0)+' · 👎 '+(group.down??0)].join(' · ')));
    }
    article.append(el('h2','Story feedback'));
    if(!feedback.length)article.append(el('p','No feedback yet.'));
    const filter=el('select'),reports=el('div');filter.append(el('option','All versions'));
    for(const n of meta.versions){const o=el('option','Version '+n);o.value=n;filter.append(o);}
    filter.onchange=()=>reports.replaceChildren(...feedback.filter(r=>!filter.selectedIndex||(r.context?.version??1)===Number(filter.value)).map(feedbackCard));
    filter.onchange();article.append(filter,reports);
  }
  async function poll(job,notify){
    const generation=epoch;
    let snapshot='',finished=-1;
    while(active()&&generation===epoch){
      const state=await api(editor+'/jobs/'+job);
      if(!active()||generation!==epoch)return;
      if(state.stage==='failed'||state.stage==='deleted')throw Error(state.error||'Story no longer available.');
      if(state.stage==='completed'||state.stage==='published')return state;
      const children=state.children??[];
      const done=children.filter(c=>['completed','failed'].includes(c.stage)).length;
      if(children.length&&snapshot!==JSON.stringify(children)){
        snapshot=JSON.stringify(children);
        if(finished!==done){
          const current=await api(editor);
          if(!active()||generation!==epoch)return;
          meta.checks=current.checks;meta.textApproved=current.textApproved;finished=done;
        }
        for(const c of meta.checks){
          const child=children.find(item=>item.key===c.key);
          c.progress=({waiting:'Queued',checking:'Checking',editorial:'Editorial review'})[child?.stage];
        }
        collectFindings();showSummary();navigation();
        if(page===checkPage||chapters[page]||page>checkPage)draw();
      }
      notify(children.length?done+' of '+children.length+' checks complete':[state.stage,state.detail].filter(Boolean).join(' · '));
      await wait(700);
    }
  }
  function progress(node,message){
    node.textContent=message??'';node.classList.toggle('editor-working',!!message);
  }
  async function loadCover(img){
    const response=await fetch('/api/'+path+'/art/image?version='+meta.version,{headers:{Authorization:'Bearer '+sessionStorage.getItem(tokenKey)}});
    if(!response.ok||!img.isConnected)return;
    const url=URL.createObjectURL(await response.blob());img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;
  }
  function introduction(){
    article.append(el('small','Introduction'),editable('Story title',draft.title,v=>draft.title=v));
    if(story.cover){
      const img=el('img',undefined,'editor-cover');img.alt='Story cover';article.append(img);void loadCover(img).catch(()=>{});
    }
    article.append(field('Teaser',editable('Teaser',draft.teaser,v=>draft.teaser=v,true)));
    const artButton=button('Regenerate artwork',async()=>{
      await run('regenerate-artwork');
    },'cover-action');
    article.append(artButton);
    if(story.cover){
      const art=el('details');art.dataset.artwork='';art.append(el('summary','Cover artwork'),el('p',story.cover.prompt),upload('Import cover',path+'/art/image'));
      if(story.cover.reference!==false)art.append(button('Download reference portrait',async()=>{
        const response=await fetch('/api/cast/baobao/portrait',{headers:{Authorization:'Bearer '+sessionStorage.getItem(tokenKey)}});
        if(!response.ok)throw Error('Portrait unavailable.');
        const url=URL.createObjectURL(await response.blob()),a=el('a');a.href=url;a.download='baobao';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }));
      article.append(art);api(path+'/art/status').then(state=>{
        if(!art.isConnected)return;
        art.append(el('p',state.error??state.darkError??state.status));
        if(state.darkError)art.append(button('Retry dark cover',()=>api(path+'/art/retry-dark',{})));
      }).catch(()=>{});
    }
    const focus=el('div',undefined,'editor-focus'),picker=el('select');picker.setAttribute('aria-label','Add a focus character');
    picker.append(el('option','Add a focus character…'));
    for(const c of draft.focus)focus.append(button(c+' ×',()=>{draft.focus=draft.focus.filter(f=>f!==c);draw();}));
    const added=new Set(draft.focus);
    words.forEach((list,i)=>list.forEach(w=>{for(const c of w){
      if(added.has(c)||!/^\p{Script=Han}$/u.test(c))continue;
      added.add(c);const o=el('option',c+' · '+w+' · Chapter '+(i+1));o.value=c;picker.append(o);
    }}));
    picker.onchange=()=>{if(picker.selectedIndex){draft.focus.push(picker.value);draw();}};
    article.append(el('h2','Character focus'),focus,picker);
  }
  function renderMarks(node,j){
    const text=chapters[page].paragraphs[j].text,ranges=[];
    for(const r of feedback){
      const a=anchors.get(r.id);
      if(!a||a.chapter!==page||j<a.first||j>a.last||(draft.resolutions[r.id]??r.resolved))continue;
      ranges.push({start:j===a.first?a.start:0,end:j===a.last?a.end:text.length,id:r.id});
    }
    const points=[...new Set([0,text.length,...ranges.flatMap(r=>[r.start,r.end])])].sort((a,b)=>a-b);
    node.replaceChildren();
    for(let i=1;i<points.length;i++){
      const part=text.slice(points[i-1],points[i]),matches=ranges.filter(r=>r.start<=points[i-1]&&r.end>=points[i]);
      if(!matches.length){node.append(part);continue;}
      const mark=el('mark',part);mark.onclick=()=>{
        if(!window.getSelection()?.isCollapsed)return;
        const panel=article.querySelector('.passage-comments');panel.replaceChildren(...matches.map(m=>feedbackCard(feedback.find(r=>r.id===m.id))));
      };node.append(mark);
    }
  }
  function selectedRange(){
    const sel=getSelection();if(!sel?.rangeCount||sel.isCollapsed)return;
    const r=sel.getRangeAt(0);
    function point(node,offset){
      const p=(node.nodeType===1?node:node.parentElement)?.closest('[data-p]');
      if(!p||!article.contains(p))return;
      const prefix=document.createRange();prefix.selectNodeContents(p);prefix.setEnd(node,offset);
      return {p:Number(p.dataset.p),offset:prefix.toString().length};
    }
    const a=point(r.startContainer,r.startOffset),b=point(r.endContainer,r.endOffset);
    if(a&&b)return {chapter:page,first:a.p,last:b.p,start:a.offset,end:b.offset};
  }
  function revisionPanel(s){
    const panel=el('section',undefined,'revision-panel'),instructions=el('textarea',undefined,'revision-instructions');
    const comments=passageComments(s,allFindings,feedback,anchors,draft.resolutions);
    if(comments.length){
      const details=el('details'),list=el('ul');
      details.append(el('summary',comments.length+(comments.length===1?' comment included':' comments included')));
      for(const comment of comments)list.append(el('li',comment.source+' · '+comment.problem));
      details.append(list);panel.append(details);
    }
    instructions.setAttribute('aria-label','Revision instructions');
    instructions.placeholder=comments.length?'Additional instructions (optional)':'Describe the change you want';
    instructions.maxLength=4000;
    const send=button('Send revision request',async()=>{
      if((!comments.length&&!instructions.value.trim())||revisionJob)return;
      const source=chapters[s.chapter].paragraphs.slice(s.first,s.last+1).map(p=>p.text);
      const live={...s};
      revisionJob={...s,live,message:'Queued'};selection=null;draw();
      try{
        const {id:job}=await api(editor+'/revise-passage',{...draft,version:meta.version,selection:s,comments,instructions:instructions.value.trim()});
        const state=await poll(job,msg=>{
          revisionJob.message=msg;const node=article.querySelector('.revision-progress');if(node)progress(node,msg);
        });
        if(state)proposals.push({...state.result,s,live,source,comments});
      }finally{
        revisionJob=null;
        if(active()){
          article.querySelector('.revision-progress')?.remove();
          for(const action of article.querySelectorAll('.request-revision'))action.disabled=false;
          const item=proposals.find(p=>p.s===s);
          if(item&&page===s.chapter)article.querySelector('[data-p="'+s.first+'"]')?.parentElement.append(proposalCard(item));
          controls();
        }
      }
    });
    instructions.oninput=()=>{send.disabled=!comments.length&&!instructions.value.trim();};
    instructions.oninput();
    panel.append(el('blockquote',chapters[s.chapter].paragraphs.slice(s.first,s.last+1).map((p,i)=>p.text.slice(i===0?s.start:0,i===s.last-s.first?s.end:undefined)).join('\n')),instructions,send,button('Dismiss',()=>{selection=null;draw();}));return panel;
  }
  function stageResolutions(comments,changed){
    const ids=new Set(comments.filter(c=>c.findingId&&changed.has(c.paragraph)).map(c=>c.findingId));
    if(!ids.size)return;
    for(const c of meta.checks){
      const accepted=c.findings.filter(f=>ids.has(f.findingId));
      if(!accepted.length)continue;
      c.findings=c.findings.filter(f=>!ids.has(f.findingId));
      c.staged=true;
      for(const f of accepted){
        draft.acceptedFindings.push(f.findingId);
        (c.resolved??=[]).push({...f,pending:true,history:[...f.history??[],'Accepted passage revision.']});
      }
    }
    collectFindings();showSummary();findingActions();
    status.textContent='Resolved · Awaiting verification';
  }
  function proposalCard(item){
    const {s,live,source,replacements,translations}=item;
    const box=el('section',undefined,'revision-panel');
    const merged=()=>chapters[s.chapter].paragraphs.slice(s.first,s.last+1).map(({text},i)=>
      (i===0?text.slice(0,live.start):'')+replacements[i]+(i===source.length-1?text.slice(live.end):''));
    const expected=source.map((text,i)=>(i===0?text.slice(0,s.start):'')+replacements[i]+(i===source.length-1?text.slice(s.end):''));
    const current=el('p',chapters[s.chapter].paragraphs.slice(s.first,s.last+1).map(p=>p.text).join('\n'));
    current.dataset.compare=s.first+'-'+s.last;
    const proposed=el('p',merged().join('\n'));
    current.updateComparison=()=>{proposed.textContent=merged().join('\n');};
    box.append(el('h3','Passage revision'),el('small','Current wording'),current,el('small','Proposed paragraphs'),proposed,el('p',translations.join('\n')));
    for(const change of item.senses??[])box.append(el('p',change.word+' · '+change.before+' → '+change.meaning));
    function remove(){proposals.splice(proposals.indexOf(item),1);draw();}
    box.append(button('Accept',()=>{
      const changed=new Set();
      merged().forEach((value,i)=>{
        const j=s.first+i,p=chapters[s.chapter].paragraphs[j];
        const before=JSON.stringify([p.text,p.english,p.senses]);
        updateText(s.chapter,j,value);
        Object.assign(p,{english:translations[i],translate:value!==expected[i]});
        if(value!==expected[i])return;
        for(const change of item.senses??[]){
          if(change.paragraph===j)(p.senses??={})[change.token]=change.sense;
        }
        if(before!==JSON.stringify([p.text,p.english,p.senses]))changed.add(j);
      });
      stageResolutions(item.comments,changed);
      remove();
    }),button('Dismiss',remove));return box;
  }
  function practice({chapter,round}){
    article.append(el('h1','Word practice '+round),
      button('Verify round',()=>run('review',{only:'practice-'+round})),
      button('Regenerate round',()=>run('regenerate-practice',{round})));
    const cards=story.chapters[chapter].questions;
    cards.forEach((q,question)=>{
      if(q.reviewRound!==round)return;
      const box=el('section',undefined,'review-check'),source=q.sourceChapter??chapter;
      box.append(el('h3',q.word),el('p',questionText(q)),button('Chapter '+(source+1)+' · Paragraph '+(q.paragraph+1),()=>{
        navigate(source);article.querySelector('[data-p="'+q.paragraph+'"]')?.scrollIntoView({block:'center'});
      }));
      const select=el('select');
      for(const word of meta.practiceOptions?.[chapter]??[]){
        if(cards.some(c=>c.reviewRound===round&&c.word===word))continue;
        const option=el('option',word);option.value=word;select.append(option);
      }
      if(select.children.length)box.append(field('Replacement word',select),
        button('Replace',()=>run('regenerate-practice',{round,question,word:select.value})),
        button('Choose automatically',()=>run('regenerate-practice',{round,question})));
      else box.append(el('p','No other eligible words yet.'));
      for(const f of findings.filter(f=>f.round===round&&f.question===question))box.append(finding(f));
      article.append(box);
    });
    warningList(warnings.filter(f=>f.round===round));
    for(const f of findings.filter(f=>f.round===round&&f.question==null))article.append(finding(f));
  }
  function chapter(){
    const c=chapters[page],source=story.chapters[page],pane=el('div',undefined,'editor-passages');
    article.append(el('small','Chapter '+(page+1)),editable('Chapter title',c.title,v=>{c.title=v;navigation();}));
    const local=allFindings.filter(f=>!f.round&&f.chapter===page);
    if(meta.editing)article.append(el('p',counts(local)));
    article.append(button('Verify chapter',()=>run('review',{chapter:page})));
    if(local.some(f=>f.severity!=='warning'))article.append(button('Fix chapter',()=>run('fix',{chapter:page})));
    if(meta.editing&&!locked())article.append(button('Improve writing',()=>run('improve',{chapter:page})));
    warningList(local.filter(f=>f.severity==='warning'));
    if(source.situation)article.append(el('p',source.situation));
    if(source.paper){pane.classList.add('chapter-text','scenario-paper');pane.dataset.layout=source.paper.layout??'note';}
    if(source.speakers)pane.classList.add('editor-dialogue');
    c.paragraphs.forEach((p,j)=>{
      const block=el('section',undefined,'editor-paragraph'),node=el('div',undefined,'chapter-text editor-prose');
      node.contentEditable=locked()?'false':'plaintext-only';node.dataset.p=j;node.lang='zh-Hans';node.setAttribute('role','textbox');node.setAttribute('aria-label','Chinese paragraph '+(j+1));
      if(source.speakers){block.dataset.speaker=source.speakers[j];block.append(el('small',source.names?.[source.speakers[j]]??'Speaker'));}
      if(source.sections)block.dataset.section=source.sections[j];
      renderMarks(node,j);
      let hint;
      node.onbeforeinput=e=>{
        if(e.inputType==='insertParagraph'||e.inputType==='insertLineBreak'){e.preventDefault();return;}
        const range=e.getTargetRanges?.()[0];hint=null;
        if(range){
          const prefix=document.createRange();prefix.selectNodeContents(node);prefix.setEnd(range.startContainer,range.startOffset);
          const start=prefix.toString().length;prefix.setEnd(range.endContainer,range.endOffset);
          hint={start,end:prefix.toString().length};
        }
      };
      node.onpaste=e=>{
        const text=e.clipboardData?.getData('text/plain');
        if(text&&/[\r\n]/.test(text)){e.preventDefault();document.execCommand('insertText',false,text.replace(/[\r\n]+/g,' '));}
      };
      node.oninput=()=>{
        updateText(page,j,node.textContent,hint);hint=null;
        for(const current of article.querySelectorAll('[data-compare]')){
          const [first,last]=current.dataset.compare.split('-').map(Number);
          if(j>=first&&j<=last){current.textContent=c.paragraphs.slice(first,last+1).map(p=>p.text).join('\n');current.updateComparison();}
        }
      };
      node.onblur=()=>{if(node.isConnected)renderMarks(node,j);};
      const tools=el('div',undefined,'editor-paragraph-tools'),english=el('details'),revise=button('Request changes',()=>{
        const s=selectedRange()??selection;
        selection=s&&s.chapter===page&&s.first<=j&&s.last>=j?s:{chapter:page,first:j,last:j,start:0,end:p.text.length};
        openReport=null;draw();article.querySelector('.revision-instructions')?.focus();
      });
      revise.className='request-revision';revise.disabled=!!revisionJob;
      revise.onpointerdown=e=>{selection=selectedRange();e.preventDefault();};
      english.append(el('summary','English translation'),editable('English paragraph '+(j+1),p.english,v=>{p.english=v;p.translate=false;},true));
      tools.append(english,revise);
      if(findings.some(f=>!f.round&&f.chapter===page&&f.paragraph===j&&f.question==null))
        tools.append(button('Fix paragraph',()=>run('fix',{chapter:page,paragraph:j})));
      block.append(node,tools);
      if(revisionJob?.chapter===page&&revisionJob.first===j){const line=el('span',undefined,'revision-progress');progress(line,revisionJob.message);block.append(line);}
      if(selection?.chapter===page&&selection.first===j)block.append(revisionPanel(selection));
      for(const proposal of proposals.filter(item=>item.s.chapter===page&&item.s.first===j))block.append(proposalCard(proposal));
      for(const f of findings.filter(f=>!f.round&&f.chapter===page&&f.paragraph===j&&f.question==null))block.append(finding(f));
      pane.append(block);
    });
    const comments=el('div',undefined,'passage-comments');
    if(openReport&&!selection){const report=feedback.find(f=>f.id===openReport);if(report)comments.append(feedbackCard(report));}
    article.append(pane,comments);
    if(!canExercise()){article.append(el('p','Questions are available after text approval.'));return;}
    const questionActions=el('div',undefined,'editor-paragraph-tools');
    questionActions.dataset.exercise='';
    article.append(el('h2','Comprehension questions'),questionActions);
    questionActions.append(
      button('Verify questions',()=>run('review',{only:'answers-'+page})),
      button('Regenerate questions',()=>run('regenerate-questions',{chapter:page})));
    source.questions?.forEach((q,k)=>{if(!q.reviewRound)article.append(editQuestion(q,k));});
    for(const f of findings.filter(f=>!f.round&&f.chapter===page&&f.paragraph==null&&f.question==null))article.append(finding(f));
  }
  function draw(){
    controls();navigation();article.replaceChildren();article.inert=busy||!!saveJob;
    if(locked()&&(page===-1||chapters[page]||page===chapters.length+1)){
      const unlock=button('Unlock text',()=>{unlocked=true;draw();});
      unlock.dataset.unlock='';
      article.append(el('small','Text approved. Edits will require a new review. '),unlock);
    }
    if(page===-1)introduction();
    else if(page===chapters.length)activity();
    else if(page===checkPage)showChecks();
    else if(page===chapters.length+1){
      const plan=editable('Story plan',draft.plan,v=>draft.plan=v,true);
      plan.rows=18;article.append(el('h1','Plan'),plan);
      const guidance=el('details');guidance.append(el('summary','Generation instructions'),el('p',meta.guidance,'editor-lines'));article.append(guidance);
      if(!meta.plan)article.append(el('p','Review as draft to reconstruct a missing plan from this story.'));
    }else if(page>checkPage&&!canExercise())article.append(el('p','Word practice is available after text approval.'));
    else if(page>checkPage&&rounds.some(r=>r.index===page))practice(rounds.find(r=>r.index===page));
    else if(chapters[page])chapter();
    else return navigate(checkPage);
    if(locked()&&(page===-1||chapters[page]||page===chapters.length+1)){
      for(const field of article.querySelectorAll('input,textarea,select,button,[contenteditable]')){
        if(field.closest('.review-check,[data-exercise],[data-artwork],.cover-action,[data-unlock]'))continue;
        if(field.hasAttribute('contenteditable'))field.contentEditable='false';
        else field.disabled=true;
      }
    }
  }
  async function submit(){
    if(saveJob||busy)return;
    saveJob=true;controls();article.inert=true;
    try{if(await persist()&&active())await refresh(page);}
    finally{saveJob=false;controls();article.inert=false;}
  }
  if(meta.activeJob&&meta.editing){
    busy=true;
    void poll(meta.activeJob,msg=>progress(status,msg)).catch(e=>{status.textContent=e.message;}).finally(()=>{
      if(active())void refresh(page);
    });
  }

  draw();

}
