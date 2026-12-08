import {readingWord} from '../reader-layout.js';
import {api,el,link} from '../ui.js';
import {icon} from '../icons.js';

// getRandomValues also works on a phone visiting the host over plain LAN HTTP.
const actionId=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');

export function setup(ui) {
  ui.on('settings-reading',async ({root})=>{
    const {pinyin}=ui.guest?{pinyin:localStorage.getItem('dudian.guest.pinyin')==='true'}:await api('/api/reader-preferences');
    const panel=el('section',null,'reader-pref');
    const label=el('label');
    const input=el('input');input.type='checkbox';input.checked=pinyin;
    input.onchange=async ()=>{
      input.disabled=true;
      try{if(ui.guest)localStorage.setItem('dudian.guest.pinyin',String(input.checked));
        else await api('/api/reader-preferences',{pinyin:input.checked});}
      catch(error){input.checked=!input.checked;ui.notice(error.message);}
      finally{input.disabled=false;}
    };
    label.append(input,' Show pinyin above words');panel.append(el('h3','Reading'),label);root.append(panel);
  });
  async function bindWords(context){
    const {story,position,article,aside,definition}=context;
    const cover=position.chapter===-1;
    const [{pinyin},marked]=ui.guest?[{pinyin:localStorage.getItem('dudian.guest.pinyin')==='true'},[]]:await Promise.all([api('/api/reader-preferences',undefined,context.signal),
      cover?api('/api/cover-marks?story='+encodeURIComponent(story.id),undefined,context.signal):[]]);
    if(context.signal.aborted)return;
    const chapter=position.chapter;
    let sequence=0;
    let pending;
    const saving=new Set();
    async function select(word,kind) {
      const action=++sequence;
      const paragraph=Number(word.dataset.paragraph),token=Number(word.dataset.token);
      const id=cover && kind==='difficulty'?'cover/'+story.id+'/'+token:actionId();
      const meaning=ui.guest || kind==='preview'?(cover?story.cover.tokens[token]:story.chapters[chapter].paragraphs[paragraph][token]):
        await api('/api/word-action',{storyId:story.id,chapter,paragraph,token,kind,id});
      if(cover && kind==='difficulty' && !meaning.cast)word.classList.add('marked-word');
      if(cover && meaning.color)context.onStrengthChange?.(meaning.text,meaning.color);
      if(action!==sequence || !article.isConnected)return;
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
      if(pinyin||characterClasses.size)span.replaceChildren(readingWord(token,pinyin,characterClasses));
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
