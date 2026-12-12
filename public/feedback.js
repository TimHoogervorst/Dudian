import {api,el,link,ui} from './ui.js';
import {icon} from './icons.js';

function action(label,fn){
  const button=el('button',label);
  button.type='button';
  button.onclick=()=>Promise.resolve().then(fn).catch(error=>ui.notice(error.message));
  return button;
}
function iconAction(label,name,fn){
  const button=action('',fn);
  button.className='feedback-icon';
  button.setAttribute('aria-label',label);
  button.title=label;
  button.append(icon(name));
  return button;
}

// Place the controls against the passage while keeping them inside the visible viewport.
function placeNear(panel,anchor){
  const rect=anchor.getBoundingClientRect(),viewport=window.visualViewport;
  const left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0;
  const right=left+(viewport?.width??innerWidth),bottom=top+(viewport?.height??innerHeight);
  const x=Math.max(left+8,Math.min(rect.left,right-panel.offsetWidth-8));
  const below=rect.bottom+8,above=rect.top-panel.offsetHeight-8;
  const y=below+panel.offsetHeight<=bottom-8?below:Math.max(top+8,Math.min(above,bottom-panel.offsetHeight-8));
  panel.style.left=x+'px';panel.style.top=y+'px';
}

function feedbackForm(context,signal,anchor,onClose,storyPrompt='What would you change?'){
  const story=Boolean(anchor);
  document.querySelector('.feedback-composer[open]')?.close();
  const dialog=el('dialog',null,'feedback-composer '+(story?'story-feedback-popover':'feedback-dialog'));
  let kind=story?'story':'app';
  const title=story?'Story feedback':'Give feedback';
  dialog.setAttribute('aria-label',title);
  const heading=el('h2',title),header=el('header');
  if(story)heading.prepend(icon('pencil'));
  header.append(heading,iconAction('Close feedback','close',()=>dialog.close()));
  const form=el('form'),tabs=el('div',null,'feedback-types');
  form.append(header);
  const message=el('textarea');
  message.required=true;message.maxLength=4000;message.rows=story?2:4;
  if(story){
    const detail=el('p',null,'feedback-location');
    detail.append(el('strong',context.title));
    if(context.chapter)detail.append(' › '+context.chapter);
    form.append(detail);
    message.setAttribute('aria-label','Your story feedback');
    message.placeholder=storyPrompt;
    form.append(message);
  }else{
    const label=el('label','Your feedback');
    for(const [key,name] of [['app','App feedback'],['feature','Feature request']]){
      const button=action(name,()=>{
        kind=key;tabs.dataset.kind=key;
        for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab===button));
        message.placeholder=key==='app'?'What’s working, or what would you change?':'What would you like to be able to do?';
      });
      button.setAttribute('aria-pressed',String(key===kind));tabs.append(button);
    }
    tabs.dataset.kind=kind;message.placeholder='What’s working, or what would you change?';
    label.append(message);form.append(tabs,label);
  }
  const send=el('button','Send feedback','feedback-send'),error=el('p',null,'feedback-error');
  error.setAttribute('role','status');
  form.append(error,send);dialog.append(form);document.body.append(dialog);
  const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  form.onsubmit=async event=>{
    event.preventDefault();if(send.disabled)return;
    send.disabled=true;
    try{await api('/api/feedback',{requestId,kind,message:message.value,context});dialog.close();ui.notice('Feedback sent. Thank you!');}
    catch(err){error.textContent=err.message;send.disabled=false;}
  };
  const events=new AbortController(),options={signal:events.signal};
  signal?.addEventListener('abort',()=>dialog.close(),{...options,once:true});
  dialog.addEventListener('close',()=>{events.abort();dialog.remove();onClose?.();},{once:true});
  if(story){
    dialog.show();
    const position=()=>placeNear(dialog,anchor);
    position();
    window.addEventListener('scroll',position,{...options,capture:true});
    window.addEventListener('resize',position,options);
    window.visualViewport?.addEventListener('resize',position,options);
    window.visualViewport?.addEventListener('scroll',position,options);
    dialog.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();dialog.close();}};
  }else dialog.showModal();
  message.focus({preventScroll:true});
}

