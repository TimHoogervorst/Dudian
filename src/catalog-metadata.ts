import {catalog} from './catalog.ts';
import {recoverCoverTokens} from './cover-text.ts';
import type {Story} from './store.ts';
import {sublevels} from './story-levels.ts';
import {storyFocusEntries} from './story-focus.ts';

// Estimate background difficulty from the 90th percentile of known character
// occurrences. A rare incidental character shouldn't set the whole story's level.
export function assignStoryLevel(story:Story){
  if(story.storyLevel!=null)return;
  const focus=new Set(storyFocusEntries(story.preview).filter(item=>item.strong).map(item=>item.text));
  for(const chapter of story.chapters)for(const char of chapter.focus??[])focus.add(char);
  const levels:number[]=[];
  for(const chapter of story.chapters)for(const token of chapter.paragraphs.flat()){
    if(token.cast)continue;
    for(const char of token.text){
      const level=sublevels.get(char);
      if(level!==undefined && !focus.has(char))levels.push(level);
    }
  }
  levels.sort((a,b)=>a-b);
  const floor=story.targetBand===undefined?0:story.targetBand-1;
  const ceiling=story.targetBand===undefined?6:Math.min(6,floor+0.9);
  story.storyLevel=Math.min(ceiling,Math.max(floor,levels[Math.ceil(levels.length*0.9)-1]??floor));
}

export function prepareCover(story:Story){
  if(story.cover && !story.cover.tokens)story.cover.tokens=recoverCoverTokens(story);
}

export function vocabularyCounts(story:Story){
  const counts=[0,0,0,0,0,0];
  for(const chapter of story.chapters)for(const paragraph of chapter.paragraphs)for(const token of paragraph){
    if(token.cast)continue;
    const level=catalog.wordLevel(token.entry??token.text);
    if(level)counts[level-1]++;
  }
  return counts;
}
