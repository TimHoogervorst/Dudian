import {api,el,link,ui} from './ui.js';

const types={app:'App feedback',story:'Story feedback',feature:'Feature request'};
function action(label,fn){
  const button=el('button',label);
  button.type='button';
  button.onclick=()=>Promise.resolve().then(fn).catch(error=>ui.notice(error.message));
  return button;
}
function labeled(text,control){
  const label=el('label',text);
  label.append(control);
  return label;
}
function sentenceList(tokens){
  const text=tokens.map(t=>t.text).join('');
  return Array.from(new Intl.Segmenter('zh',{granularity:'sentence'}).segment(text),s=>s.segment);
}
export function feedbackDialog(initial,signal){
  const context={...initial};
  const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const dialog=el('dialog',null,'feedback-dialog'),form=el('form');
  const heading=el('h2','Give feedback'),tabs=el('div',null,'feedback-types');
  dialog.setAttribute('aria-label','Give feedback');
  const info=el('div',null,'feedback-context'),message=el('textarea');
  const prompt=labeled('',message),caption=el('span');
  prompt.prepend(caption);
  message.required=true;message.maxLength=4000;message.rows=4;
  const send=el('button','Send feedback'),cancel=action('Cancel',()=>dialog.close());
  const error=el('p');error.setAttribute('role','status');
  const buttons=el('div',null,'feedback-actions');buttons.append(cancel,send);
  form.append(heading,tabs,info,prompt,buttons,error);dialog.append(form);document.body.append(dialog);
  let kind,version=0,searching=!initial.storyId,catalog;
  async function draw(next){
    kind=next;
    const generation=++version;
    for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.kind===kind));
    caption.textContent=kind==='feature'?'What would you like to be able to do?':kind==='story'?'What would you like to tell us about this story?':'What’s working, or what would you change?';
    info.replaceChildren(el('small','From '+context.page));
    if(kind!=='story')return;
    if(!searching){
      if(context.title)info.append(el('strong',context.title));
      if(context.chapter)info.append(el('span',context.chapter));
      if(context.quote){
        const preview=el('blockquote'),sentence=context.sentence||context.quote,index=context.quoteOffset??sentence.indexOf(context.quote);
        if(index<0)preview.textContent=context.quote;
        else preview.append(sentence.slice(0,index),el('mark',context.quote),sentence.slice(index+context.quote.length));
        info.append(preview);
      }
      info.append(action('Choose story or passage',()=>{searching=true;return draw(kind);}));
      return;
    }
    catalog??=api('/api/guest/catalog',undefined,signal).catch(err=>{catalog=null;throw err;});
    const {stories}=await catalog;
    if(version!==generation||!dialog.open)return;
    const search=el('input'),story=el('select'),chapters=el('select'),sentences=el('select');
    search.type='search';info.append(labeled('Find a story',search),labeled('Story',story));
    function options(){
      story.replaceChildren(new Option('Choose a story',''));
      for(const s of stories.filter(s=>s.title.toLowerCase().includes(search.value.trim().toLowerCase())))story.add(new Option(s.title,s.id));
      story.value=context.storyId??'';
    }
    const levels=el('div');info.append(levels);
    options();
    search.oninput=()=>{
      options();
      if(context.storyId&&!story.value)void choose();
    };
    async function choose(preserve=false){
      const id=story.value;
      if(!preserve)Object.assign(context,{storyId:id,title:id?story.selectedOptions[0].text:'',chapter:'',quote:'',sentence:'',pinyin:'',paragraph:null,quoteOffset:null});
      levels.replaceChildren();
      if(!id)return;
      const {story:book}=await api('/api/guest/stories/'+encodeURIComponent(id),undefined,signal);
      if(context.storyId!==id||version!==generation)return;
      chapters.replaceChildren(new Option('Whole story',''));
      if(book.cover)chapters.add(new Option('Introduction','-1'));
      book.chapters.forEach((c,i)=>chapters.add(new Option('Chapter '+(i+1)+' · '+c.title,String(i))));
      levels.append(labeled('Chapter',chapters));
      const line=labeled('Sentence',sentences);levels.append(line);line.hidden=true;
      function loadSentences(reset){
        if(reset)Object.assign(context,{chapter:chapters.value===''?'':chapters.selectedOptions[0].text,quote:'',sentence:'',pinyin:'',paragraph:null,quoteOffset:null});
        line.hidden=chapters.value==='';
        sentences.replaceChildren(new Option('Whole chapter',''));
        if(line.hidden)return;
        const paragraphs=chapters.value==='-1'?[book.cover.tokens]:book.chapters[Number(chapters.value)].paragraphs;
        for(const paragraph of paragraphs)for(const text of sentenceList(paragraph))sentences.add(new Option(text,text));
      }
      chapters.onchange=()=>loadSentences(true);
      sentences.onchange=()=>{
        context.quote=context.sentence=sentences.value;
        Object.assign(context,{pinyin:'',paragraph:null,quoteOffset:null});
      };
      if(preserve&&context.chapter){
        chapters.value=Array.from(chapters.options).find(o=>o.text===context.chapter)?.value??'';
        loadSentences(false);
        if(context.quote&&!Array.from(sentences.options).some(o=>o.value===context.quote))
          sentences.add(new Option(context.quote,context.quote));
        sentences.value=context.quote??'';
      }
    }
    story.onchange=()=>choose().catch(err=>{error.textContent=err.message;});
    if(context.storyId)await choose(true);
  }
  for(const [key,name] of Object.entries(types)){
    const tab=action(name,()=>{if(kind===key)return;searching=!context.storyId;return draw(key);});tab.dataset.kind=key;tabs.append(tab);
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(kind==='story'&&!context.storyId){error.textContent='Choose a story.';return;}
    send.disabled=true;
    try{await api('/api/feedback',{requestId,kind,message:message.value,context});dialog.close();ui.notice('Feedback sent. Thank you!');}
    catch(err){error.textContent=err.message;send.disabled=false;}
  };
  const dismiss=()=>dialog.close();
  signal?.addEventListener('abort',dismiss,{once:true});
  dialog.onclose=()=>{version++;signal?.removeEventListener('abort',dismiss);dialog.remove();};
  dialog.showModal();
  void draw(initial.storyId?'story':'app').catch(err=>{error.textContent=err.message;});
  message.focus();
}

