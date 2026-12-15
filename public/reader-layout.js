import {el,link} from './ui.js';
import {addSpeaker} from './reader-audio.js';
import {icon} from './icons.js';

import {phoneNavigation,storyStops} from './story-navigation.js';
export {reviewHref} from './story-navigation.js';

export function readerFrame(root,{title,back,dictionary,lookupHint='Select a word to read its meaning.'}){
  const grid=el('div',null,'reader-grid');
  const contents=el('aside',null,'chapter-list');
  const list=el('ol');
  if(back)contents.append(back);
  contents.append(el('h2',title),list);
  const center=el('section',null,'reader-center');
  grid.append(contents,center);
  root.append(grid);
  let aside,definition;
  if(dictionary){
    aside=el('aside',null,'dictionary');
    const heading=el('h2','Dictionary');
    heading.prepend(icon('book'));
    definition=el('div',null,'dictionary-entry');
    definition.append(el('p',lookupHint));
    aside.append(heading,definition);grid.append(aside);
  }
  function chapter(content,{label,pinyin=false,translation,signal,baby=false,audio=true}){
    center.append(chapterHeading(label,content.title));
    const article=readingText(content.paragraphs,{dictionary,pinyin});
    const paragraphs=Array.from(article.children);
    const unit=baby?'Page':content.speakers?'Message':'Paragraph';
    if(baby)article.classList.add('baby-pages');
    formatParagraphs(article,content);
    if(content.situation)center.append(el('p',content.situation,'scenario-situation'));
    if(content.paper){
      decoratePaper(article,content.paper,center);
      documentControls(article,center,content,{audio,translation,signal});
      return {article,paragraphs,unit};
    }
    paragraphs.forEach((para,index)=>{
      if(audio)addSpeaker(para,'Listen to '+unit.toLowerCase()+' '+(index+1),[{text:content.paragraphs[index].map(t=>t.text).join('')}],signal);
      if(translation)para.after(translation(index));
    });
    center.append(article);
    return {article,paragraphs,unit};
  }
  return {grid,center,list,aside,definition,chapter};
}

export function chapterHeading(label,title){
  const heading=el('header',null,'chapter-heading');
  const name=el('h1',title);name.tabIndex=-1;
  heading.append(el('p',label,'overline'),name);
  return heading;
}

export function readerLayout(root,story,activeChapter,activeReview){
  const frame=readerFrame(root,{title:story.title,back:link('← Reading desk','#/home','text-link'),dictionary:!activeReview,
    lookupHint:activeChapter===-1?'Hover or tap a summary word to see its meaning.':undefined});
  const {list}=frame;
  const stops=storyStops(story);
  const current=activeChapter===-1?stops[0]:
    stops.find(stop=>stop.chapter===activeChapter && stop.round===activeReview);
  for(const stop of stops.slice(0,-1)){
    const row=el('li'),entry=link(stop.label,stop.href);
    if(stop.round){
      entry.dataset.review=stop.round;
      entry.prepend(icon(stop.icon));
    }else if(stop.chapter!==undefined){
      entry.dataset.chapter=stop.chapter;
      entry.prepend(el('span',String(stop.chapter+1),'chapter-number'));
    }else entry.prepend(icon(stop.icon));
    if(stop===current)entry.setAttribute('aria-current','page');
    if(stop.done)addCheckmark(entry);
    row.append(entry);list.append(row);
  }
  phoneNavigation(root,stops,current);
  return frame;
}

export function markCompleted(root,chapters){
  for(const a of root.querySelectorAll('.chapter-list [data-chapter]')){
    if(!chapters.includes(Number(a.dataset.chapter)) || a.querySelector('.chapter-done'))continue;
    addCheckmark(a);
  }
}

export function addCheckmark(a){
  if(!a || a.querySelector('.chapter-done'))return;
  const mark=el('span','✓','chapter-done');
  mark.setAttribute('aria-label','Completed');
  a.append(mark);
}

