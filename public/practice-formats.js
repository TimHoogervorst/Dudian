import {el} from './ui.js';

function written(item){
  const glyph=el('strong',item.text,'practice-glyph');
  glyph.lang='zh-Hans';
  const label=el('span',null,'practice-reading');
  label.append(glyph,el('span',item.pinyin,'recall-pinyin'));
  return label;
}
export function choicePrompt(card,exercise,listen){
  card.append(written(exercise.targets[0]));
  if(exercise.exampleWord){
    const word=el('div',null,'practice-word');
    word.lang='zh-Hans';
    for(const c of exercise.exampleWord)word.append(c===exercise.targets[0].text?el('strong',c):c);
    card.append(word);
  }
  if(listen)card.append(listen);
  if(exercise.example){
    const {before,target,after}=exercise.example;
    const sentence=el('p',null,'recall-example');sentence.lang='zh-Hans';
    sentence.append(before,el('mark',target),after);
    card.append(sentence);
  }
}

function number(index){
  const badge=el('span',String(index+1),'practice-number');
  badge.setAttribute('aria-hidden','true');
  return badge;
}

function choice(card,exercise,submit){
  const item=exercise.targets[0];
  let listen;
  const voice=window.speechSynthesis?.getVoices().find(v=>v.localService&&/^(?:cmn|zh(?:[-_](?:CN|SG|Hans)|$))/i.test(v.lang));
  if(voice){
    listen=el('button','Listen','recall-example-button');
    listen.onclick=()=>{
      const speech=new SpeechSynthesisUtterance(item.text);
      speech.voice=voice;speech.lang=voice.lang;
      window.speechSynthesis.speak(speech);
    };
  }
  const modern=card.classList.contains('numbered');
  const prompt=modern?el('div',null,'practice-prompt'):card;
  if(modern){
    card.classList.add('choice-layout');
    prompt.style.setProperty('--length',String([...item.text].length));
    card.append(prompt);
  }
  choicePrompt(prompt,exercise,listen);
  const grid=el('div',null,'practice-options');
  exercise.options.forEach((meaning,index)=>{
    const button=el('button',meaning);
    if(modern){
      button.prepend(number(index));
      button.setAttribute('aria-keyshortcuts',String(index+1));
    }
    button.onclick=()=>submit([index]);
    grid.append(button);
  });
  card.append(grid);
  if(modern)card.practiceKey=key=>grid.children[Number(key)-1]?.click();
  return ([result])=>{
    exercise.options.forEach((meaning,i)=>{
      if(meaning===result.meaning)mark(grid.children[i],result.correct?'correct':'answer');
      else if(meaning===result.chosen)mark(grid.children[i],'miss');
    });
    return result.correct?'Correct':'Incorrect. The answer is '+result.meaning+'.';
  };
}

