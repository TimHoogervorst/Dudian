import {api,el,link,ui} from './ui.js';
import {displayLevel} from './reading-progress.js';
import {settled} from './reader-sync.js';
import {clearVisit} from './visit-cache.js';

const zone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
const send=(action,state,signal,home=false)=>api('/api/tutorial',{action,home,zone:zone(),run:state?.run,
  day:action==='dismiss'?state?.celebration:state?.day,step:state?.step},signal);
function button(label,fn,style='button'){
  const b=el('button',label,style);
  b.onclick=async()=>{
    b.disabled=true;
    try{await fn();}
    catch(error){ui.notice(error.message);}
    finally{b.disabled=false;}
  };
  return b;
}
function modal(root,title,copy,actions){
  const box=el('dialog',null,'beta-dialog lesson-dialog');
  box.setAttribute('aria-label',title);
  const avatar=el('img');
  avatar.src='/baobao-avatar.webp';avatar.alt='';
  box.append(avatar,el('h2',title),el('p',copy),...actions);
  box.onclose=()=>box.remove();
  root.append(box);
  box.showModal();
  return box;
}

async function start(s){
  const state=ui.tutorial=await send('start',s);
  if(state?.step==='read')ui.navigate('/introduction/'+state.stories[state.day-1].id);
  else returnHome();
}
function returnHome(){
  if(!location.hash||location.hash==='#/home')location.reload();
  else ui.navigate('/home');
}
function welcome(root,s){
  const box=modal(root,'Read your first Chinese story',
    'Meet Bāobāo in five short stories. Each day you’ll read a story and practise the characters you met. Try to finish within two weeks to keep them fresh in your memory. Take the time you need. We’ll save your place.',
    [button('Start My First Story',()=>start(s)),button('Skip tutorial',()=>{box.close();skip(root,s);},'text-link')]);
}
function skip(root,s){
  const box=modal(root,'Skip your introduction to Chinese?',
    'These five lessons teach absolute beginners to read their first stories. Skipping assumes you already know basic Chinese and raises your reading scores to HSK 0.5 if you’re below it.',
    [button('Continue tutorial',()=>{box.close();if(s.status==='welcome')welcome(root,s);}),
     button('Skip and start at HSK 0.5',async()=>{
       ui.tutorial=await send('skip',s);
       clearVisit();
       box.close();
       returnHome();
     },'text-link')]);
}

function next(s,label){
  const story=s.stories[s.day-1];
  if(s.status==='welcome')return button('Start My First Story',()=>start(s));
  if(s.step==='complete')return el('p','Day '+s.day+' complete · Come back tomorrow','overline');
  if(s.step==='read')return link(label??'Read today’s story','#/introduction/'+story.id,'button');
  const action=s.step==='review'?'Review yesterday’s characters':s.day===5?'Start final review':'Practise today’s characters';
  return button(label??(s.set?'Resume practice':action),async()=>{
    const updated=ui.tutorial=await send('exercise',s);
    if(updated?.set)ui.navigate('/exercises/'+updated.set);
    else returnHome();
  });
}

