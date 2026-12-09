import {el,link} from './ui.js';
export function displayLevel(level){
  return level>0 && level<0.01?'<0.01':String(Math.floor(level*100+1e-10)/100);
}
export function projectionBar(current,projected){
  const start=Math.min(Math.floor(Math.min(current,projected)),5);
  const end=Math.max(start+1,Math.ceil(Math.max(current,projected)));
  const percent=value=>value/(end-start)*100+'%';
  const track=el('div',null,'hsk-progress-track');
  track.style.setProperty('--progress',percent(Math.min(current,projected)-start));
  const change=el('span',null,'hsk-projection');
  change.style.width=percent(Math.abs(projected-current));
  if(projected<current)change.classList.add('hsk-loss');
  track.append(change);
  const scale=el('div',null,'import-estimate-scale');
  scale.append(el('span','HSK '+start),el('span','HSK '+end));
  scale.setAttribute('aria-hidden','true');
  return [track,scale];
}
export function readingProgress(level,projected,state={},{linkToProgression=false}={}){
  const shown=linkToProgression && state.milestone?state.milestone:level;
  const start=Math.min(Math.floor(shown),state.milestone?state.milestone-1:5);
  const milestone=start+1;
  const panel=el('section',null,'hsk-progress');
  const heading=el('div',null,'hsk-progress-heading');
  const display=displayLevel(level);
  const title=el('h2','HSK reading progress');
  const destination=state.milestone?'#/progression/'+state.milestone:'#/progression';
  if(linkToProgression){
    const goal=link('HSK '+milestone+' progress',destination,'home-progress-link');
    if(state.milestone)goal.append(el('span','Take the test →','home-test-action'));
    title.replaceChildren(goal);
    heading.append(title);
  }else heading.append(title,el('strong',display));
  const track=el('div',null,'hsk-progress-track');
  track.setAttribute('role','meter');
  track.setAttribute('aria-label','Estimated HSK reading progress');
  track.setAttribute('aria-valuemin',String(start));track.setAttribute('aria-valuemax',String(milestone));
  track.setAttribute('aria-valuenow',String(shown));track.setAttribute('aria-valuetext','HSK '+displayLevel(shown)+' of '+milestone);
  track.style.setProperty('--progress',(shown-start)*100+'%');
  if(linkToProgression){
    panel.append(heading,track);
    return panel;
  }
  const labels=el('div',null,'hsk-progress-labels');
  labels.setAttribute('aria-hidden','true');
  for(const i of [start,milestone]){
    const tick=el('span',String(i));tick.style.left=(i-start)*100+'%';labels.append(tick);
  }
  panel.append(heading,track);
  if(state.milestone){
    const note=el('div',null,'hsk-milestone milestone-link');
    note.append(el('span','HSK '+state.milestone+' milestone reached'));
    note.append(link('View milestone →',destination));
    panel.append(note);
  }else{
    panel.append(labels);
    if(state.passed && state.earnedPasses?.includes(state.passed))panel.append(el('p','HSK '+state.passed+' passed','hsk-milestone'));
    else if(level<6)panel.append(el('p','Next milestone: HSK '+milestone,'hsk-milestone'));
  }
  if(projected!==undefined){
    const gain=Math.max(0,projected-level);
    const delta=gain>0 && gain<0.0001?'<0.0001':Number(gain.toFixed(4));
    const extension=el('span',null,'hsk-projection');
    extension.style.width=Math.min(gain,milestone-level)*100+'%';
    track.append(extension);
    panel.append(el('p','Estimated focus gain · +'+delta+' HSK','hsk-estimate'));
  }
  return panel;
}
