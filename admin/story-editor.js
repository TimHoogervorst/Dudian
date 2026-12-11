const joined=p=>p.map(t=>t.text).join('');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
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
  const [{story,words,edition,feedback,coverJobId},stats]=await Promise.all([api(editor),api('story-statistics')]);
  if(!active())return;
  const chapters=story.chapters.map(c=>({title:c.title,paragraphs:c.paragraphs.map((p,j)=>({text:joined(p),english:c.translations?.[j]??'',translate:false}))}));
  const draft={edition,title:story.title,teaser:story.cover?.teaser??'',chapters,review:{},resolutions:{},
    focus:[...new Set([...(story.preview?.characters??[]).map(c=>c.text),...story.chapters.flatMap(c=>c.focus??[]).filter(f=>[...f].length===1)])]};
  const anchors=new Map(feedback.map(r=>[r.id,initialAnchor(r.context??{},chapters)]));
  let baseline=JSON.stringify(draft);
  let page=Number.isInteger(initialPage)?initialPage:-1,epoch=0,selection,openReport,coverJob,saveJob,revisionJob,reviewing=false;
  const proposals=[],status=el('span'),save=button('Save',submit,'primary'),cancel=button('Cancel',()=>{epoch++;return refresh(page);});
  status.setAttribute('role','status');
  const actions=el('div',undefined,'editor-actions'),header=el('header',undefined,'editor-bar');
  actions.append(status,cancel,save);header.append(link('← Stories','stories'),actions);
  const grid=el('div',undefined,'reader-grid story-editor'),nav=el('aside',undefined,'chapter-list'),article=el('article',undefined,'reader-center');
  grid.append(nav,article);main.replaceChildren(header,grid);
  function controls(){
    const dirty=JSON.stringify(draft)!==baseline;
    save.disabled=!dirty||!!saveJob;cancel.disabled=!dirty&&!revisionJob&&!proposals.length&&!saveJob;
  }
  function markDirty(){reviewing=false;controls();}
  function editable(label,value,oninput,multiline=false){
    const node=el(multiline?'textarea':'input');node.value=value;node.setAttribute('aria-label',label);
    node.oninput=()=>{oninput(node.value);markDirty();};return node;
  }
  function navigate(to){page=to;selection=null;openReport=null;reviewing=false;draw();}
  function navigation(){
    const list=el('ol');
    ['Introduction',...chapters.map(c=>c.title),'Activity'].forEach((label,i)=>{
      const item=el('li'),b=button(label,()=>navigate(i-1));
      if(page===i-1)b.setAttribute('aria-current','page');
      item.append(b);list.append(item);
    });
    nav.replaceChildren(el('h2','Contents'),list);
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
    p.text=text;p.translate=true;
    delete draft.review['chapter-'+chapter];
    story.chapters.forEach((c,i)=>(c.questions??[]).forEach((q,k)=>{
      if(q.reviewRound&&(q.sourceChapter??i)===chapter&&q.paragraph===index)delete draft.review['card-'+i+'-'+k];
    }));
    markDirty();
  }
  function feedbackCard(r){
    const box=el('section',undefined,'editor-comment'),resolved=draft.resolutions[r.id]??r.resolved;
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
    feedback.forEach(r=>article.append(feedbackCard(r)));
  }
  async function poll(job,notify){
    const generation=epoch;
    while(active()&&generation===epoch){
      const state=await api(editor+'/jobs/'+job);
      if(!active()||generation!==epoch)return;
      if(state.stage==='failed'||state.stage==='deleted')throw Error(state.error||'Story no longer available.');
      if(state.stage==='completed'||state.stage==='published')return state;
      notify([state.stage,state.detail].filter(Boolean).join(' · '));await wait(700);
    }
  }
  function progress(node,message){
    node.textContent=message??'';node.classList.toggle('editor-working',!!message);
  }
  async function loadCover(img){
    const response=await fetch('/api/'+path+'/art/image',{headers:{Authorization:'Bearer '+sessionStorage.getItem(tokenKey)}});
    if(!response.ok||!img.isConnected)return;
    const url=URL.createObjectURL(await response.blob());img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;
  }
  async function watchCover(job){
    try{
      const state=await poll(job,msg=>{
        coverJob=msg;const node=article.querySelector('.cover-progress');if(node)progress(node,msg);
      });
      if(state&&!story.cover){
        const latest=await api(editor),withoutCover={...latest.story};delete withoutCover.cover;
        if(active()&&JSON.stringify(withoutCover)===JSON.stringify(story)&&latest.story.cover){
          const prior=JSON.parse(baseline);
          story.cover=latest.story.cover;
          if(draft.teaser===prior.teaser)draft.teaser=story.cover.teaser;
          prior.teaser=story.cover.teaser;draft.edition=prior.edition=latest.edition;
          baseline=JSON.stringify(prior);
        }
      }
    }finally{
      coverJob=null;
      if(active()&&page===-1){
        const img=article.querySelector('.editor-cover');
        if(!img)draw();
        else{
          void loadCover(img).catch(()=>{});
          const line=article.querySelector('.cover-progress'),action=article.querySelector('.cover-action');
          if(line)progress(line,'');if(action)action.disabled=false;
        }
      }
    }
  }
  function introduction(){
    article.append(el('small','Introduction'),editable('Story title',draft.title,v=>draft.title=v));
    if(story.cover){
      const img=el('img',undefined,'editor-cover');img.alt='Story cover';article.append(img);void loadCover(img).catch(()=>{});
    }
    article.append(field('Teaser',editable('Teaser',draft.teaser,v=>draft.teaser=v,true)));
    const coverStatus=el('span'),artButton=button('Regenerate artwork',async()=>{
      if(coverJob)return;
      coverJob='Queued';artButton.disabled=true;progress(coverStatus,coverJob);
      try{const {id:job}=await api(path+'/regenerate-artwork',{});await watchCover(job);}
      finally{coverJob=null;artButton.disabled=false;progress(coverStatus,'');}
    },'cover-action');
    artButton.disabled=!!coverJob;coverStatus.className='cover-progress';progress(coverStatus,coverJob);
    article.append(artButton,coverStatus);
    if(story.cover){
      const art=el('details');art.append(el('summary','Cover artwork'),el('p',story.cover.prompt),upload('Import cover',path+'/art/image'));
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
    instructions.setAttribute('aria-label','Revision instructions');instructions.value=feedback.find(r=>r.id===openReport)?.message??'';
    const send=button('Send revision request',async()=>{
      if(!instructions.value.trim()||revisionJob)return;
      const source=chapters[s.chapter].paragraphs.slice(s.first,s.last+1).map(p=>p.text);
      const live={...s};
      revisionJob={...s,live,message:'Queued'};selection=null;draw();
      try{
        const {id:job}=await api(editor+'/revise-passage',{...draft,selection:s,instructions:instructions.value});
        const state=await poll(job,msg=>{
          revisionJob.message=msg;const node=article.querySelector('.revision-progress');if(node)progress(node,msg);
        });
        if(state)proposals.push({s,live,source,...state.result});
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
    panel.append(el('blockquote',chapters[s.chapter].paragraphs.slice(s.first,s.last+1).map((p,i)=>p.text.slice(i===0?s.start:0,i===s.last-s.first?s.end:undefined)).join('\n')),instructions,send,button('Dismiss',()=>{selection=null;draw();}));return panel;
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
    function remove(){proposals.splice(proposals.indexOf(item),1);draw();}
    box.append(button('Accept',()=>{merged().forEach((value,i)=>{
      updateText(s.chapter,s.first+i,value);
      Object.assign(chapters[s.chapter].paragraphs[s.first+i],{english:translations[i],translate:value!==expected[i]});
    });remove();}),button('Dismiss',remove));return box;
  }
  function chapter(){
    const c=chapters[page],source=story.chapters[page],pane=el('div',undefined,'editor-passages');
    article.append(el('small','Chapter '+(page+1)),editable('Chapter title',c.title,v=>{c.title=v;navigation();}));
    if(source.situation)article.append(el('p',source.situation));
    if(source.paper){pane.classList.add('chapter-text','scenario-paper');pane.dataset.layout=source.paper.layout??'note';}
    if(source.speakers)pane.classList.add('editor-dialogue');
    c.paragraphs.forEach((p,j)=>{
      const block=el('section',undefined,'editor-paragraph'),node=el('div',undefined,'chapter-text editor-prose');
      node.contentEditable='plaintext-only';node.dataset.p=j;node.lang='zh-Hans';node.setAttribute('role','textbox');node.setAttribute('aria-label','Chinese paragraph '+(j+1));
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
      tools.append(english,revise);block.append(node,tools);
      if(revisionJob?.chapter===page&&revisionJob.first===j){const line=el('span',undefined,'revision-progress');progress(line,revisionJob.message);block.append(line);}
      if(selection?.chapter===page&&selection.first===j)block.append(revisionPanel(selection));
      for(const proposal of proposals.filter(item=>item.s.chapter===page&&item.s.first===j))block.append(proposalCard(proposal));
      pane.append(block);
    });
    const comments=el('div',undefined,'passage-comments');
    if(openReport&&!selection){const report=feedback.find(f=>f.id===openReport);if(report)comments.append(feedbackCard(report));}
    article.append(pane,comments);
    if(source.questions?.length){const qs=el('details');qs.append(el('summary','Questions and word practice'));source.questions.forEach(q=>qs.append(el('p',questionText(q))));article.append(qs);}
    if(reviews().length)article.append(button('Review learning material',()=>{reviewing=true;draw();}));
  }
  function reviews(){
    const items=[],changed=chapters.map((c,i)=>c.paragraphs.map((p,j)=>p.text!==joined(story.chapters[i].paragraphs[j])));
    story.chapters.forEach((c,i)=>{
      const checks=(c.questions??[]).filter(q=>!q.reviewRound);
      if(checks.length&&changed[i].some(Boolean))items.push({key:'chapter-'+i,label:'Chapter '+(i+1)+' questions',body:checks.map(questionText).join('\n\n')});
      (c.questions??[]).forEach((q,k)=>{
        const source=q.sourceChapter??i;
        if(q.reviewRound&&changed[source][q.paragraph])items.push({key:'card-'+i+'-'+k,label:'Word practice · '+q.word,body:chapters[source].paragraphs[q.paragraph].text+'\n'+questionText(q)});
      });
    });
    return items;
  }
  function draw(){
    controls();navigation();article.replaceChildren();article.inert=!!saveJob;
    if(reviewing){
      article.append(el('h1','Review learning material'));
      for(const item of reviews()){
        const choices=el('select');choices.setAttribute('aria-label',item.label);
        for(const [v,label] of [['','Choose an action'],['keep','Keep'],['revise','Request changes']]){
          const o=el('option',label);o.value=v;choices.append(o);
        }
        choices.value=draft.review[item.key]??'';choices.onchange=()=>{draft.review[item.key]=choices.value;};
        article.append(el('h3',item.label),el('p',item.body,'editor-lines'),choices);
      }
      article.append(button('Back to story',()=>{reviewing=false;draw();}));
    }else if(page===-1)introduction();else if(page===chapters.length)activity();else chapter();
  }
  async function submit(){
    if(saveJob)return;
    if(reviews().some(item=>!draft.review[item.key])){reviewing=true;draw();article.scrollIntoView();return;}
    const current=epoch;
    saveJob=true;reviewing=false;draw();progress(status,'Checking edits');
    try{
      const {id:job,saved}=await api(editor+'/check-edits',{...draft,anchors:Object.fromEntries(anchors)});
      if(!active()||current!==epoch)return;
      if(saved){await refresh(page);return;}
      const state=await poll(job,msg=>progress(status,msg));
      if(!state||!active()||current!==epoch)return;
      if(state.result.replaced.length){
        // Keep generated material visible for approval before publication.
        const panel=el('section');panel.append(el('h2','Review revised learning material'));
        for(const {chapter,question} of state.result.replaced)panel.append(el('p',questionText(state.result.story.chapters[chapter].questions[question]),'editor-lines'));
        const publish=button('Save reviewed changes',async()=>{
          publish.disabled=true;
          try{await api(editor+'/commit',{job});if(active())await refresh(page);}finally{publish.disabled=false;}
        });
        panel.append(publish,button('Back to editing',draw));article.replaceChildren(panel);status.textContent='Review revised learning material';return;
      }
      await api(editor+'/commit',{job});if(active())await refresh(page);
    }catch(error){
      if(active()&&current===epoch){
        const at=/Chapter (\d+)(?:, paragraph (\d+))?/i.exec(error.message);
        if(at)page=Number(at[1])-1;
        saveJob=false;draw();status.textContent=error.message;
        const target=article.querySelector('[data-p="'+(Number(at?.[2]??1)-1)+'"]');target?.focus();
      }
    }finally{saveJob=false;article.inert=false;status.classList.remove('editor-working');controls();}
  }
  if(coverJobId)coverJob='Queued';
  draw();
  if(coverJobId)void watchCover(coverJobId).catch(error=>{if(active())status.textContent=error.message;});
}