function journey(s){
  const panel=el('section',null,'lesson-path');
  const row=el('div',null,'lesson-days'),list=el('ol');
  function select(day){
    for(const [i,b] of [...row.children].entries())b.setAttribute('aria-pressed',String(i===day-1));
    list.replaceChildren();
    const story=s.stories[day-1];
    const steps=[];
    if(day>1)steps.push(['review','Review '+s.stories[day-2].count+' characters']);
    steps.push(['read','Read '+story.title],['practice',day===5?'Final review · all characters':'Practise '+story.count+' characters']);
    const current=s.step==='complete'?steps.length:steps.findIndex(([key])=>key===s.step);
    steps.forEach(([key,label],i)=>{
      const item=el('li');
      const done=day<s.day||day===s.day&&i<current;
      if(done){
        item.append('✓ ',key==='read'?link(label,'#/introduction/'+story.id,'text-link'):label);
      }else if(day===s.day&&key===s.step)item.append(next(s,label));
      else item.append(label);
      list.append(item);
    });
  }
  s.stories.forEach((story,i)=>{
    const b=button('Day '+(i+1),()=>select(i+1),'lesson-day');
    if(i+1<s.day||i+1===s.day&&s.step==='complete')b.classList.add('done');
    if(i+1===s.day)b.setAttribute('aria-current','step');
    row.append(b);
  });
  select(s.day);
  panel.append(el('h2','Your first steps'),row,list);
  return panel;
}
async function celebrate(root,s){
  const day=s.celebration;
  const graduated=s.status==='graduated';
  const correct=s.results?.filter(r=>r.correct).length;
  const missed=s.results?.filter(r=>!r.correct).map(r=>r.text).join(' ');
  const title=graduated?'You’ve completed your first adventure!':'Day '+day+' complete!';
  const copy=graduated?
    s.stories.length+' stories · '+s.stories.reduce((n,r)=>n+r.chapters,0)+' chapters · '+s.results.length+' characters discovered. You answered '+correct+' of '+s.results.length+' correctly. '+
    (missed?'Keep practising these characters in the Dictionary — '+missed+'. ':'You got every character right! ')+
    'Your current level is HSK '+displayLevel(s.level)+'. Read and practise to build strength toward your next milestone.':
    (s.day===day?'Come back tomorrow for “'+s.stories[day].title+'” or enjoy an extra story today.':
      'You’re ready to start “'+s.stories[day].title+'” now.');
  const box=modal(root,title,copy,[button(graduated?'Explore Progression':'Continue',async()=>{
    ui.tutorial=await send('dismiss',s,undefined,!!s.dashboard);
    box.close();
    if(graduated){clearVisit();ui.showGraduationGuide=true;ui.navigate('/progression');}
  })]);
  box.oncancel=e=>e.preventDefault();
}

export function tutorialAction(s){
  if(!s?.dashboard||s.step==='read'||s.step==='complete')return;
  return next(s);
}

export async function setupTutorial(){
  ui.tutorial=await send('view');
  if(!ui.tutorial)return;
  if(['welcome','graduated'].includes(ui.tutorial.status))history.replaceState(null,'','#/home');
  ui.on('settings-reading',({root})=>{
    if(ui.tutorial?.status==='active')root.append(button('Skip tutorial',()=>skip(root,ui.tutorial),'text-link'));
  });
  ui.on('summary',async({root,parts,signal})=>{
    if(!ui.tutorial||!parts[0]?.startsWith('first-story-'))return;
    const s=await send('view',null,signal);
    if(signal.aborted)return;
    ui.tutorial=s;
    if(s?.step!=='practice'||parts[0]!==s.stories[s.day-1].id)return;
    const box=modal(root,s.day===5?'Look how far you’ve come!':'Story complete!',
      s.day===5?'Review every character from your five stories. You can pause and come back at any time.':
      'Let’s practise the characters you just read.',[next(s),button('Later',()=>{box.close();returnHome();},'text-link')]);
  });
}

export async function tutorialPage(name,root,present,signal,refresh){
  if(!ui.tutorial||!['home','progression'].includes(name))return false;
  await settled();
  const s=await send('view',null,signal,name==='home');
  if(signal.aborted)return true;
  ui.tutorial=s;
  if(!s||name==='home')return false;
  if(s.status!=='active'){returnHome();return true;}
  root.classList.add('lesson-page');
  root.append(journey(s));
  present();
  await tutorialPrompts(root,signal,refresh);
  return true;
}

export async function tutorialPrompts(root,signal,refresh){
  const s=ui.tutorial;
  if(!s)return;
  await ui.releaseReady;
  if(signal.aborted)return true;
  if(s.status==='welcome')welcome(root,s);
  else if(s.celebration)await celebrate(root,s);
  const midnight=new Date();
  midnight.setHours(24,0,0,0);
  const timer=setTimeout(refresh,midnight.getTime()-Date.now()+100);
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  window.addEventListener('focus',()=>{if(!root.querySelector('dialog[open]'))refresh();},{signal});
  return true;
}
