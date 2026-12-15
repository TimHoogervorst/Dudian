import {setupGuide,progressionPages} from '../library-guide.js';
import {testActions} from '../test-actions.js';
import {displayLevel} from '../reading-progress.js';
import {icon} from '../icons.js';
import {api,el,link,phoneLayout} from '../ui.js';

function phaseStatus(score,progress){
  if(score<=progress.passed)return progress.earnedPasses.includes(score)?'Passed':'Covered';
  if(score===progress.milestone)return 'Milestone reached';
  if(score===progress.passed+1)return 'Next phase';
  return 'Locked';
}

function hskScale(progress,filterButton){
  const {level}=progress;
  const scale=el('div',null,'roadmap-scale');
  scale.setAttribute('role','group');
  scale.setAttribute('aria-label','Select an HSK level to view its test. Current score '+displayLevel(level));
  scale.style.setProperty('--position',level/6*100+'%');
  const rail=el('div',null,'roadmap-rail');
  for(let i=0;i<=6;i++){
    const tick=filterButton(i,i?'HSK '+i:'0');
    tick.className='roadmap-tick';
    tick.dataset.phase=i?phaseStatus(i,progress):'Start';
    tick.style.setProperty('--step',i+1);
    tick.style.left=i/6*100+'%';
    if(level>=i)tick.classList.add('reached');
    if(i>0){
      const status=phaseStatus(i,progress);
      tick.setAttribute('aria-label','HSK '+i+' · '+status);
      if(status==='Locked'){
        tick.classList.add('locked');
        tick.append(icon('lock'));
      }
    }
    rail.append(tick);
  }
  rail.append(el('strong',displayLevel(level),'roadmap-marker'));
  scale.append(rail);
  return scale;
}

export function setup(ui){
  setupGuide(ui,'progression','Progression',progressionPages);
  ui.route('progression',async({root,signal,parts})=>{
    const progress=await api('/api/progression',undefined,signal);
    if(signal.aborted)return;
    const heading=el('h1','Progression','progression-heading');
    const filters=new Map();
    const test=el('section',null,'roadmap-test');
    test.setAttribute('aria-live','polite');
    const defaultLevel=progress.milestone??Math.min(6,progress.passed+1);
    function showTest(score){
      const status=phaseStatus(score,progress);
      const passed=status==='Passed';
      test.replaceChildren(el('h2','HSK '+score+' test'));
      if(status==='Locked'){
        test.append(el('p','Locked · Pass the HSK '+(score-1)+' test to unlock this phase.'));
        return;
      }
      if(status==='Next phase'){
        test.append(el('p','Next phase · Reach HSK '+score+' to take this test.'));
        return;
      }
      test.append(el('p',status==='Covered'?'Covered by prior knowledge · Optional test':passed?'Passed · Practice retake':'Milestone reached · Pass this test to continue.'),
        testActions(score,passed));
      for(const result of progress.summaries.filter(s=>s.level===score)){
        test.append(link('Review '+result.status+' test','#/milestone/'+result.id,'test-result-link'));
      }
    }
    function filterButton(score,label){
      const button=el('button',label);
      button.type='button';
      button.onclick=()=>{
        history.replaceState(history.state,'','#/progression/'+score);
        if(phone.matches && button.getAttribute('aria-expanded')==='true'){
          test.hidden=true;button.setAttribute('aria-expanded','false');
          history.replaceState(history.state,'','#/progression/'+score+'/closed');
        }else select(score);
      };
      filters.set(score,button);
      return button;
    }
    const phone=matchMedia(phoneLayout);
    let selected;
    phone.addEventListener('change',()=>select(selected),{signal});
    function select(score){
      selected=score;test.hidden=false;
      for(const [value,button] of filters){
        if(phone.matches)button.setAttribute('aria-expanded',String(value===score));
        else button.removeAttribute('aria-expanded');
      }
      test.style.setProperty('--step',score+1);
      if(phone.matches)filters.get(score).after(test);
      else scale.after(test);
      if(score>0)showTest(score);
      else test.replaceChildren(el('h2','Milestone tests'),el('p','Reach HSK 1 to unlock your first test.'));
      for(const [value,button] of filters)button.setAttribute('aria-pressed',String(value===score));
      scale.style.setProperty('--selected-position',score/6*100+'%');
    }
    const scale=hskScale(progress,filterButton);
    const help=el('button',null,'library-quiet library-help');
    help.title='Progression guide';
    help.setAttribute('aria-label','Open Progression guide');
    help.append(icon('help'));
    const header=el('header',null,'progression-header');
    header.append(heading,help);
    root.append(header,scale,test);
    const requested=Number(parts[0]);
    select(Number.isInteger(requested)&&requested>=0&&requested<=6?requested:defaultLevel);
    if(parts[1]==='closed' && phone.matches){
      test.hidden=true;
      filters.get(selected).setAttribute('aria-expanded','false');
    }
  });
}
