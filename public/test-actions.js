import {api,el,link,ui} from './ui.js';
export function testActions(level,retake){
  const row=el('div',null,'test-actions');
  const label=el('span','Checking test…');
  label.setAttribute('role','status');
  row.append(label);
  async function refresh(){
    try{
      const next=await api('/api/milestone-tests/preparation?level='+level);
      if(!row.isConnected)return;
      if(next.attempt){ready(next.attempt);return;}
      if(!next.available){
        label.textContent='Waiting for more reading material for this milestone.';
        row.replaceChildren(label);
        return;
      }
      const start=el('button',retake?'Retake test':'Take test');
      start.onclick=async()=>{
        start.disabled=true;
        try{
          const {id}=await api('/api/milestone-tests',{level});
          if(row.isConnected)location.hash='#/milestone/'+id;
        }catch(error){ui.notice(error.message);await refresh();}
      };
      row.replaceChildren(start);
    }catch(error){if(row.isConnected)label.textContent=error.message;}
  }
  function ready(test){
    const start=test.status==='ready';
    const action=retake?(start?'Retake test':'Continue retake'):(start?'Take test':'Continue test');
    row.replaceChildren(link(action,'#/milestone/'+test.id,'button'));
    const remove=el('button','Delete current test');
    remove.onclick=async()=>{
      if(!start&&!window.confirm('Delete this test and its saved answers?'))return;
      remove.disabled=true;
      try{await api('/api/milestone-tests/'+test.id+'/discard',{});await refresh();}
      catch(error){remove.disabled=false;ui.notice(error.message);}
    };
    row.append(remove);
  }
  queueMicrotask(refresh);
  return row;
}