export function feedbackFooter(page,name,parts,signal){
  const titles={home:'Home',stories:'Library',library:'Dictionary',progression:'Progression',profile:'Profile',read:'Reader',summary:'Story completion',introduction:'Introduction'};
  const storyPage=['read','introduction','summary'].includes(name);
  const context={page:titles[name]??name};
  if(storyPage)Object.assign(context,{storyId:page.dataset.storyId??parts[0],title:page.dataset.storyTitle??page.querySelector('h1')?.textContent,chapter:page.dataset.feedbackChapter});
  const open=()=>feedbackDialog(context,signal);
  if(['home','library','stories','profile','progression'].includes(name))page.classList.add('page-with-footer');
  if(name==='summary')page.append(action('Leave a comment',open));
  const footer=el('footer',null,'home-footer'),nav=el('nav');
  nav.setAttribute('aria-label','Project links');
  const repo='https://github.com/TimHoogervorst/Dudian';
  nav.append(link('GitHub',repo,'text-link'),link('AGPL-3.0',repo+'/blob/main/LICENSE','text-link'),link('Data credits',repo+'/blob/main/data/NOTICE.md','text-link'),action('Give feedback',open));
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
  let picking=false,anchor,selected=[];
  const bar=el('div',null,'passage-tools');
  bar.hidden=true;article.before(bar);
  const quote=el('span'),copy=action('Copy',async()=>{
    const text=excerpt().quote;
    if(navigator.clipboard)await navigator.clipboard.writeText(text);
    else {const field=el('textarea');field.value=text;bar.append(field);field.select();document.execCommand('copy');field.remove();}
  });
  const report=action('Give feedback',()=>feedbackDialog({...context,...excerpt()},signal));
  function clear(){selected.forEach(g=>g.classList.remove('passage-picked'));selected=[];picking=false;anchor=undefined;bar.hidden=true;article.classList.remove('selecting-passage');}
  bar.append(quote,copy,report,action('Cancel',clear));
  function excerpt(){
    const lines=new Map(),tokens=new Set();
    for(const g of selected){
      const p=g.closest('p');
      lines.set(p,(lines.get(p)??'')+g.textContent);
      const word=g.closest('[data-word]');if(word)tokens.add(word);
    }
    let quoteOffset=0;
    const sentence=Array.from(lines.keys(),(p,lineIndex)=>{
      const chars=[...p.querySelectorAll('[data-glyph]')],first=chars.indexOf(selected.find(g=>p.contains(g))),last=chars.indexOf(selected.findLast(g=>p.contains(g)));
      let start=first,end=last;
      while(start>0&&!/[。！？!?]/u.test(chars[start-1].textContent))start--;
      while(end+1<chars.length&&!/[。！？!?]/u.test(chars[end].textContent))end++;
      if(!lineIndex)quoteOffset=chars.slice(start,first).map(g=>g.textContent).join('').length;
      return chars.slice(start,end+1).map(g=>g.textContent).join('');
    }).join('\n');
    return {quote:[...lines.values()].join('\n'),sentence,quoteOffset,paragraph:Number(selected[0]?.closest('p').dataset.paragraph),
      pinyin:[...tokens].map(w=>w.querySelector('rt')?.textContent).filter(Boolean).join(' ')};
  }
  function show(items){
    selected.forEach(g=>g.classList.remove('passage-picked'));selected=items;
    selected.forEach(g=>g.classList.add('passage-picked'));
    const rect=items.at(-1)?.getBoundingClientRect();
    bar.hidden=!items.length&&!picking;copy.disabled=report.disabled=!items.length;
    quote.textContent=items.length?excerpt().quote:'Tap the first and last characters.';
    if(rect)bar.style.setProperty('--passage-top',Math.max(8,Math.min(innerHeight-140,rect.bottom+8))+'px');
  }
  menu.append(action('Select passage',()=>{
    clear();menu.open=false;picking=true;
    article.closest('.reader-grid')?.querySelector('.dictionary')?.classList.remove('has-word');
    article.classList.add('selecting-passage');show([]);
  }));
  article.addEventListener('click',event=>{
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
    if(!picking&&!document.querySelector('.feedback-dialog[open]')&&!bar.contains(document.activeElement))show(nativeChars());
  },{signal});
  bar.addEventListener('pointerdown',e=>e.preventDefault());
  document.addEventListener('copy',event=>{
    const chars=nativeChars();if(!chars.length)return;
    const lines=new Map();for(const char of chars){const p=char.closest('p');lines.set(p,(lines.get(p)??'')+char.textContent);}
    event.clipboardData.setData('text/plain',[...lines.values()].join('\n'));event.preventDefault();
  },{signal});
}
