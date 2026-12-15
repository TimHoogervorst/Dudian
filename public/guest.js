import {measure} from './timings.js';
import {api,el,link,ui} from './ui.js';
import {storyRating} from './feedback.js';
import {answerFeedback,comprehensionChoices,gradeChoice,questionCard} from './question-card.js';

const bookmarkKey='dudian.guest.bookmark';
export function guestBookmark(){
  try{return JSON.parse(localStorage.getItem(bookmarkKey));}catch{return null;}
}
export function guestVersion(id){
  const saved=guestBookmark();
  return saved?.id===id?'&version='+(saved.version??1):'';
}
export function saveGuestPosition(id,position,version){
  localStorage.setItem(bookmarkKey,JSON.stringify({id,version:version??(guestBookmark()?.id===id?guestBookmark().version:undefined),chapter:position.chapter,paragraph:position.paragraph}));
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
          const finish=measure('answer',Number.isInteger(q.correct));
          const request=api('/api/guest/check',{id:story.id,version:story.version,chapter:position.chapter,question:q.index,choice});
          if(Number.isInteger(q.correct))request.catch(()=>{});
          const correct=q.correct??(await request).correct;
          finish();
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
export async function guestSummary({root,parts,signal,libraryReturn='#/stories'}){
  const storyId=parts[0];
  const [{story},status]=await Promise.all([api('/api/guest/stories/'+encodeURIComponent(storyId)+'?focus=1'+guestVersion(storyId),undefined,signal),
    api('/api/story-activity',{storyId,event:'status'},signal)]);
  root.dataset.storyTitle=story.title;
  root.dataset.storyVersion=story.version;
  if(guestBookmark()?.id===storyId)localStorage.removeItem(bookmarkKey);
  const heading=el('header',null,'summary-heading');
  heading.append(el('p','End of story'),el('h1',story.title));
  if(status.finished)heading.append(storyRating(storyId,story.title,status.rating,
    rating=>api('/api/story-activity',{storyId,event:'rating',rating}),signal));
  root.append(heading,link('Explore more stories',libraryReturn,'button'),link('Back to reading desk','#/home','text-link'));
}
