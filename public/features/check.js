import {remember} from '../visit-cache.js';
import {illustrateQuestion} from '../tutorial-art.js';
import {save} from '../reader-sync.js';
import {measure} from '../timings.js';
import {answerFeedback,comprehensionChoices,gradeChoice,questionCard} from '../question-card.js';
import {markCompleted,reviewHref} from '../reader-layout.js';

export function setup(ui){
  ui.route('check',({parts})=>ui.navigate('read/'+encodeURIComponent(parts[0])+'/'+Number(parts[1])));
}

export async function mountCheck(ui,context){
  const {el,api,link}=ui;
  const {story,position,signal,onLeave,aside,definition,controls}=context;
  const id=encodeURIComponent(story.id),chapter=position.chapter;
  const root=el('section',null,'inline-check');
  controls.after(root);
  const endpoint='/api/stories/'+id+'/check/'+chapter;
  let [state,{pinyin}]=await Promise.all([api(endpoint+'?instant',undefined,signal),api('/api/reader-preferences',undefined,signal)]);
  const visibleTranslations=new Set();
  let pending,sequence=0;
  onLeave(()=>pending);
  function chinese(item,interactive){
    if(item.lang==='en'){const span=el('span',item.en);span.lang='en';return span;}
    const span=el('span',null,'check-chinese');
    span.lang='zh-Hans';
    for(const token of item.tokens){
      const word=el('span',token.text);
      if(pinyin && token.pinyin){
        const ruby=el('ruby',token.text);
        ruby.append(el('rt',token.pinyin));
        word.replaceChildren(ruby);
      }
      if(token.meaning){
        const preview=()=>{
          const close=el('button','×','dictionary-close');
          close.setAttribute('aria-label','Close dictionary');
          close.onclick=()=>aside.classList.remove('has-word');
          definition.replaceChildren(el('strong',token.text,'dictionary-word'),el('p',token.pinyin,'dictionary-reading'),
            el('p',(token.generalMeaning?'General meaning · ':'')+token.meaning,'dictionary-meaning'),close);
          aside.classList.add('has-word');
        };
        word.className='quiz-word';
        word.onpointerenter=e=>{if(e.pointerType==='mouse')preview();};
        if(interactive){
          word.tabIndex=0;
          word.setAttribute('role','button');
          word.setAttribute('aria-label','Look up '+token.text);
          word.onfocus=word.onclick=preview;
          word.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();preview();}};
        }
      }
      span.append(word);
    }
    return span;
  }
  function render(focusIndex,action){
    markCompleted(context.root,state.completion.chapters);
    root.replaceChildren();
    async function act(input){
      if(pending)return;
      const q=state.questions[input.question];
      if(input.action==='answer' && q.choice===null && Number.isInteger(q.correct)){
        const finish=measure('answer',true);
        const turn=++sequence;
        q.choice=input.choice;
        const body={...input,question:q.questionIndex,questionVersion:state.questionVersion,zone:Intl.DateTimeFormat().resolvedOptions().timeZone};
        // Both flushes enqueue synchronously, before the answer.
        context.flushWordActions?.().catch(error=>ui.notice(error.message));
        context.flushActiveTime?.().catch(error=>ui.notice(error.message));
        const result=save(endpoint,body);
        if(state.questions.every(item=>item.choice!==null) && !state.completion.chapters.includes(chapter)){
          state.completion.chapters.push(chapter);
          state.next=story.chapters.findIndex((_,i)=>!state.completion.chapters.includes(i));
          state.completion.finished=state.next<0;
        }
        remember(endpoint+'?instant',state);
        render(input.question,input.action);
        finish();
        try{
          const confirmed=await result;
          if(signal.aborted)return;
          if(confirmed.questions.find(item=>item.questionIndex===q.questionIndex)?.choice!==input.choice)
            ui.notice('This question already had a saved answer. Showing the saved choice.');
          if(sequence===turn){
            state=confirmed;
            remember(endpoint+'?instant',state);
            render();
          }
        }catch(error){
          if(!signal.aborted){ui.notice(error.message);location.reload();}
        }
        return;
      }
      const buttons=root.querySelectorAll('button:enabled');
      buttons.forEach(b=>b.disabled=true);
      try{
        pending=(async()=>{
          if(input.action==='answer'){
            await context.flushWordActions?.();
            await context.flushActiveTime?.();
          }
          return save(endpoint,{...input,question:state.questions[input.question].questionIndex,questionVersion:state.questionVersion,zone:Intl.DateTimeFormat().resolvedOptions().timeZone});
        })();
        state=await pending;
        if(!signal.aborted){
          if(input.action==='english')visibleTranslations.add(input.question);
          render(input.question,input.action);
        }
      }catch(error){
        buttons.forEach(b=>b.disabled=false);
        if(!signal.aborted)ui.notice(error.message);
      }finally{pending=undefined;}
    }
    const comprehension=state.questions.filter(q=>!q.reviewRound);
    const firstReview=state.questions.findIndex(q=>q.reviewRound);
    state.questions.forEach((q,i)=>{
      if(q.reviewRound)return;
      const lesson=/^(first-story|extra-reading)-/.test(story.id);
      const illustrated=lesson&&ui.tutorial?.day<5;
      const question=lesson&&!illustrated?{...q.prompt,en:q.prompt.en
        .replace('the dog picture','the word “dog”').replace('Which picture','Which meaning')
        .replace('Which scene','Which description')}:q.prompt;
      const {card,prompt}=questionCard({number:i+1,total:comprehension.length,title:chinese(question,true),
        audio:[question,...q.choices].map(item=>item.lang==='en'?{text:item.en,lang:'en-US'}:{text:item.zh}),signal});
      const translation=el('details',null,'paragraph-translation check-translation');
      translation.lang='en';
      translation.open=visibleTranslations.has(i);
      const reveal=el('summary',translation.open?'Hide translation':'Show translation');
      translation.append(reveal);
      if(q.english)translation.append(el('div',q.prompt.en));
      reveal.onclick=e=>{
        if(pending){e.preventDefault();return;}
        if(!q.english){e.preventDefault();void act({action:'english',question:i});}
      };
      translation.ontoggle=()=>{
        if(!translation.isConnected)return;
        if(translation.open)visibleTranslations.add(i);
        else visibleTranslations.delete(i);
        reveal.textContent=translation.open?'Hide translation':'Show translation';
        for(const en of choices.querySelectorAll('small'))en.hidden=!translation.open;
      };
      if(q.prompt.lang!=='en')card.append(translation);
      const labels=q.choices.map(c=>c.lang==='en'?c.en:c.zh);
      const choices=comprehensionChoices(labels);
      q.choices.forEach((c,j)=>{
        const button=el('button');
        button.append(chinese(c,false));
        if(q.english && c.lang!=='en'){
          const en=el('small',c.en);en.lang='en';en.hidden=!translation.open;button.append(en);
        }
        button.disabled=q.choice!==null;
        if(q.choice!==null)gradeChoice(button,j,q.choice,q.correct);
        button.onclick=()=>act({action:'answer',question:i,choice:j});
        choices.append(button);
      });
      card.append(choices);
      if(illustrated)illustrateQuestion(prompt,choices,q.prompt.en,labels);
      if(q.choice!==null){
        const feedback=answerFeedback(labels,q.choice,q.correct);
        const evidence=el('span',q.evidence);evidence.lang='zh-Hans';feedback.append(evidence);
        card.append(feedback);
      }
      root.append(card);
      if(focusIndex===i){
        const focus=action==='english'?reveal:card.querySelector('.check-feedback')??prompt;
        if(focus!==reveal)focus.tabIndex=-1;
        focus.focus({preventScroll:true});
      }
    });
    if(firstReview>=0 && comprehension.every(q=>q.choice!==null)){
      if(comprehension.length)markCompleted(context.root,[chapter]);
      const review=state.questions.find(q=>q.reviewRound && q.choice===null);
      if(review)root.append(link('Continue to word review '+review.reviewRound+' →',reviewHref(story.id,chapter,review.reviewRound),'button'));
    }
    if(state.completion.chapters.includes(chapter)){
      const correct=comprehension.filter(q=>q.correct===q.choice).length;
      const result=comprehension.every(q=>q.choice!==null)?correct+' of '+comprehension.length+' comprehension questions correct':'Replacement questions are optional';
      root.append(el('p',comprehension.length?'Chapter finished · '+result:'Chapter finished'),
        state.completion.finished?link('Story summary →','#/summary/'+id,'button'):
          link('Continue to chapter '+(state.next+1)+' →','#/read/'+id+'/'+state.next,'button'));
    }
  }
  if(!signal.aborted)render();
}
