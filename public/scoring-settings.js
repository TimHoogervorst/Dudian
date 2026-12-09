import {api,el,ui} from './ui.js';

const endpoint='/api/reader-preferences/scoring';

function scoringSwitch(label){
  const button=el('button',null,'appearance-switch');
  button.type='button';
  button.setAttribute('role','switch');
  button.append(el('span',null,'switch-track'),el('span',label));
  return button;
}

export async function scoringSettings({root,signal,onLeave}){
  let saved=await api(endpoint,undefined,signal);
  if(signal.aborted)return;
  const section=el('section',null,'settings-group');
  const card=el('div',null,'settings-card');
  const header=el('div',null,'scoring-heading');
  const reset=el('button','Back to defaults','button');
  const toggle=scoringSwitch('Enable custom scoring');
  header.append(toggle,reset);
  const controls=el('fieldset',null,'scoring-controls');
  controls.setAttribute('aria-label','Custom scoring options');
  const inputs=[];
  const activities=[];
  let pending;
  function display(selection=saved){
    toggle.setAttribute('aria-checked',String(saved.enabled));
    toggle.disabled=reset.disabled=Boolean(pending);
    controls.disabled=!saved.enabled || Boolean(pending);
    section.classList.toggle('scoring-locked',!saved.enabled);
    for(const input of inputs){
      input.checked=selection[input.name]===Number(input.value);
    }
    for(const button of activities)button.setAttribute('aria-checked',String(saved[button.name]));
  }
  async function save(patch){
    if(pending)return;
    pending=api(endpoint,patch);
    display({...saved,...patch});
    try{saved=await pending;}
    catch(error){if(!signal.aborted)ui.notice(error.message);}
    finally{pending=undefined;if(!signal.aborted)display();}
  }
  onLeave(()=>pending);
  for(const [activity,title] of [['story','Library'],['practice','Dictionary']]){
    const block=el('section',null,'scoring-activity scoring-'+activity);
    block.append(el('h3',title));
    for(const [outcome,label,values] of [
      ['Loss','When incorrect',[2,1.5,1,0]],['Gain','When correct',[0.5,1,1.5,2]]
    ]){
      const key=activity+outcome;
      const group=el('div',null,'scoring-options');
      group.setAttribute('role','radiogroup');
      group.setAttribute('aria-label',title+' · '+label);
      group.append(el('span',label,'scoring-outcome-label'));
      for(const value of values){
        const button=el('label',null,'scoring-option');
        const input=el('input');
        input.type='radio';input.name=key;input.value=String(value);
        input.setAttribute('aria-label',value===0?'No loss':value+' times the standard '+outcome.toLowerCase());
        const face=el('span',value+'×');
        input.onchange=()=>save({[key]:value});
        inputs.push(input);button.append(input,face);group.append(button);
      }
      block.append(group);
    }
    controls.append(block);
  }
  for(const [key,title] of [['comprehension','Show comprehension questions'],['wordReview','Show Word Review']]){
    const button=scoringSwitch(title);
    button.name=key;
    button.onclick=()=>save({[key]:!saved[key]});
    activities.push(button);controls.append(button);
  }
  const dialog=el('dialog',null,'beta-dialog scoring-dialog');
  const title=el('h2','Enable custom scoring');
  title.id='scoring-dialog-title';dialog.setAttribute('aria-labelledby',title.id);
  const description=el('div');
  description.append(
    el('p','Dudian’s default scoring is designed to give you steady, fair progress as you read and practice.'),
    el('p','But we understand that everyone learns differently. With custom scoring, you can choose how many points you gain for a correct answer or lose for an incorrect one.'),
    el('p','You can also choose whether stories include end-of-chapter comprehension questions and Word Review activities.')
  );
  description.id='scoring-dialog-copy';dialog.setAttribute('aria-describedby',description.id);
  const actions=el('div',null,'scoring-dialog-actions');
  const cancel=el('button','×','scoring-close'),confirm=el('button','I understand','button');
  cancel.setAttribute('aria-label','Close dialog');
  confirm.autofocus=true;
  cancel.onclick=()=>dialog.close();
  confirm.onclick=()=>{dialog.close();void save({enabled:true});};
  actions.append(confirm);dialog.append(title,cancel,description,actions);
  toggle.onclick=()=>{
    if(!saved.enabled && !saved.confirmed)dialog.showModal();
    else void save({enabled:!saved.enabled});
  };
  reset.onclick=()=>save({reset:true});
  card.append(header,controls,dialog);
  section.append(el('h2','Scoring preferences'),card);
  display();root.append(section);
}
