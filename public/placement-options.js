import {el} from './ui.js';
import {readKnowledgeFile,reviewedEntries} from './knowledge-file.js';

export function welcomeOptions(action){
  for(const [name,title,detail] of [
    ['beginner','I’m a complete beginner','Start from zero'],
    ['quick','Take a quick test','About 5 minutes'],
    ['continue','Take a placement test','25–30 minutes'],
    ['import','Import your progress','From another learning app']
  ]){
    const card=action('',name);
    card.append(el('strong',title),el('span',detail));
  }
}

export function quickGrid(panel,actions,state,action,save){
  const grid=el('div',null,'quick-grid');
  const all=el('button','Select all');
  const cards=state.grid;
  const mask=()=>cards.reduce((bits,c,i)=>c.selected?bits|(1<<i):bits,0);
  function refresh(){
    cards.forEach((card,i)=>grid.children[i].setAttribute('aria-pressed',String(card.selected)));
    all.textContent=cards.every(c=>c.selected)?'Clear all':'Select all';
  }
  for(const card of cards){
    const tile=el('button',card.text);
    tile.lang='zh-Hans';
    tile.style.setProperty('--length',Math.max(3,Array.from(card.text).length));
    tile.onclick=()=>{card.selected=!card.selected;refresh();save(mask());};
    grid.append(tile);
  }
  all.onclick=()=>{
    const checked=!cards.every(c=>c.selected);
    cards.forEach(c=>c.selected=checked);
    refresh();
    save(mask());
  };
  refresh();
  panel.append(el('p','Round '+state.round+' of 3 · Choose the characters and words you recognize.'),grid);
  actions.append(all);
  action('Continue','continue',mask).classList.add('primary');
}

export function importPicker(panel,preview){
  const input=el('input'),status=el('div',null,'placement-file-status');
  input.type='file';
  input.accept='.csv,.json,.apkg,.colpkg';
  input.setAttribute('aria-label','Choose a progress file');
  status.setAttribute('aria-live','polite');
  panel.append(el('p','Choose a Dudian CSV, Hanly JSON or Anki deck with review history.'),input,status);
  let active;
  input.onchange=async()=>{
    active?.abort();
    active=new AbortController();
    const {signal}=active,file=input.files[0];
    if(!file)return;
    status.replaceChildren(el('p','Reading file…'));
    try{
      const data=await readKnowledgeFile(file,signal);
      if(signal.aborted)return;
      status.replaceChildren();
      const message=el('p');
      const submit=async entries=>{
        status.append(message);
        if(!entries.some(e=>e.score!==null)){
          message.textContent='No eligible scores. Choose a different file or card type.';
          return;
        }
        message.textContent='Estimating your level…';
        try{await preview(entries);}
        catch(error){message.textContent=error.message;}
      };
      if(!data.templates)return await submit(data.entries);
      if(!data.history)throw Error('Export this Anki deck with Include Scheduling Information enabled.');
      const templates=data.templates.filter(t=>t.entries.length);
      if(!templates.length)throw Error('No reviewed Chinese cards found. Choose another deck.');
      if(templates.every(t=>t.selected))return await submit(reviewedEntries(templates));
      status.replaceChildren(el('p','Which cards show Chinese and ask for its meaning?'));
      for(const template of templates){
        const label=el('label'),check=el('input');
        check.type='checkbox';
        check.checked=template.selected;
        check.onchange=()=>template.selected=check.checked;
        label.append(check,document.createTextNode(template.name+' · '+template.example));
        status.append(label);
      }
      const next=el('button','Continue');
      next.onclick=()=>submit(reviewedEntries(templates));
      status.append(next);
    }catch(error){
      if(!signal.aborted)status.replaceChildren(el('p',error.message));
    }
  };
  return ()=>active?.abort();
}
