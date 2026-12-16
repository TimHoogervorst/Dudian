import {save} from './reader-sync.js';
import {measure} from './timings.js';
import {api,el,link,ui} from './ui.js';

import {formats} from './practice-formats.js';
import {illustratePractice} from './tutorial-art.js';
export {choicePrompt,matching} from './practice-formats.js';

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
  const title=el('h1',format.title);
  title.tabIndex=-1;
  card.append(counter,progress,title);
  root.append(header,card);
  present?.();
  title.focus();
  const controls=el('fieldset',null,'practice-controls');
  controls.setAttribute('aria-label',format.title);
  card.append(controls);
  const status=el('p',null,'practice-status');
  status.setAttribute('role','status');
  card.append(status);
  async function submit(answers){
    if(controls.disabled)return;
    controls.disabled=true;
    try{
      const start=performance.now();
      if(session.answerKey){
        const finish=measure('answer',true);
        const local=session.answerKey.map((meaning,i)=>{
          const chosen=session.exercise.options[answers[i]];
          return {text:session.exercise.targets[i].text,chosen,meaning,correct:meaning===chosen};
        });
        status.textContent=showResult(local);
        finish();
      }
      const {feedback,next}=await save('/api/practice/sets/'+session.id+'/submit',{
        index:session.index,answers,zone:Intl.DateTimeFormat().resolvedOptions().timeZone
      });
      if(!card.isConnected)return;
      progress.value=tutorial?next.targetsDone:next.index;
      if(!session.answerKey)status.textContent=showResult(feedback);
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
    }catch(error){ui.notice(error.message);controls.disabled=false;}
  }
  const showResult=format.render(controls,session.exercise,submit);
  if(tutorial?.day<5)illustratePractice(controls,session);
}