export function storyRating(storyId,title,rating,save,signal){
  const group=el('div',null,'story-votes');
  group.setAttribute('role','group');group.setAttribute('aria-label','Rate this story');
  for(const [value,label] of [['up','Like this story'],['down','Dislike this story']]){
    const button=iconAction(label,'thumb',async()=>{
      if(group.getAttribute('aria-busy')==='true')return;
      group.setAttribute('aria-busy','true');
      try{
        if(rating!==value)await save(value);
        if(signal.aborted)return;
        rating=value;
        for(const choice of group.children)choice.setAttribute('aria-pressed',String(choice===button));
        feedbackForm({page:'Story completion',version:Number(document.querySelector('[data-story-version]')?.dataset.storyVersion),storyId,title},signal,button,()=>{
          if(button.isConnected&&!document.querySelector('.feedback-composer[open]'))button.focus({preventScroll:true});
        },value==='up'?'What did you like?':'What could be better?');
      }finally{group.removeAttribute('aria-busy');}
    });
    button.dataset.vote=value;button.setAttribute('aria-pressed',String(rating===value));
    button.setAttribute('aria-haspopup','dialog');group.append(button);
  }
  return group;
}

export function feedbackFooter(page,name,parts,signal){
  const titles={home:'Home',stories:'Library',library:'Dictionary',progression:'Progression',profile:'Profile',read:'Reader',summary:'Story completion',introduction:'Introduction'};
  const storyPage=['read','introduction','summary'].includes(name);
  const context={page:titles[name]??name};
  if(storyPage)Object.assign(context,{version:Number(page.dataset.storyVersion),storyId:page.dataset.storyId??parts[0],title:page.dataset.storyTitle??page.querySelector('h1')?.textContent,chapter:page.dataset.feedbackChapter});
  const open=()=>feedbackForm(context,signal);
  if(['home','library','stories','profile','progression'].includes(name))page.classList.add('page-with-footer');
  const footer=el('footer',null,'home-footer'),nav=el('nav');
  nav.setAttribute('aria-label','Project links');
  const repo='https://github.com/TimHoogervorst/Dudian';
  const feedback=action('Give feedback',open);
  feedback.className='text-link';
  nav.append(link('GitHub',repo,'text-link'),link('AGPL-3.0',repo+'/blob/main/LICENSE','text-link'),link('Data credits',repo+'/blob/main/data/NOTICE.md','text-link'),feedback);
  footer.append(el('small','© Dudian'),nav);page.append(footer);
  if(storyPage){
    const more=el('details',null,'feedback-more');more.append(el('summary','More'),action('Give feedback',open));
    const heading=page.querySelector('.chapter-heading')??page.querySelector('h1');
    heading?.after(more);
    const article=page.querySelector('.chapter-text');
    if(article)passageSelection(article,more,context,signal);
  }
}

