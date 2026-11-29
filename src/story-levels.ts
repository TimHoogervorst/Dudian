import {readFileSync} from 'node:fs';

const rows:string[]=JSON.parse(readFileSync(new URL('../data/story-sublevels.json',import.meta.url),'utf8'));
export const sublevels=new Map(rows.flatMap((row,step)=>[...row].map(char=>[char,step/10] as const)));

export const storyLevels=rows.map((_,step)=>{
  const band=Math.min(6,Math.floor(step/10)+1);
  const end=band*10-1;
  const reinforcement=step===0 || step>=end;
  const focusPool=reinforcement?rows.slice(0,step+1).join(''):rows.slice(step+1,Math.min(step+4,end)+1).join('');
  return {level:step/10,band,hskLabel:band,focusPool};
});

export function storyVocabulary(level:number){
  const step=level*10;
  const profile=storyLevels[step];
  if(!profile)return;
  const last=step===0?0:step<10?Math.min(9,step+5):profile.band*10-1;
  return {...profile,available:rows.slice(0,step+1).join(''),extra:rows.slice(step+1,last+1).join('')};
}
