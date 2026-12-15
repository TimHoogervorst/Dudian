import {api,el} from './ui.js';
import {displayLevel,projectionBar} from './reading-progress.js';

export function resetSettings(signal){
  const section=el('section',null,'settings-group');
  const card=el('div',null,'settings-card reset-settings');
  const selection={};
  const reset=el('button','Reset…','button');
  reset.disabled=true;
  const status=el('p');
  status.setAttribute('role','status');
  function choices(key,label,options){
    const group=el('fieldset');
    group.append(el('legend',label));
    const buttons=el('div',null,'account-actions');
    for(const [value,name] of options){
      const button=el('button',name);
      button.setAttribute('aria-pressed','false');
      button.onclick=()=>{
        selection[key]=value;
        for(const other of buttons.children){
          other.setAttribute('aria-pressed',String(other===button));
          other.classList.toggle('button',other===button);
        }
        reset.disabled=!(selection.level && selection.type);
        status.textContent='';
      };
      buttons.append(button);
    }
    group.append(buttons);
    return group;
  }
  const levels=choices('level','Level',[['all','All levels'],...[1,2,3,4,5,6].map(n=>[n,'HSK '+n])]);
  const types=choices('type','Type',[['library','Library'],['dictionary','Dictionary'],['both','Both']]);
  const dialog=el('dialog',null,'beta-dialog reset-dialog');
  const title=el('h2','Reset progress?');
  title.id='reset-progress-title';
  dialog.setAttribute('aria-labelledby',title.id);
  const details=el('div');
  details.id='reset-progress-details';
  dialog.setAttribute('aria-describedby',details.id);
  const actions=el('div',null,'account-actions');
  const cancel=el('button','×','reset-close');
  cancel.setAttribute('aria-label','Cancel reset');
  cancel.title='Cancel reset';
  cancel.autofocus=true;
  cancel.onclick=()=>dialog.close();
  const confirm=el('button','Confirm reset','button');
  actions.append(confirm);
  dialog.append(title,cancel,details,actions);
  let revision;
  reset.onclick=async()=>{
    levels.disabled=types.disabled=reset.disabled=true;
    status.textContent='Loading preview…';
    try{
      const result=await api('/api/progress-reset/preview',selection,signal);
      if(signal.aborted)return;
      revision=result.revision;
      const scope=selection.level==='all'?'all levels':'HSK '+selection.level;
      const target={library:'Library',dictionary:'Dictionary',both:'Library and Dictionary'}[selection.type];
      title.textContent='Reset '+target+' for '+scope+'?';
      details.replaceChildren();
      if(selection.type!=='library'){
        const estimate=el('div',null,'import-estimate reset-estimate');
        const caption=el('p','HSK reading progress ');
        caption.append(el('strong',displayLevel(result.current)+' → '+displayLevel(result.projected)));
        estimate.append(caption,...projectionBar(result.current,result.projected));
        details.append(estimate);
      }
      if(selection.type!=='dictionary'){
        const count=result.finished+result.inProgress;
        details.append(el('p',count?
          [result.finished && result.finished+' finished '+(result.finished===1?'story':'stories'),
            result.inProgress && result.inProgress+' in-progress '+(result.inProgress===1?'story':'stories')].filter(Boolean).join(' and ')+
            ' will return to unread. You’ll start each one from the beginning.':
          'There are no stories to restart.'));
      }
      if(selection.type!=='library'){
        details.append(el('p',result.entries+' dictionary '+(result.entries===1?'entry will become':'entries will become')+' Unseen.'));
      }else details.append(el('p','Your reading strength will stay the same.'));
      status.textContent='';
      dialog.showModal();
    }catch(error){if(!signal.aborted)status.textContent=error.message;}
    finally{levels.disabled=types.disabled=reset.disabled=false;}
  };
  dialog.oncancel=event=>{if(confirm.disabled)event.preventDefault();};
  dialog.onclose=()=>{if(!signal.aborted)reset.focus();};
  confirm.onclick=async()=>{
    confirm.disabled=cancel.disabled=true;
    try{
      await api('/api/progress-reset/confirm',{...selection,revision},signal);
      status.textContent='Progress reset.';
      location.reload();
    }catch(error){if(!signal.aborted)status.textContent=error.message;}
    finally{dialog.close();confirm.disabled=cancel.disabled=false;}
  };
  card.append(levels,types,reset,status,dialog);
  section.append(el('h2','Reset progress'),card);
  return section;
}