function passageSelection(article,menu,context,signal){
  const glyphs=[];
  for(const para of article.querySelectorAll('p[data-paragraph]')){
    for(const token of para.querySelectorAll(':scope > span')){
      const walker=document.createTreeWalker(token,NodeFilter.SHOW_TEXT),nodes=[];
      while(walker.nextNode())if(!walker.currentNode.parentElement.closest('rt,.reader-status-label'))nodes.push(walker.currentNode);
      for(const node of nodes){
        const chars=Array.from(node.data,text=>{
          const char=el('span',text);char.dataset.glyph=glyphs.length;glyphs.push(char);return char;
        });
        node.replaceWith(...chars);
      }
    }
  }
  let picking=false,editing=false,anchor,selected=[];
  const bar=el('div',null,'passage-tools');
  bar.hidden=true;article.before(bar);
  const hint=el('span','Tap the first and last characters.'),copy=iconAction('Copy Chinese text','copy',async()=>{
    const text=excerpt().quote;
    if(navigator.clipboard)await navigator.clipboard.writeText(text);
    else {const field=el('textarea');field.value=text;bar.append(field);field.select();document.execCommand('copy');field.remove();}
  });
  const report=iconAction('Give feedback on this passage','pencil',()=>{
    if(!selected.length)return;
    editing=true;bar.hidden=true;
    feedbackForm({...context,...excerpt()},signal,selected.at(-1),clear);
  });
  function clear(){
    selected.forEach(g=>g.classList.remove('passage-picked'));selected=[];
    picking=false;editing=false;anchor=undefined;bar.hidden=true;article.classList.remove('selecting-passage');
    const selection=getSelection();
    if(article.contains(selection?.anchorNode))selection.removeAllRanges();
  }
  bar.setAttribute('role','group');bar.setAttribute('aria-label','Passage actions');
  bar.append(hint,report,copy,iconAction('Cancel selection','close',clear));
  function excerpt(){
    const lines=new Map(),tokens=new Set();
    for(const g of selected){
      const p=g.closest('p');
      lines.set(p,(lines.get(p)??'')+g.textContent);
      const word=g.closest('[data-word]');if(word)tokens.add(word);
    }
    let quoteOffset=0,paragraphOffset=0;
    const sentence=Array.from(lines.keys(),(p,lineIndex)=>{
      const chars=[...p.querySelectorAll('[data-glyph]')],first=chars.indexOf(selected.find(g=>p.contains(g))),last=chars.indexOf(selected.findLast(g=>p.contains(g)));
      let start=first,end=last;
      while(start>0&&!/[。！？!?]/u.test(chars[start-1].textContent))start--;
      while(end+1<chars.length&&!/[。！？!?]/u.test(chars[end].textContent))end++;
      if(!lineIndex){
        quoteOffset=chars.slice(start,first).map(g=>g.textContent).join('').length;
        paragraphOffset=chars.slice(0,first).map(g=>g.textContent).join('').length;
      }
      return chars.slice(start,end+1).map(g=>g.textContent).join('');
    }).join('\n');
    return {quote:[...lines.values()].join('\n'),sentence,quoteOffset,paragraphOffset,paragraph:Number(selected[0]?.closest('p').dataset.paragraph),
      pinyin:[...tokens].flatMap(w=>Array.from(w.querySelectorAll('rt'),rt=>rt.textContent)).filter(Boolean).join(' ')};
  }
  function show(items){
    selected.forEach(g=>g.classList.remove('passage-picked'));selected=items;
    selected.forEach(g=>g.classList.add('passage-picked'));
    bar.hidden=!items.length&&!picking;copy.hidden=report.hidden=!items.length;hint.hidden=Boolean(items.length);
    if(!bar.hidden)placeNear(bar,items.at(-1)??menu);
  }
  function reposition(){
    if(!bar.hidden)placeNear(bar,selected.at(-1)??menu);
  }
  window.addEventListener('scroll',reposition,{signal,capture:true});
  window.addEventListener('resize',reposition,{signal});
  menu.append(action('Select passage',()=>{
    clear();menu.open=false;picking=true;
    article.closest('.reader-grid')?.querySelector('.dictionary')?.classList.remove('has-word');
    article.classList.add('selecting-passage');show([]);
  }));
  article.addEventListener('click',event=>{
    if(editing)return;
    if(!picking){if(getSelection()?.type==='Range')event.stopImmediatePropagation();return;}
    event.preventDefault();event.stopImmediatePropagation();
    const glyph=event.target.closest('[data-glyph]');if(!glyph)return;
    const i=Number(glyph.dataset.glyph);anchor??=i;show(glyphs.slice(Math.min(i,anchor),Math.max(i,anchor)+1));
  },{capture:true,signal});
  function nativeChars(){
    const selection=getSelection();
    if(selection?.type!=='Range'||!article.contains(selection.anchorNode)||!article.contains(selection.focusNode))return [];
    const range=selection.getRangeAt(0);return glyphs.filter(g=>range.intersectsNode(g.firstChild)&&range.comparePoint(g.firstChild,0)>=0&&range.comparePoint(g.firstChild,g.firstChild.length)<=0);
  }
  document.addEventListener('selectionchange',()=>{
    if(!picking&&!editing&&!document.querySelector('.feedback-dialog[open]')&&!bar.contains(document.activeElement))show(nativeChars());
  },{signal});
  bar.addEventListener('pointerdown',e=>e.preventDefault());
  document.addEventListener('copy',event=>{
    const chars=nativeChars();if(!chars.length)return;
    const lines=new Map();for(const char of chars){const p=char.closest('p');lines.set(p,(lines.get(p)??'')+char.textContent);}
    event.clipboardData.setData('text/plain',[...lines.values()].join('\n'));event.preventDefault();
  },{signal});
}
