import {api,el,ui} from './ui.js';
import {portrait} from './account.js';

export async function revealAvatars(root){
  try{
    const {pending}=await api('/api/profile/unlocks');
    if(!pending.length || !root.isConnected || document.querySelector('.avatar-reveal'))return;
    const dialog=el('dialog',null,'avatar-reveal');
    const heading=el('h2',pending.length===1?'You unlocked '+pending[0].name+'!':'You unlocked '+pending.length+' characters!');
    heading.id='avatar-reveal-title';
    dialog.setAttribute('aria-labelledby',heading.id);
    const choices=el('div',null,'reveal-choices');
    for(const {id,name} of pending){
      const choice=el('button','Use '+name);
      choice.prepend(portrait(id));
      choice.onclick=()=>finish(id);
      choices.append(choice);
    }
    const keep=el('button','Keep current avatar','button');
    keep.onclick=()=>finish();
    dialog.oncancel=event=>{event.preventDefault();finish();};
    let saving=false;
    async function finish(avatar){
      if(saving)return;
      saving=true;
      const buttons=dialog.querySelectorAll('button');
      buttons.forEach(b=>b.disabled=true);
      try{
        await api('/api/profile/unlocks',{through:pending.at(-1).step,avatar});
        if(avatar){
          window.dispatchEvent(new CustomEvent('avatar-selected',{detail:avatar}));
        }
        dialog.close();
        dialog.remove();
      }catch(error){
        saving=false;
        buttons.forEach(b=>b.disabled=false);
        status.textContent=error.message;
      }
    }
    const status=el('p');
    status.setAttribute('role','status');
    dialog.append(heading,choices,keep,status);
    root.append(dialog);
    dialog.showModal();
  }catch(error){if(root.isConnected)ui.notice(error.message);}
}
