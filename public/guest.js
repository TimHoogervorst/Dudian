import {api,el,link,ui} from './ui.js';
import {answerFeedback,comprehensionChoices,gradeChoice,questionCard} from './question-card.js';

const bookmarkKey='dudian.guest.bookmark';
export function guestBookmark(){
  try{return JSON.parse(localStorage.getItem(bookmarkKey));}catch{return null;}
}
export function saveGuestPosition(id,position){
  localStorage.setItem(bookmarkKey,JSON.stringify({id,chapter:position.chapter,paragraph:position.paragraph}));
  return position;
}
export function guestPosition(story){
  const saved=guestBookmark();
  if(saved?.id===story.id && story.chapters[saved.chapter]?.paragraphs[saved.paragraph])return {chapter:saved.chapter,paragraph:saved.paragraph};
  return {chapter:0,paragraph:0};
}
export function guestAccountPrompt({root}){
  root.append(el('h1','Track your reading progress'),
    el('p','See which characters you know, get story and practice recommendations based on what you read, and take HSK milestone tests.'),
    link(ui.accountLabel,'/login?account','button'));
}
export function guestNotice(){
  const note=el('aside',null,'guest-note');
  const copy=el('p');
  copy.append(link(ui.accountLabel==='Sign in'?'Sign in':'Create an account','#/progression'),' to track the characters you learn and get stories picked for you.');
  note.append(copy);
  const close=el('button','×','guest-note-close');
  close.setAttribute('aria-label','Dismiss account invitation');
  close.onclick=()=>{localStorage.setItem('dudian.guest.dismissed','1');note.remove();};
  note.append(close);
  return note;
}
export function guestChapter({root,story,position,chapter,controls,signal}){
  const id=encodeURIComponent(story.id);
  const section=el('section',null,'chapter-check');
  for(const [index,q] of (chapter.questions??[]).entries()){
    const options=q.choices;
    const {card}=questionCard({number:index+1,total:chapter.questions.length,title:q.prompt,signal});
    const choices=comprehensionChoices(options);
    options.forEach((text,choice)=>{
      const button=el('button',text);
      button.onclick=async()=>{
        const buttons=[...choices.children];
        for(const b of buttons)b.disabled=true;
        try{
          const {correct}=await api('/api/guest/check',{id:story.id,chapter:position.chapter,question:q.index,choice},signal);
          buttons.forEach((b,i)=>gradeChoice(b,i,choice,correct));
          card.append(answerFeedback(options,choice,correct));
        }catch(error){if(!signal.aborted){for(const b of buttons)b.disabled=false;ui.notice(error.message);}}
      };
      choices.append(button);
    });
    card.append(choices);section.append(card);
  }
  const last=position.chapter===story.chapters.length-1;
  const next=link(last?'Finish story':'Next chapter',last?'#/summary/'+id:'#/read/'+id+'/'+(position.chapter+1),'button');
  if(last){
    const finish=async event=>{
      event.preventDefault();
      try{await api('/api/story-activity',{storyId:story.id,event:'finish'});if(!signal.aborted)location.hash=next.hash;}
      catch(error){ui.notice(error.message);}
    };
    next.onclick=finish;
    const dockNext=root.querySelector('.story-dock a:last-child');
    if(dockNext?.hash===next.hash){
      dockNext.setAttribute('aria-label','Finish story');dockNext.title='Finish story';dockNext.onclick=finish;
    }
  }
  section.append(next);
  controls.after(section);
}
export async function guestSummary({root,parts,signal}){
  const storyId=parts[0];
  const [{story},status]=await Promise.all([api('/api/guest/stories/'+encodeURIComponent(storyId),undefined,signal),
    api('/api/story-activity',{storyId,event:'status'},signal)]);
  root.dataset.storyTitle=story.title;
  if(guestBookmark()?.id===storyId)localStorage.removeItem(bookmarkKey);
  root.append(el('h1','End of story'),link('Explore more stories','#/stories','button'),link('Back to reading desk','#/home','text-link'));
  if(!status.finished)return;
  const rating=el('section',null,'summary-rating'),choices=el('div',null,'rating-options');
  rating.append(el('span','Did you enjoy this story?'),choices);root.append(rating);
  for(const [value,text] of [['up','👍 Liked it'],['down','👎 Didn’t like it']]){
    const button=el('button',text);
    button.setAttribute('aria-pressed',String(status.rating===value));
    button.onclick=async()=>{
      for(const b of choices.children)b.disabled=true;
      try{await api('/api/story-activity',{storyId,event:'rating',rating:value});
        for(const b of choices.children)b.setAttribute('aria-pressed',String(b===button));}
      catch(error){ui.notice(error.message);}
      finally{for(const b of choices.children)b.disabled=false;}
    };
    choices.append(button);
  }
}
