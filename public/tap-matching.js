import {el} from './ui.js';

export function tapMatching(card,exercise,answerKey,submit){
  const {targets,options}=exercise;
  const answers=targets.map(()=>-1);
  const board=el('div',null,'tap-board');
  const feedback=el('span',null,'tap-announcement');
  feedback.setAttribute('role','status');
  card.before(el('p','Tap a Chinese entry and its meaning in either order.','matching-instructions'));
  card.append(board,feedback);
  let selected=null;

  function select(tile){
    selected?.button.setAttribute('aria-pressed','false');
    selected=tile;
    selected?.button.setAttribute('aria-pressed','true');
  }
  function pick(tile){
    if(card.disabled||tile.button.disabled)return;
    if(!selected||selected.chinese===tile.chinese){
      select(selected===tile?null:tile);
      return;
    }
    const [row,meaning]=tile.chinese?[tile,selected]:[selected,tile];
    select(null);
    const correct=answerKey[row.index]===options[meaning.index];
    answers[row.index]=meaning.index;
    row.button.disabled=true;
    row.button.dataset.result=correct?'correct':'miss';
    const icon=el('span',correct?'✓':'×','tap-result');
    icon.setAttribute('aria-hidden','true');
    row.button.append(icon);
    if(correct)meaning.button.disabled=true;
    feedback.textContent=targets[row.index].text+' — '+(correct?'Correct':'Incorrect');
    if(!answers.includes(-1))submit(answers);
  }
  function tile(index,chinese){
    const button=el('button',chinese?null:options[index],chinese?'tap-chinese':'tap-meaning');
    button.setAttribute('aria-pressed','false');
    const entry={button,index,chinese};
    button.onclick=()=>pick(entry);
    board.append(button);
    return button;
  }
  targets.forEach(({text,pinyin},i)=>{
    const button=tile(i,true);
    const glyph=el('strong',text,'practice-glyph');
    glyph.lang='zh-Hans';
    // Measure both labels in the same grid cell so corrections cannot resize the board.
    const caption=el('span',null,'tap-caption');
    caption.append(el('span',pinyin,'recall-pinyin'),el('span',answerKey[i],'match-correction'));
    button.append(glyph,caption);
    tile(i,false);
  });
  return results=>{
    board.classList.add('completed');
    return results.filter(r=>r.correct).length+' of '+results.length+' correct';
  };
}
