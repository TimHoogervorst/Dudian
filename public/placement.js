import {api,el,ui} from './ui.js';
import {readerFrame,readingWord,addCheckmark,chapterHeading} from './reader-layout.js';
import {answerFeedback,comprehensionChoices,gradeChoice,questionCard} from './question-card.js';

const experience=[
  'I’m starting from zero',
  'I can read simple sentences',
  'I can follow everyday stories and conversations',
  'I can read comfortably across a range of topics',
  'I can follow complex arguments and pick up on subtle meanings',
];

function placementChapter(panel,state,index,word,select,action,actions,justAnswered){
  const current=index===state.chapters.length;
  const active=current&&word===(state.phase==='word');
  const passage=current?state.passage:state.chapters[index];
  const frame=readerFrame(panel,{title:'Placement chapters',dictionary:false});
  const chapters=state.passage?[...state.chapters,state.passage]:state.chapters;
  chapters.forEach((chapter,i)=>{
    const item=el('li');
    const entry=el('a',chapter?.title??'Chapter '+(i+1));
    entry.prepend(el('span',String(i+1),'chapter-number'));
    if(chapter){
      entry.href='#placement-chapter-'+(i+1);
      entry.onclick=event=>{event.preventDefault();select(i,false);};
    }
    if(i===index&&!word)entry.setAttribute('aria-current','page');
    if(i<state.chapters.length||i===state.chapters.length&&state.phase==='word')addCheckmark(entry);
    item.append(entry);frame.list.append(item);
    if(chapter?.wordReview&&(i<state.chapters.length||state.phase==='word')){
      const row=el('li'),review=el('a','Word review '+(i+1));
      review.href='#placement-review-'+(i+1);
      review.onclick=event=>{event.preventDefault();select(i,true);};
      if(i===index&&word)review.setAttribute('aria-current','page');
      if(i<state.chapters.length)addCheckmark(review);
      row.append(review);frame.list.append(row);
    }
  });
  if(word)frame.center.append(chapterHeading(passage.title,'Word review '+(index+1)));
  else frame.chapter(passage,{label:'Chapter '+(index+1)+' of up to 4',pinyin:passage.level<=2,audio:false});
  const aside=el('aside',null,'dictionary placement-decisions');
  aside.append(el('h2',word?'Word review':'Chapter check'),actions);
  frame.grid.append(aside);
  const trying=active?state.phase!=='reading':passage.answers.length>0;
  if(active&&!trying){
    action('Try the questions','questions');
    action('This is too difficult','hard');
  }else if(!word){
    const choice=el('button',passage.answersRecorded===false?'Chapter reviewed':trying?'✓ Try the questions':'✓ This is too difficult');
    choice.setAttribute('aria-pressed','true');choice.disabled=true;
    actions.append(choice);
  }
  if(!active){
    const back=el('button',state.phase==='result'?'Back to your result':'Return to current chapter');
    back.onclick=()=>select(null);actions.append(back);
  }
  let focus=frame.center.querySelector('h1');
  const answers=word?passage.wordReview.answers:passage.answers;
  const total=word?passage.wordReview.total:current?state.totalQuestions:answers.length;
  const cards=[...answers];
  if(active&&state.check)cards.push(state.check);
  cards.forEach((question,i)=>{
    const {prompt,options,readings,choice,correct}=question;
    if(!options){
      const old=el('section',null,'check-card');
      old.append(el('h2',prompt),el('p','Your answer · '+question.answer));
      frame.center.append(old);return;
    }
    function chinese(text,tokens,lang){
      if(lang==='en'){const span=el('span',text);span.lang='en';return span;}
      const span=el('span',null,'check-chinese');span.lang='zh-Hans';
      for(const token of tokens??[{text}])span.append(readingWord(token,!!tokens));
      return span;
    }
    const {card}=questionCard({number:i+1,total,title:chinese(prompt,readings?.[0],question.languages?.prompt),
      className:word?'check-card word-review-card':'check-card'});
    const choices=word?el('div',null,'check-choices'):comprehensionChoices(options);
    options.forEach((option,j)=>{
      const button=choice===undefined?action(word?option:'','answer',j):el('button',word?option:'');
      if(choice!==undefined){button.disabled=true;gradeChoice(button,j,choice,correct);}
      if(!word)button.append(chinese(option,readings?.[j+1],question.languages?.choices));
      choices.append(button);
    });
    card.append(choices);frame.center.append(card);
    if(choice!==undefined){
      const feedback=answerFeedback(options,choice,correct);
      if(question.evidence){
        const evidence=el('span',question.evidence);evidence.lang='zh-Hans';feedback.append(evidence);
      }
      card.append(feedback);
      if(active&&justAnswered&&i===answers.length-1)focus=feedback;
    }else if(!justAnswered)focus=card;
  });
  if(active&&word)actions.append(el('p',answers.length+' of '+total+' answered'));
  if(active&&!state.check&&state.phase!=='reading'){
    const next=action(!word&&passage.wordReview?'Continue to word review':'Continue placement','continue');
    frame.center.append(next);
  }
  focus.tabIndex=-1;focus.focus({preventScroll:true});focus.scrollIntoView({block:'start'});
}

