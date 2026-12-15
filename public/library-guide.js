import {icon} from './icons.js';
import {el} from './ui.js';
import {stages,growthIcon} from './growth.js';

export const readingTypes={
  book:['Book','book','Follow a story through passages of narrative prose.'],
  dialogue:['Dialogue','conversation','Read a conversation between two people or a group chat.'],
  scenario:['Scenario','document','Use a recipe or notice to decide what to do next.']
};

export function readingIcon(type){
  const [label,symbol]=readingTypes[type]??readingTypes.book;
  const mark=el('span',null,'reading-icon');
  mark.title=label;
  mark.setAttribute('role','img');
  mark.setAttribute('aria-label',label);
  mark.append(icon(symbol));
  return mark;
}

export function swipe(element,axis,move){
  let start;
  element.addEventListener('touchstart',event=>{
    start=event.touches.length===1 && (axis==='x' || element.scrollTop<=0)?event.touches[0]:null;
  },{passive:true});
  element.addEventListener('touchend',event=>{
    if(!start)return;
    const touch=event.changedTouches[0];
    const x=touch.clientX-start.clientX,y=touch.clientY-start.clientY;
    start=null;
    const [main,cross]=axis==='x'?[x,y]:[y,x];
    if(Math.abs(main)>48 && Math.abs(main)>Math.abs(cross)*1.5)move(Math.sign(main));
  });
}

function libraryPages(guest){
  const pages=[
    ['Choose your difficulty','HSK tells you the language level. Difficulty tells you how much reading and practice to expect.',[
      [el('b','1'),'Easy','Shorter passages and fewer questions.'],
      [el('b','2'),'Medium','More reading and a few more questions.'],
      [el('b','3'),'Hard','Longer passages and more questions to test your understanding.']
    ]],
    ['Discover reading types','Choose a reading type to narrow your search. On phones, open Filters to find these icons.',
      Object.entries(readingTypes).map(([type,[label,,description]])=>[readingIcon(type),label,description])]
  ];
  if(!guest)pages.push(['Find your next read',['Look for the ',el('span','Recommended','fit-label recommended'),' badge on stories picked for you.'],[
    [icon('activity'),'Your level','Suggestions follow your HSK progress.'],
    [icon('dictionary'),'Characters to practise','An easier story can help you review characters you’re still learning.'],
    [icon('filters'),'Find suggestions','Choose “Recommended only” in Filters to see your next reads.']
  ]]);
  return pages;
}

export function dictionaryPages(guest){
  const explore=['Explore your dictionary','Find characters and words across all six HSK levels.',[
    [el('b','字'),'Characters','Open a character to see its readings and words that use it.'],
    [el('b','词'),'Words','Open a word to explore its meaning and individual characters.'],
    [icon('search'),'Search and filter','Search Chinese, pinyin or English. Filter by HSK level or entry type.']
  ]];
  if(guest)return [explore,['Make it personal','Sign in to save your progress as you read.',[
    [icon('book'),'Build your vocabulary','See which characters and words you’ve learned.'],
    [icon('activity'),'Track reading strength','Follow how well you recognise each entry.'],
    [icon('dictionary'),'Practise what matters','Review familiar vocabulary when it’s due.']
  ]]];
  return [explore,
    ['Watch your knowledge grow','Use these symbols to filter entries and read the strength scale.',
      Object.entries(stages).map(([color,[title,description]])=>[growthIcon(color),title,description])],
    ['Track your progress','Reading strength shows how well you know an entry.',[
      [icon('book'),'Read stories','See how familiar words fit into new situations.'],
      [icon('check'),'Answer questions','Correct answers can raise your strength. Mistakes can lower it.'],
      [icon('activity'),'Check your progress','Open an entry to see its strength and when you last saw it.']
    ]],
    ['Keep practising','Revisit familiar entries to keep them fresh.',[
      [icon('short'),'Due for review','After a week away, an entry can be due for a recall check.'],
      [icon('dictionary'),'Practice','Start a session even when no reviews are due. On phones, check the due count in Filters.'],
      [icon('filters'),'Focus your practice','Practise up to ten entries matching your search and filters across all pages.']
    ]]];
}

export function progressionPages(){
  return [
    ['Your reading journey','Use the roadmap to explore your estimated HSK reading level.',[
      [icon('activity'),'Find your level','The marker shows your current progress towards the next whole level.'],
      [icon('book'),'Keep reading','Reading and practising vocabulary help build your reading strength.'],
      [icon('search'),'Explore the roadmap','Choose an HSK level to see its test and any saved results.']
    ]],
    ['Reach your milestones','Each whole HSK level has a milestone test.',[
      [icon('flag'),'Reach HSK 3','When you reach level 3, open its test here.'],
      [icon('short'),'Go at your own pace','The bar waits at the milestone. You can keep reading and practising.'],
      [icon('check'),'Pass the test','Passing HSK 3 lets your progress bar advance towards HSK 4.']
    ]],
    ['Prove what you’ve learned','Check how well you understand Chinese in context.',[
      [icon('dictionary'),'Read and respond','Read passages, answer questions and complete vocabulary exercises.'],
      [icon('bookmark'),'Take your time','Your answers are saved. Resume the test here when you’re ready.'],
      [icon('check'),'Review and retry','Review mistakes and try again. Your reading strength and past passes are safe.']
    ]]
  ];
}

