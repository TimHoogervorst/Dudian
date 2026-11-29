import {catalog} from './catalog.ts';
import {recoverCoverTokens} from './cover-text.ts';
import type {Story} from './store.ts';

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