export async function welcomeReader(root){
  let state=await api('/api/placement');
  if(state.phase==='done')return;
  document.body.classList.add('placing');
  const panel=el('section',null,'placement');
  root.replaceChildren(panel);
  let reviewing=null;
  let reviewWords=false;
  let justAnswered=false;
  let chosenStep;
  return new Promise(resolve=>{
    function draw(){
      if(state.phase==='done'){
        document.body.classList.remove('placing');
        resolve();
        return;
      }
      panel.replaceChildren();
      panel.className='placement';
      const actions=el('div',null,'placement-actions');
      function action(label,name,value){
        const button=el('button',label);
        button.onclick=async()=>{
          panel.inert=true;
          ui.notice('');
          try{
            state=await api('/api/placement',{revision:state.revision,action:name,value:typeof value==='function'?value():value});
            reviewing=null;
            justAnswered=name==='answer';
            panel.inert=false;
            draw();
          }catch(error){ui.notice(error.message);}
          finally{panel.inert=false;}
        };
        actions.append(button);
        return button;
      }
      function heading(text){
        const title=el('h1',text);
        title.tabIndex=-1;
        panel.append(title);
        title.focus();
      }
      const select=(i,word=false)=>{reviewing=i;reviewWords=word;justAnswered=false;draw();};
      if(state.passage||reviewing!==null){
        panel.className='placement-reader';
        placementChapter(panel,state,reviewing??state.chapters.length,reviewing===null?state.phase==='word':reviewWords,select,action,actions,justAnswered);
        return;
      }else if(state.phase==='welcome'){
        panel.classList.add('placement-welcome');
        heading('Welcome to ');
        panel.querySelector('h1').append(el('span','Dudian','welcome-name'));
        panel.append(el('p','Read a few short stories and answer questions about them. We’ll use your answers to suggest a starting level you can accept or adjust. Already know your level? Choose it yourself and start reading.'));
        action('Take the placement test','continue').classList.add('primary');
        action('Choose my own level','choose-level');
      }else if(state.phase==='experience'){
        heading('How much Chinese can you already read?');
        panel.append(el('p','Start from zero, or try up to four short chapters to find your starting level. Take your time.'));
        experience.forEach((text,i)=>action(text,'experience',i));
      }else if(state.phase==='result'||state.phase==='choose-level'){
        const result=state.result;
        panel.classList.add('placement-result');
        heading('Choose your starting level');
        if(result){
          const intro=el('p',(state.chapters.length?'Based on your test, we recommend starting at ':'We suggest starting at ')+result.level.toFixed(1)+'.');
          if(result.confident)intro.className='placement-confident';
          panel.append(intro);
        }
        const label=el('label','Starting level'),slider=el('input');
        label.htmlFor=slider.id='placement-level';
        label.append(el('em','Drag to adjust'));
        slider.type='range';slider.min='0';slider.max='60';slider.step='1';slider.value=String(chosenStep??Math.round((result?.level??0)*10));
        const scale=el('div',null,'placement-scale');
        const rail=el('div',null,'placement-rail');
        rail.setAttribute('aria-hidden','true');
        for(let i=0;i<=6;i++){
          const tick=el('span',i?'HSK '+i:'0','placement-tick');
          tick.style.left=i/6*100+'%';rail.append(tick);
        }
        const bubble=el('span',null,'placement-value');
        rail.append(bubble);scale.append(rail,slider);
        panel.append(label,scale);
        let updateComparison;
        if(result){
          const {level,low,high,confident}=result;
          const recommendation=el('span',null,'placement-recommended');
          recommendation.style.left=level/6*100+'%';
          rail.prepend(recommendation);
          const summary=el('div',null,'placement-comparison');
          const range=el('section'),selection=el('section'),selected=el('strong');
          const note=el('p');note.setAttribute('aria-live','polite');
          range.append(el('h2','Estimated range'),el('strong',low.toFixed(1)+'–'+high.toFixed(1)),
            el('p',confident?'We’re confident about this range.':'This is a rough estimate.'));
          selection.append(el('h2','Your selection'),selected,note);
          summary.append(range,selection);panel.append(summary);
          updateComparison=chosen=>{
            selected.textContent=chosen.toFixed(1);
            note.textContent=chosen>high?'Stories at this level may include more unfamiliar characters.':chosen<low?'You’ll start with more familiar characters.':'Within your estimated range.';
          };
        }
        const confirm=action('','confirm',()=>Number(slider.value));
        confirm.classList.add('primary');
        slider.oninput=()=>{
          chosenStep=Number(slider.value);
          const chosen=chosenStep/10;
          slider.setAttribute('aria-valuetext','HSK '+chosen.toFixed(1));
          scale.style.setProperty('--position',chosen/6*100+'%');
          bubble.textContent=chosen.toFixed(1);
          confirm.textContent='Start reading at '+chosen.toFixed(1)+' →';
          updateComparison?.(chosen);
        };
        slider.oninput();
        const first=state.chapters.findIndex(Boolean);
        if(first>=0){
          const review=el('button','Review your chapters');
          review.onclick=()=>select(first);
          actions.append(review);
        }
      }
      panel.append(actions);
    }
    draw();
  });
}