function guideDialog(name,pages){
  const dialog=el('dialog',null,'library-guide');
  dialog.setAttribute('aria-label',name+' guide');
  const close=el('button',null,'library-quiet guide-close');
  close.setAttribute('aria-label','Close '+name+' guide');
  close.append(icon('close'));
  close.onclick=()=>dialog.close();
  const progress=el('p',null,'overline');
  const viewport=el('div',null,'guide-viewport');
  const content=el('div',null,'guide-pages');
  viewport.append(content);
  content.setAttribute('aria-live','polite');
  const footer=el('footer'),dots=el('div',null,'guide-dots');
  const back=el('button','Back','library-quiet'),next=el('button',null,'button');
  const slides=pages.map(([title,explanation,rows])=>{
    const slide=el('section');
    const intro=el('p');
    intro.append(...[explanation].flat());
    slide.append(el('h2',title),intro);
    const list=rows.length===3?slide:el('div',null,'guide-legend');
    if(list!==slide)slide.append(list);
    for(const [mark,label,description] of rows){
      const line=el('div',null,'guide-row'),copy=el('div');
      copy.append(el('strong',label),el('p',description));
      line.append(mark,copy);
      list.append(line);
    }
    content.append(slide);
    return slide;
  });
  let current=0;
  function show(index){
    if(index<0 || index>=pages.length)return;
    current=index;
    progress.textContent=name+' guide · '+(index+1)+' of '+pages.length;
    slides.forEach((slide,i)=>slide.setAttribute('aria-hidden',String(i!==index)));
    for(const [i,dot] of Array.from(dots.children).entries())dot.setAttribute('aria-current',String(i===index));
    back.disabled=index===0;
    next.textContent=index===pages.length-1?'Got it':'Next';
    viewport.scrollTop=0;
  }
  pages.forEach(([title],i)=>{
    const dot=el('button');
    dot.setAttribute('aria-label',title);
    dot.onclick=()=>show(i);
    dots.append(dot);
  });
  back.onclick=()=>show(current-1);
  next.onclick=()=>current===pages.length-1?dialog.close():show(current+1);
  footer.append(back,dots,next);
  dialog.append(close,progress,viewport,footer);
  swipe(dialog,'x',direction=>show(current-direction));
  dialog.onkeydown=event=>{
    if(event.key==='ArrowRight')show(current+1);
    if(event.key==='ArrowLeft')show(current-1);
  };
  show(0);
  dialog.onclose=()=>show(0);
  return dialog;
}

export function setupLibraryGuide(ui){
  setupGuide(ui,'stories','Library',libraryPages);
}

export function setupGuide(ui,route,name,buildPages){
  let seen=false;
  const endpoint='/api/'+name.toLowerCase()+'-guide';
  const key='dudian.guest.'+name.toLowerCase()+'Guide';
  ui.on(route,({root,signal,parts=[],onShow})=>{
    const help=root.querySelector('.library-help');
    if(!help)return;
    const dialog=guideDialog(name,buildPages(ui.guest));
    root.append(dialog);
    async function open(automatic){
      await ui.releaseReady;
      if((onShow && !root.isConnected) || signal.aborted || dialog.open || (automatic && seen))return;
      const blockingDialog=()=>document.querySelector('.avatar-reveal[open], .story-filters[open]')??document.querySelector('#beta-info');
      const blocker=blockingDialog();
      if(blocker?.open){
        blocker.addEventListener('close',()=>void open(automatic),{once:true,signal});
        return;
      }
      if(automatic){
        try{
          const saved=ui.guest?localStorage.getItem(key):(await ui.api(endpoint,undefined,signal)).seen;
          if((onShow && !root.isConnected) || signal.aborted || seen)return;
          if(saved){seen=true;return;}
          if(blockingDialog()?.open)return open(true);
        }catch(error){
          if(!signal.aborted)window.reportBrowserError?.(error);
          return;
        }
      }
      dialog.showModal();
      if(seen)return;
      seen=true;
      try{
        if(ui.guest)localStorage.setItem(key,'1');
        else await ui.api(endpoint,{},undefined,true);
      }catch{
        ui.notice('Couldn’t save your visit. The '+name+' guide may appear again.');
      }
    }
    help.onclick=()=>open(false);
    if(route!=='progression'||!parts.length){
      if(onShow)onShow(()=>void open(true));
      else void open(true);
    }
  });
}
