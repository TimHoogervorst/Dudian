import {save} from './reader-sync.js';
import {measure} from './timings.js';
import {api,el,link,phoneLayout,ui} from './ui.js';
import {tapMatching} from './tap-matching.js';

import {formats} from './practice-formats.js';
import {illustratePractice} from './tutorial-art.js';
export {choicePrompt,matching} from './practice-formats.js';

document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.repeat||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  if(!/^[1-6]$|^Escape$/.test(event.key)||event.target.closest?.('input,textarea,select,[contenteditable],dialog'))return;
  const controls=document.querySelector('.practice-controls.numbered');
  if(!controls?.practiceKey||controls.disabled||document.querySelector('dialog[open]'))return;
  event.preventDefault();
  controls.practiceKey(event.key);
});

function practiceMeter(header,counter,progress){
  const track=el('div',null,'round-track');
  const fill=el('div',null,'round-fill');
  fill.style.width=progress.value/progress.max*100+'%';
  track.append(progress,fill);
  header.append(track,counter);
  return value=>{
    progress.value=value;
    fill.style.width=value/progress.max*100+'%';
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const final=value===progress.max;
    for(let i=0;i<(final?16:8);i++){
      const spark=el('i');
      fill.append(spark);
      const angle=Math.random()*Math.PI*2;
      const radius=(final?46:28)*(0.6+Math.random()*.4);
      const flight=spark.animate([
        {transform:'scale(1)',opacity:1},
        {transform:'translate('+Math.cos(angle)*radius+'px,'+Math.sin(angle)*radius+'px) scale(.2)',opacity:0}
      ],{delay:i*16,duration:450,easing:'ease-out',fill:'both'});
      flight.onfinish=()=>spark.remove();
    }
  };
}

export function drawPractice(root,session,summary,present){
  root.replaceChildren();
  const dictionary=history.state?.dictionaryReturn??'#/library';
  if(session.emptyMessage){
    root.append(el('p',session.emptyMessage),link('Back to Dictionary',dictionary,'button'));
    return;
  }
  if(!session.exercise){summary(root,session);return;}
  const header=el('header',null,'card-heading');
  const tutorial=ui.tutorial?.set===session.id?ui.tutorial:null;
  header.append(tutorial?link('← My First Story','#/home','text-link'):link('← Dictionary',dictionary,'text-link'));
  const card=el('section',null,'recall-card practice-exercise');
  const format=formats[session.exercise.type];
  const counter=el('p','Exercise '+(session.index+1)+' of '+session.total,'overline');
  const progress=el('progress',null,'practice-progress');
  progress.setAttribute('aria-label','Exercises completed');
  progress.max=session.total;
  progress.value=session.index;
  if(tutorial){
    progress.max=session.targetCount;
    progress.value=session.targetsDone;
    progress.setAttribute('aria-label','Characters completed');
    counter.textContent=(tutorial.day===5&&tutorial.step==='practice'?'Final review':'Day '+tutorial.day)+' · '+session.targetsDone+' / '+session.targetCount+' characters';
  }
  const choice=session.exercise.type==='choice';
  // Keep the interaction fixed for this board, including across orientation changes.
  const tapPairs=!tutorial&&!choice&&session.answerKey&&matchMedia(phoneLayout).matches;
  const character=[...session.exercise.targets[0].text].length===1;
  const title=el('h1',!tutorial&&choice?'What does this '+(character?'character':'word')+' mean?':format.title);
  title.tabIndex=-1;
  let advanceMeter;
  if(tutorial){
    card.append(counter,progress);
    root.append(header,card);
  }else{
    card.classList.add('practice-stage');
    counter.textContent=(session.index+1)+' / '+session.total;
    header.firstChild.textContent='←';
    header.firstChild.setAttribute('aria-label','Back to Dictionary');
    advanceMeter=practiceMeter(header,counter,progress);
    card.append(header);
    root.append(card);
  }
  card.append(title);
  present?.();
  title.focus({preventScroll:true});
  const controls=el('fieldset',null,'practice-controls');
  if(!tutorial)controls.classList.add('numbered');
  controls.setAttribute('aria-label',format.title);
  card.append(controls);
  const status=el('p',null,'practice-status');
  status.setAttribute('role','status');
  card.append(status);
  async function submit(answers,retrying=false){
    if(controls.disabled)return;
    controls.disabled=true;
    try{
      const start=performance.now();
      if(session.answerKey&&!retrying){
        const finish=measure('answer',true);
        const local=session.answerKey.map((meaning,i)=>{
          const chosen=session.exercise.options[answers[i]];
          return {text:session.exercise.targets[i].text,chosen,meaning,correct:meaning===chosen};
        });
        status.textContent=showResult(local);
        advanceMeter?.(session.index+1);
        finish();
      }
      const {feedback,next}=await save('/api/practice/sets/'+session.id+'/submit',{
        index:session.index,answers,...(tapPairs?{tapPairs:true}:{}),zone:Intl.DateTimeFormat().resolvedOptions().timeZone
      });
      if(!card.isConnected)return;
      progress.value=tutorial?next.targetsDone:next.index;
      if(!session.answerKey){
        status.textContent=showResult(feedback);
        advanceMeter?.(next.index);
      }
      const missed=feedback.some(row=>!row.correct);
      const delay=missed?(feedback.length>1?3200:1650):850;
      async function advance(){
        if(!card.isConnected)return;
        try{
          const current=next.exercise?await api('/api/practice/sets/'+session.id+'/show',{zone:Intl.DateTimeFormat().resolvedOptions().timeZone}):next;
          if(card.isConnected)drawPractice(root,current,summary);
        }catch(error){
          if(!card.isConnected)return;
          const retry=el('button','Continue','button');
          retry.onclick=()=>{retry.remove();advance();};
          status.replaceChildren(error.message,' ',retry);
        }
      }
      setTimeout(advance,Math.max(0,delay-(performance.now()-start)));
    }catch(error){
      if(!card.isConnected)return;
      const retry=el('button','Retry','button');
      retry.onclick=()=>{retry.remove();controls.disabled=false;submit(answers,true);};
      status.replaceChildren(error.message,' ',retry);
    }
  }
  const showResult=tapPairs?tapMatching(controls,session.exercise,session.answerKey,submit)
    :format.render(controls,session.exercise,submit);
  if(tutorial?.day<5)illustratePractice(controls,session);
}
