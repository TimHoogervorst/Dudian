import {localSummary} from '../visit-cache.js';
import {hasPending,settled} from '../reader-sync.js';
import {summaryHeading} from '../summary-heading.js';
import {storyRating} from '../feedback.js';
import {showBadges} from '../badges.js';
import {startWordReview} from './flashcards.js';
import {icon} from '../icons.js';
import {el} from '../ui.js';
import {phoneNavigation,storyStops} from '../story-navigation.js';

function storyTags(result,signal){
  const row=el('div',null,'summary-tags');
  const level=result.difficulty;
  const label=level[0].toUpperCase()+level.slice(1);
  const tags=[{label,detail:result.award
    ?result.focusPoints+' base points per focus item per eligible chapter ('+result.focusRate+'× the Medium rate).'
    :label+' story difficulty.'}];
  if(!result.award && !result.quiz && !result.wordReview)tags.push({label:'No questions answered',detail:'This reading had no graded answers.'});
  if(result.award){
    const {base,multiplier,penalties,awarded,incorrect}=result.award;
    const points=new Intl.NumberFormat(undefined,{maximumFractionDigits:3});
    const flawless=multiplier===1.2;
    const total=(result.quiz?.total??0)+(result.wordReview?.total??0);
    const correct=total-incorrect;
    const accuracy=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:1});
    const outcome=total?accuracy.format(correct/total)+' correct':'No questions answered';
    const reason=total?correct+' of '+total+' correct. Score multiplier '+multiplier+'×.':
      'No graded questions. Base points count at 1×.';
    const calculation=points.format(base)+' × '+multiplier+(penalties?' − '+points.format(penalties)+' in penalties':'');
    const limited=Math.abs(base*multiplier-penalties-awarded)>0.0005;
    tags.push({label:outcome,flawless,detail:reason+' '+calculation+' → '+points.format(awarded)+' net points'+(limited?' after item score limits':'')+'.'});
  }
  let active;
  function close(){
    if(!active)return;
    active.tip.hidden=true;
    active=null;
  }
  for(const [index,tag] of tags.entries()){
    const button=el('button',tag.label,'summary-tag'+(tag.flawless?' summary-tag-gold':''));
    button.type='button';
    const tip=el('span',tag.detail,'summary-tag-tip');
    tip.id='story-tag-tip-'+index;
    tip.setAttribute('role','tooltip');
    tip.hidden=true;
    button.setAttribute('aria-describedby',tip.id);
    function show(){close();tip.hidden=false;active={button,tip};}
    button.onpointerenter=e=>{if(e.pointerType==='mouse')show();};
    button.onfocus=show;
    button.onclick=show;
    button.onblur=()=>{if(active?.button===button)close();};
    row.append(button,tip);
  }
  row.onpointerleave=e=>{if(e.pointerType==='mouse' && document.activeElement!==active?.button)close();};
  document.addEventListener('pointerdown',e=>{if(!row.contains(e.target))close();},{signal});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close();},{signal});
  return row;
}
export function setup(ui) {
  const {el,api,link}=ui;
  ui.route('summary',async({root,parts,signal,present,libraryReturn='#/stories'})=>{
    const id=encodeURIComponent(parts[0]);
    const base='/api/stories/'+id;
    if(hasPending(base+'/')){
      const local=localSummary(base);
      root.append(el('h1',local?.title??'Story summary'));
      if(local?.total)root.append(el('p',local.correct+' of '+local.total+' recent comprehension answers correct'));
      root.append(el('p','Saving your reading and calculating results...'));
      present?.();
      await settled();
      if(signal.aborted)return;
    }
    const [{story},completion]=await Promise.all([api(base,undefined,signal),api(base+'/completion',undefined,signal)]);
    if(signal.aborted)return;
    const result=completion.finished?await api(base+'/summary',undefined,signal):null;
    if(signal.aborted)return;
    root.replaceChildren();
    root.dataset.storyVersion=story.version;root.dataset.storyTitle=story.title;
    const stops=storyStops(story);
    phoneNavigation(root,stops,stops.at(-1));
    if(!completion.finished){
      const chapters=stops.filter(stop=>stop.chapter!==undefined&&!stop.round);
      const reviews=stops.filter(stop=>stop.round);
      const metrics=[[chapters.filter(stop=>stop.done||completion.chapters.includes(stop.chapter)).length+'/'+chapters.length,'Chapters read']];
      if(reviews.length)metrics.push([reviews.filter(stop=>stop.done).length+'/'+reviews.length,'Word reviews complete']);
      root.append(summaryHeading('Story in progress',story.title,metrics,null,{celebrate:false}));
      const unfinished=stops.find(stop=>stop.chapter!==undefined && !stop.done && !completion.chapters.includes(stop.chapter));
      if(unfinished)root.append(link('Continue · '+unfinished.label,unfinished.href,'button'));
      return;
    }
    const metrics=[[result.chapters,result.chapters===1?'Chapter read':'Chapters read'],[result.distinctWords,'Distinct words']];
    if(result.quiz)metrics.push([result.quiz.correct+'/'+result.quiz.total,'Questions correct']);
    if(result.wordReview)metrics.push([result.wordReview.correct+'/'+result.wordReview.total,'Word cards correct']);
    const tools=el('div',null,'summary-heading-tools');
    tools.append(storyTags(result,signal),storyRating(parts[0],result.title,result.rating,
      rating=>api(base+'/rating',{rating}),signal));
    root.append(summaryHeading('Story complete',result.title,metrics,tools,
      {celebrate:!!result.award,points:result.award?.awarded}));
    showBadges(root,result.badges);
    const gains=el('section',null,'summary-panel');
    const gainHeading=el('div',null,'summary-section-heading');
    const total=result.characterGains.highlights.length+result.characterGains.otherCount;
    gainHeading.append(el('h2','Character progress'));
    if(total)gainHeading.append(el('span',total+(total===1?' character improved':' characters improved')));
    gains.append(gainHeading);
    const cards=el('div',null,'summary-characters');
    function characterCard(item){
      const card=link('','#/library/character/entry/'+encodeURIComponent(item.text),'summary-character');
      const glyph=el('strong',item.text);glyph.lang='zh-Hans';
      card.append(glyph,el('span',item.pinyin??''),el('b','+'+item.points+(item.points===1?' point':' points')));
      if(item.focus)card.append(el('small','Story focus'));
      return card;
    }
    cards.append(...result.characterGains.highlights.map(characterCard));
    if(cards.childElementCount)gains.append(cards);
    else gains.append(el('p','No character gains were recorded for this story.'));
    const others=result.characterGains.otherCount;
    if(others){
      const more=el('details',null,'summary-more');
      const toggle=el('summary','Show '+others+' more');
      const rest=el('div',null,'summary-characters');
      more.ontoggle=()=>{
        toggle.textContent=more.open?'Show fewer characters':'Show '+others+' more';
        if(more.open&&!rest.childElementCount)rest.append(...result.characterGains.others.map(characterCard));
      };
      more.append(toggle,rest);gains.append(more);
    }
    root.append(gains);
    const actions=el('div',null,'summary-actions');
    if(result.marked.length){
      const review=el('section',null,'summary-panel');
      review.append(el('h2','Words you marked'));
      const list=el('dl',null,'summary-words');
      for(const word of result.marked) {
        const row=el('div');
        const term=el('dt',word.text);term.lang='zh-Hans';term.prepend(icon('bookmark'));row.append(term);
        for(const sentence of word.sentences) {
          const example=el('dd',sentence);example.lang='zh-Hans';row.append(example);
        }
        list.append(row);
      }
      review.append(list);
      const practice=el('button','Review '+result.marked.length+(result.marked.length===1?' word':' words'),'button');
      practice.onclick=async()=>{
        practice.disabled=true;
        try{await startWordReview(result.marked.map(word=>word.text));}
        catch(error){ui.notice(error.message);}
        finally{practice.disabled=false;}
      };
      actions.append(practice);root.append(review);
    }else{
      root.append(el('p','You finished this story without marking a word as difficult.'));
    }
    actions.append(link('Back to Library',libraryReturn,result.marked.length?'summary-back':'button'));
    root.append(actions);
  });
}
