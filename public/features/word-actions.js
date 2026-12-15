import {save} from '../reader-sync.js';
import {readingWord} from '../reader-layout.js';
import {api,el,link} from '../ui.js';
import {icon} from '../icons.js';

// getRandomValues also works on a phone visiting the host over plain LAN HTTP.
const actionId=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');

// Guests have no strength history. Use the first appearance in story order.
function earlierGuestItems(story,chapter){
  const seen=new Set();
  function remember(token){
    if(token.cast)return;
    seen.add(token.text);
    for(const char of token.text)seen.add(char);
  }
  if(chapter>=0)for(const token of story.cover?.tokens??[])remember(token);
  for(let i=0;i<chapter;i++){
    for(const paragraph of story.chapters[i].paragraphs)paragraph.forEach(remember);
  }
  return seen;
}

export function setup(ui) {
  const categories=['all','new','struggling','learning'];
  const samples=[['我','wǒ'],['想','xiǎng','learning'],['读','dú','new'],['书','shū','struggling']];
  function preferences(signal){
    if(!ui.guest)return api('/api/reader-preferences',undefined,signal);
    const scope=localStorage.getItem('dudian.guest.pinyinScope');
    let selected=categories;
    if(scope==='new')selected=['new'];
    if(scope==='new-and-struggling')selected=['new','struggling'];
    try{
      const saved=JSON.parse(localStorage.getItem('dudian.guest.pinyinCategories')??'null');
      if(Array.isArray(saved))selected=categories.filter(item=>saved.includes(item));
    }catch{/* Fall back to the previous guest preference. */}
    return {pinyin:localStorage.getItem('dudian.guest.pinyin')==='true',pinyinCategories:selected};
  }
  ui.on('settings-reading',async ({root,signal})=>{
    let saved=await preferences(signal);
    if(signal?.aborted)return;
    const toggle=el('button',null,'appearance-switch');
    toggle.type='button';
    toggle.setAttribute('role','switch');
    toggle.append(el('span',null,'switch-track'),'Show pinyin above words');
    const options=el('fieldset',null,'pinyin-options');
    options.setAttribute('aria-label','Show pinyin for');
    for(const category of categories){
      const card=el('label',null,'pinyin-option');
      const checkbox=el('input');
      checkbox.type='checkbox';checkbox.value=category;
      const face=el('span',null,'pinyin-face'),sample=el('span',null,'pinyin-sample');
      sample.lang='zh-Hans';sample.setAttribute('aria-hidden','true');
      for(const [text,pinyin,exampleCategory] of samples){
        const glyph=readingWord({text,pinyin},category==='all'||category===exampleCategory);
        if(category===exampleCategory)glyph.classList.add('pinyin-'+category);
        sample.append(glyph);
      }
      const title=category[0].toUpperCase()+category.slice(1)+' words';
      face.append(sample,el('span',title));card.append(checkbox,face);options.append(card);
      checkbox.onchange=()=>save({...saved,pinyinCategories:categories.filter(item=>
        item===category?checkbox.checked:saved.pinyinCategories.includes(item))});
    }
    function render(value){
      toggle.setAttribute('aria-checked',String(value.pinyin));
      options.disabled=!value.pinyin;
      for(const checkbox of options.querySelectorAll('input')){
        checkbox.checked=value.pinyinCategories.includes(checkbox.value);
        checkbox.disabled=checkbox.value!=='all' && value.pinyinCategories.includes('all');
      }
    }
    async function save(next){
      if(toggle.hasAttribute('aria-disabled'))return;
      render(next);
      options.inert=true;
      toggle.setAttribute('aria-disabled','true');
      try{
        if(ui.guest){
          if(next.pinyin!==saved.pinyin)localStorage.setItem('dudian.guest.pinyin',String(next.pinyin));
          else localStorage.setItem('dudian.guest.pinyinCategories',JSON.stringify(next.pinyinCategories));
        }else await api('/api/reader-preferences',next);
        saved=next;
      }catch(error){ui.notice(error.message);}
      finally{options.inert=false;toggle.removeAttribute('aria-disabled');render(saved);}
    }
    toggle.onclick=()=>save({...saved,pinyin:!saved.pinyin});
    render(saved);root.append(toggle,options);
  });
  async function bindWords(context){
    const {story,position,article,aside,definition}=context;
    const cover=position.chapter===-1;
    const [{pinyin,pinyinCategories},marked]=await Promise.all([preferences(context.signal),
      cover&&!ui.guest?api('/api/cover-marks?story='+encodeURIComponent(story.id),undefined,context.signal):[]]);
    if(context.signal.aborted)return;
    const chapter=position.chapter;
    let sequence=0;
    let pending;
    const saving=new Set();
    async function select(word,kind) {
      const action=++sequence;
      const paragraph=Number(word.dataset.paragraph),token=Number(word.dataset.token);
      const id=cover && kind==='difficulty'?'cover/'+story.id+'/'+token:actionId();
      const tokenData=cover?story.cover.tokens[token]:story.chapters[chapter].paragraphs[paragraph][token];
      const request=ui.guest || kind==='preview'?null:save('/api/word-action',{storyId:story.id,chapter,paragraph,token,kind,id});
      const meaning=tokenData.meaning || !request?tokenData:await request;
      if(action!==sequence || !article.isConnected)return request;
      article.querySelector('.selected-word')?.classList.remove('selected-word');
      word.classList.add('selected-word');
      const form=el('strong',meaning.text,'dictionary-word');form.lang='zh-Hans';
      const mark=el('button');
      const isMarked=kind==='difficulty'||word.classList.contains('marked-word');
      mark.title=isMarked?'Marked for review':'Mark as difficult';
      mark.setAttribute('aria-label',mark.title);
      mark.append(icon('flag'));
      mark.disabled=isMarked;mark.onclick=()=>{mark.disabled=true;write(word,'difficulty').catch(()=>{mark.disabled=false;});};
      const headword=meaning.entry??meaning.text;
      const entryKind=Array.from(headword).length===1?'character':'word';
      const entry=link('','#/library/'+entryKind+'/entry/'+encodeURIComponent(headword)+(meaning.sense?'/'+encodeURIComponent(meaning.sense):''));
      entry.title='View '+entryKind+' in Dictionary';
      entry.setAttribute('aria-label',entry.title);
      entry.append(icon('books'));
      const actions=el('div',null,'dictionary-actions');
      if(!ui.guest)actions.append(mark);
      actions.append(entry);
      if(meaning.cast==='person')actions.replaceChildren();
      if(meaning.cast==='baobao')actions.replaceChildren(link('Meet 包包','#/cast','text-link'));
      definition.replaceChildren(form,el('p',meaning.pinyin,'dictionary-reading'),el('p',(meaning.generalMeaning?'General meaning · ':'')+meaning.meaning,'dictionary-meaning'),actions);
      aside.classList.add('has-word');
      const dismiss=el('button','×','dictionary-close');
      dismiss.setAttribute('aria-label','Close dictionary');
      dismiss.onclick=()=>{word.focus({preventScroll:true});aside.classList.remove('has-word');};
      definition.append(dismiss);
      if(request){
        const confirmed=await request;
        if(!article.isConnected)return;
        if(cover && kind==='difficulty' && !confirmed.cast)word.classList.add('marked-word');
        if(cover && confirmed.color)context.onStrengthChange?.(confirmed.text,confirmed.color);
      }
    }
    function write(word,kind) {
      const request=select(word,kind);
      saving.add(request);
      request.then(()=>saving.delete(request),error=>{saving.delete(request);ui.notice(error.message);});
      return request;
    }
    function action(word,kind) { void write(word,kind); }
    function clearPending() {
      if(pending)clearTimeout(pending.timer);
      pending=undefined;
    }
    function tap(word) {
      if(pending?.word===word){clearPending();action(word,'difficulty');return;}
      if(pending){const previous=pending.word;clearPending();action(previous,'lookup');}
      pending={word,timer:setTimeout(()=>{clearPending();action(word,'lookup');},300)};
    }
    context.flushWordActions=async ()=>{
      if(pending){const word=pending.word;clearPending();action(word,'lookup');}
      await Promise.all(saving);
    };
    const unseen=new Set(cover?[]:story.chapters[chapter].unseenItems);
    const status=cover?story.cover:story.chapters[chapter];
    const selected=new Set(pinyinCategories);
    const filtered=!selected.has('all');
    const byItem=new Map();
    for(const text of status.unseenItems??[])byItem.set(text,'new');
    for(const text of status.strugglingCharacters??[])byItem.set(text,'struggling');
    for(const text of status.strugglingWords??[])byItem.set(text,'struggling');
    for(const text of status.learningItems??[])byItem.set(text,'learning');
    const guestSeen=ui.guest && pinyin && filtered?earlierGuestItems(story,chapter):null;
    const categoryOf=text=>guestSeen?(guestSeen.has(text)?undefined:'new'):byItem.get(text);
    const struggling=new Set(cover?[]:story.chapters[chapter].strugglingCharacters);
    const labels=new WeakMap();
    const announced=new Set();
    const observer=(unseen.size||struggling.size)&&'IntersectionObserver' in window?new IntersectionObserver(entries=>{
      const visible=entries.filter(entry=>entry.isIntersecting);
      const spacing=Math.min(110,1500/visible.length);
      let order=0;
      for(const entry of visible){
        const span=entry.target;
        observer.unobserve(span);
        let delay=Math.round(order++*spacing);
        for(const [label,items] of labels.get(span)){
          if(items.every(text=>announced.has(text)))continue;
          items.forEach(text=>announced.add(text));
          const badge=el('span',label,'reader-status-label');
          badge.lang='en';
          badge.setAttribute('aria-hidden','true');
          if(label==='Struggling')badge.classList.add('struggling-label');
          badge.style.setProperty('--new-delay',delay+'ms');
          badge.addEventListener('animationend',()=>badge.remove(),{once:true});
          span.append(badge);
          delay+=1350;
        }
      }
    }):null;
    if(observer)context.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
    for(const span of article.querySelectorAll('[data-word]')) {
      const index=Number(span.dataset.token);
      const token=cover?story.cover.tokens[index]:story.chapters[chapter].paragraphs[Number(span.dataset.paragraph)][index];
      if(cover && marked.includes(index))span.classList.add('marked-word');
      span.onpointerenter=e=>{if(e.pointerType==='mouse'&&!e.buttons&&!article.classList.contains('selecting-passage'))action(span,'preview');};
      span.onfocus=()=>{if(!article.classList.contains('selecting-passage'))action(span,'preview');};
      span.tabIndex=0;span.setAttribute('role','button');span.setAttribute('aria-label','Look up '+token.text);
      const newWord=!token.cast&&unseen.has(token.text);
      const characters=token.cast?[]:[...new Set(token.text)];
      const newCharacters=characters.filter(char=>unseen.has(char));
      const redCharacters=characters.filter(char=>struggling.has(char));
      const characterClasses=new Map();
      if(!newWord)for(const char of newCharacters)characterClasses.set(char,'unseen-character');
      for(const char of redCharacters)characterClasses.set(char,'struggling-character');
      const groups=[];
      if(redCharacters.length)groups.push(['Struggling',redCharacters]);
      if(newWord||newCharacters.length){
        groups.push(['New',[...new Set([...(newWord?[token.text]:[]),...newCharacters])]]);
        span.classList.toggle('unseen-word',newWord);
      }
      if(groups.length){
        span.classList.add('has-reading-status');
        labels.set(span,groups);
        span.setAttribute('aria-label',['Look up '+token.text,...groups.map(([label,items])=>label+': '+items.join(', '))].join(' · '));
        observer?.observe(span);
      }
      const wordCategory=token.cast?undefined:categoryOf(token.text);
      const wholeWord=selected.has(wordCategory);
      const readingCharacters=characters.filter(char=>selected.has(categoryOf(char)));
      if(guestSeen && !token.cast){
        guestSeen.add(token.text);
        for(const char of characters)guestSeen.add(char);
      }
      const showReading=pinyin && (!filtered||wholeWord||readingCharacters.length>0);
      const partial=showReading && filtered && !wholeWord;
      if(showReading||characterClasses.size)span.replaceChildren(readingWord(token,showReading,characterClasses,partial?readingCharacters:undefined));
      span.onclick=ui.guest?()=>action(span,'preview'):()=>tap(span);
      span.onkeydown=e=>{
        if(e.key==='Enter'||e.key===' '){e.preventDefault();action(span,'lookup');}
      };
    }
    // A navigation can occur before the second-tap window expires.
    context.onLeave(context.flushWordActions);
  }
  ui.on('reader',bindWords);
  ui.on('cover-reader',bindWords);
  ui.on('library',async ({root,parts})=>{
    if(ui.guest || parts[0]!=='character'||parts[1]!=='entry'||!parts[2])return;
    const rows=await api('/api/usage-history?character='+encodeURIComponent(parts[2]));
    if(!rows.length)return;
    const section=el('section',null,'usage-history');section.append(el('h2','Marked in context'));
    for(const row of rows) {
      const item=el('p');item.append(el('strong',row.word+' · '),el('span',row.sentence),el('br'),
        row.locked?el('span',row.title+' · Locked'):row.chapter===-1?link(row.title+' · Introduction','#/introduction/'+encodeURIComponent(row.storyId)):
          link(row.title,'#/read/'+encodeURIComponent(row.storyId)+'/'+row.chapter));
      section.append(item);
    }
    root.append(section);
  });
}