export function readingWord(word,pinyin,characterClasses,readingCharacters){
  const text=document.createDocumentFragment();
  const syllables=readingCharacters && word.pinyin?.trim().split(/[\s'’\-]+/u);
  const aligned=syllables && syllables.length===Array.from(word.text).length;
  if(characterClasses?.size||aligned){
    for(const [index,char] of Array.from(word.text).entries()){
      const base=characterClasses?.has(char)?el('span',char,characterClasses.get(char)):char;
      if(aligned && readingCharacters.includes(char)){
        const ruby=el('ruby');ruby.append(base,el('rt',syllables[index]));text.append(ruby);
      }else text.append(base);
    }
  }else text.append(word.text);
  if(aligned||!pinyin||!word.pinyin)return text;
  const ruby=el('ruby');
  ruby.append(text);
  ruby.append(el('rt',word.pinyin));
  return ruby;
}

function documentControls(article,center,content,{audio,translation,signal}){
  const toolbar=el('div',null,'scenario-toolbar');
  const panel=el('div',null,'scenario-aids');
  panel.lang='en';
  panel.hidden=true;
  const stopDocument=audio ? addSpeaker(panel,'Listen to document',
    content.paragraphs.map(tokens=>({text:tokens.map(token=>token.text).join('')})),signal) : undefined;
  const english=translation && content.translations?.some(Boolean);
  if(english){
    content.translations.forEach((text,index)=>{
      if(text)panel.append(el('p',text,'translation-'+(content.sections?.[index]??'body')));
    });
  }
  if(english||stopDocument){
    const reveal=el('button',english?(stopDocument?'Listen and Translate':'Translation'):'Listen to Document');
    reveal.type='button';
    reveal.setAttribute('aria-expanded','false');
    reveal.onclick=()=>{
      panel.hidden=!panel.hidden;
      reveal.setAttribute('aria-expanded',String(!panel.hidden));
      if(panel.hidden)stopDocument?.();
    };
    toolbar.append(reveal);
  }
  if(content.paper.font){
    const toggle=el('button','Clean View');
    toggle.type='button';
    toggle.setAttribute('aria-pressed','false');
    toggle.onclick=()=>{
      const clean=article.classList.toggle('clean-paper');
      toggle.setAttribute('aria-pressed',String(clean));
      toggle.textContent=clean?'Original View':'Clean View';
    };
    toolbar.append(toggle);
  }
  if(toolbar.childElementCount)center.append(toolbar);
  if(english||stopDocument)center.append(panel);
}

function decoratePaper(article,paper,center){
  article.classList.add('scenario-paper');
  article.classList.toggle('handwritten',Boolean(paper.font));
  article.dataset.layout=paper.layout??(paper.font?'note':'notice');
  if(article.dataset.layout==='notice' && !paper.font){
    const mount=el('div',null,'mounted-notice');
    mount.append(article);
    center.append(mount);
  }else{
    center.append(article);
  }
  if(paper.font)article.style.setProperty('--document-font',JSON.stringify(paper.font));
  const wear=el('span',null,'paper-wear');
  wear.setAttribute('aria-hidden','true');
  for(const {mark,x,y,scale,rotation,intensity} of paper.marks??[paper]){
    const layer=el('span',null,'paper-mark');
    layer.dataset.mark=mark;
    for(const [key,value] of Object.entries({x:x+'%',y:y+'%',size:scale+'%',angle:rotation+'deg',opacity:intensity/100})){
      layer.style.setProperty('--mark-'+key,String(value));
    }
    wear.append(layer);
  }
  article.append(wear);
}

function formatParagraphs(article,chapter){
  if(chapter.speakers)article.classList.add('message-thread');
  let step=0;
  Array.from(article.children).forEach((para,index)=>{
    if(chapter.speakers){
      const speaker=chapter.speakers[index];
      para.classList.add(speaker===0?'outgoing':'incoming');
      para.prepend(el('small',chapter.names[speaker]+(speaker===0?' · You':''),'message-author'));
    }
    const role=chapter.sections?.[index];
    if(role){
      para.classList.add('document-'+role);
      if(role==='step')para.dataset.step=String(++step);
      if(role==='ingredients'){
        const quantity=Array.from(para.children).find((word,i)=>i>0 && /^[一二两三四五六七八九十半\d]/u.test(word.textContent));
        if(quantity)quantity.classList.add('ingredient-quantity');
      }
    }
  });
}

export function readingText(paragraphs,{dictionary=true,pinyin=false}={}){
  const article=el('article',null,'chapter-text'); article.lang='zh-Hans';
  for(const [p,tokens] of paragraphs.entries()) {
    const para=el('p'); para.dataset.paragraph=p;
    tokens.forEach((token,t)=>{
      const span=el('span');span.append(readingWord(token,pinyin));
      if(dictionary&&/[\p{Script=Han}]/u.test(token.text)) {
        span.dataset.word=token.text;span.dataset.paragraph=p;span.dataset.token=t;
      }
      para.append(span);
    });
    article.append(para);
  }
  return article;
}