function mark(button,state){
  button.dataset.result=state;
  button.prepend(el('span',state==='miss'?'× ':'✓ ','practice-mark'));
}
export function matching(card,exercise,submit,draft){
  const modern=card.classList.contains('numbered');
  const board=el('div',null,'practice-board');
  if(modern)board.style.setProperty('--pairs',String(exercise.targets.length));
  const rows=el('div',null,'practice-pairs');
  const bank=el('div',null,'practice-bank');
  const check=el('button','Check','button');
  const cards=[],slots=[],homes=[],empty=[];
  let selected=null;
  function select(tile){
    selected?.setAttribute('aria-pressed','false');
    selected=tile;
    selected?.setAttribute('aria-pressed','true');
    if(modern)board.classList.toggle('placing-meaning',!!selected);
  }
  function place(tile,slot){
    if(!tile||card.disabled)return;
    const from=tile.parentElement;
    const displaced=slot.querySelector('.meaning-card');
    if(displaced===tile){select(null);return;}
    const before=tile.getBoundingClientRect();
    if(displaced){
      const home=homes[cards.indexOf(displaced)];
      (slots.includes(from)?from:home).append(displaced);
    }
    slot.append(tile);
    if(modern)homes.forEach((home,i)=>home.classList.toggle('assigned',cards[i].parentElement!==home));
    empty.forEach((button,i)=>button.hidden=!!slots[i].querySelector('.meaning-card'));
    select(null);
    check.disabled=empty.some(button=>!button.hidden);
    draft?.change(slots.map(slot=>cards.indexOf(slot.querySelector('.meaning-card'))));
    tile.focus({preventScroll:true});
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const after=tile.getBoundingClientRect();
      tile.animate([{transform:'translate('+(before.left-after.left)+'px,'+(before.top-after.top)+'px)'},{transform:'none'}],{duration:180,easing:'ease-out'});
    }
  }
  exercise.targets.forEach((item,i)=>{
    const row=el('div',null,'practice-pair');
    const slot=el('div',null,'practice-slot');
    const button=el('button','＋','empty-slot');
    button.setAttribute('aria-label','Place meaning for '+item.text);
    button.onclick=()=>place(selected,slot);
    slot.append(button);slots.push(slot);empty.push(button);
    const label=written(item);
    if(modern)label.prepend(number(i));
    row.append(label,slot);rows.append(row);
  });
  exercise.options.forEach((meaning,i)=>{
    const home=el('div',null,'meaning-home');
    const tile=el('button',meaning,'meaning-card');
    if(modern){
      tile.prepend(number(i));
      const copy=el('span',meaning,'assigned-label');
      copy.prepend(number(i));
      copy.setAttribute('aria-hidden','true');
      home.append(copy);
    }
    tile.setAttribute('aria-pressed','false');
    tile.onclick=()=>{
      if(selected&&selected!==tile&&slots.includes(tile.parentElement))place(selected,tile.parentElement);
      else select(selected===tile?null:tile);
    };
    tile.draggable=true;
    tile.ondragstart=event=>{
      if(card.disabled){event.preventDefault();return;}
      select(tile);event.dataTransfer.setData('text/plain',String(i));event.dataTransfer.effectAllowed='move';
    };
    tile.ondragend=()=>{select(null);slots.forEach(slot=>slot.classList.remove('over'));};
    // Touch browsers vary in native drag support. Track the finger over the same slots.
    let origin,ghost,hover,suppressClick=false;
    tile.addEventListener('click',event=>{
      if(suppressClick){event.stopImmediatePropagation();suppressClick=false;}
    },true);
    tile.onpointerdown=event=>{
      if(event.pointerType==='mouse'||card.disabled)return;
      suppressClick=false;
      origin={x:event.clientX,y:event.clientY};
      tile.setPointerCapture(event.pointerId);
    };
    tile.onpointermove=event=>{
      if(!origin)return;
      if(!ghost&&Math.hypot(event.clientX-origin.x,event.clientY-origin.y)<7)return;
      if(!ghost){
        ghost=tile.cloneNode(true);ghost.classList.add('drag-preview');
        ghost.setAttribute('aria-hidden','true');ghost.style.width=tile.offsetWidth+'px';
        document.body.append(ghost);select(tile);
      }
      ghost.style.left=event.clientX+'px';ghost.style.top=event.clientY+'px';
      hover?.classList.remove('over');
      hover=document.elementFromPoint(event.clientX,event.clientY)?.closest('.practice-slot');
      if(slots.includes(hover))hover.classList.add('over');
    };
    function finish(event){
      if(ghost){
        suppressClick=true;
        if(event.type==='pointerup'&&slots.includes(hover))place(tile,hover);
        hover?.classList.remove('over');ghost.remove();select(null);
      }
      origin=ghost=hover=null;
    }
    tile.onpointerup=tile.onpointercancel=finish;
    cards.push(tile);homes.push(home);home.append(tile);bank.append(home);
  });
  slots.forEach(slot=>{
    slot.ondragover=event=>{if(selected&&!card.disabled){event.preventDefault();slot.classList.add('over');}};
    slot.ondragleave=event=>{if(!slot.contains(event.relatedTarget))slot.classList.remove('over');};
    slot.ondrop=event=>{event.preventDefault();slot.classList.remove('over');place(selected,slot);};
  });
  check.disabled=true;
  if(modern)card.practiceKey=key=>{
    if(key==='Escape')return select(null);
    const i=Number(key)-1;
    if(!cards[i])return;
    if(selected)place(selected,slots[i]);
    else select(cards[i]);
  };
  check.onclick=()=>{select(null);submit(slots.map(slot=>cards.indexOf(slot.querySelector('.meaning-card'))));};
  board.append(rows,bank);
  if(modern)card.before(el('p','Drag a meaning to a slot, or select a meaning and then a row.','matching-instructions'));
  else card.append(el('p','Drag each meaning into its slot, or select a card and then a slot.'));
  card.append(board,check);
  if(draft){
    check.remove();
    draft.answers.forEach((answer,i)=>{if(answer>=0){slots[i].append(cards[answer]);empty[i].hidden=true;}});
  }
  return feedback=>{
    check.hidden=true;
    feedback.forEach((result,i)=>{
      const tile=slots[i].querySelector('.meaning-card');
      mark(tile,result.correct?'correct':'miss');
      if(!result.correct)slots[i].append(el('strong','✓ '+result.meaning,'match-correction'));
    });
    return feedback.filter(row=>row.correct).length+' of '+feedback.length+' correct';
  };
}
export const formats={
  choice:{title:'Choose the English meaning',render:choice},
  match:{title:'Match the meanings',render:matching}
};
