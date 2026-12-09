import {catalog,type ItemKind} from './catalog.ts';
import {progressForScores,statusScores} from './strength.ts';

type Stored = {kind:ItemKind,text:string,score:number,estimated:boolean};
type WordReview = {text:string,current:number|null,incoming:number,result:number,estimated:boolean,
  level:number|null,reason:string,changed:boolean};

export type ImportedReadingEntry = {kind:ItemKind,text:string,score:number|null,estimated?:boolean,saved?:boolean};

export function planKnowledgeImport(stored:Stored[], entries:Map<string,ImportedReadingEntry>, clearedWords:Set<string>,gate:number) {
  const merged = new Map(stored.map(item=>[item.text,item]));
  const rows:{character:string,current:number|null,incoming:number}[] = [];
  const words:WordReview[] = [], changes:Stored[] = [];
  for (const {kind,text,score:incoming,estimated,saved} of entries.values()) {
    if (incoming===null || estimated) continue;
    if (kind==='word' && !saved && !catalog.hasDictionaryWord(text)) continue;
    const previous = merged.get(text);
    const current = previous?.score ?? null;
    const score = previous?.estimated ? incoming : Math.max(current ?? -Infinity,incoming);
    const changed = score!==current || previous?.estimated===true;
    if (changed) {
      const item = {kind,text,score,estimated:false};
      changes.push(item);
      merged.set(text,item);
    }
    if (kind==='character') rows.push({character:text,current,incoming});
    else words.push({text,current,incoming,result:score,estimated:false,level:catalog.wordLevel(text) ?? null,
      reason:'Imported reading strength',changed});
  }
  const directlySupported = progressForScores([...merged.values()].filter(item=>!item.estimated));
  const before = progressForScores(stored);
  const directTotal = progressForScores([...merged.values()]);
  // Restored estimates are optional and cannot raise the cutoff for new estimates.
  for (const {text,score:incoming,estimated,saved} of entries.values()) {
    if (!estimated || incoming===null || (!saved && !catalog.hasDictionaryWord(text))) continue;
    const previous=merged.get(text);
    if (!previous && clearedWords.has(text)) continue;
    const current=previous?.score ?? null;
    const changed=!previous || (previous.estimated && previous.score<incoming);
    if (changed) {
      const item:Stored={kind:'word',text,score:incoming,estimated:true};
      changes.push(item);
      merged.set(text,item);
    }
    words.push({text,current,incoming,result:changed?incoming:previous!.score,estimated:true,
      level:catalog.wordLevel(text) ?? null,reason:'Estimate saved in the export',changed});
  }
  // Freeze the cutoff before considering any inferred scores, including estimates from earlier files.
  if (rows.length || words.length) {
    for (const {text,level} of catalog.list('word')) {
      const previous = merged.get(text);
      if (entries.has(text) || (previous && !previous.estimated) || (!previous && clearedWords.has(text))) continue;
      if (level>directlySupported+0.25+1e-10) continue;
      const characters = Array.from(text);
      if (characters.some(c=>(merged.get(c)?.score ?? 0)<0)) continue;
      const farBelow = level+1<=directlySupported+1e-10;
      if (!farBelow && !(characters.every(c=>(merged.get(c)?.score ?? 0)>=statusScores.green) && characters.some(c=>entries.has(c)))) continue;
      const score = farBelow ? statusScores.green : statusScores.yellow;
      if (previous && previous.score>=score) continue;
      const item:Stored = {kind:'word',text,score,estimated:true};
      merged.set(text,item);
      changes.push(item);
      words.push({text,current:previous?.score ?? null,incoming:score,result:score,estimated:true,level,changed:true,
        reason:farBelow ? 'At least one full level below directly supported HSK' :
          characters.join(' + ')+' are Strong or Perfect · In file: '+characters.filter(c=>entries.has(c)).join(', ')});
    }
  }
  function projection(total:number) {
    const increased = total>before+1e-12;
    return {current:Math.min(before,gate),projected:increased ? total : Math.min(total,gate),
      covered:increased && total+1e-10>=gate ? Math.min(6,Math.floor(total+1e-10)) : 0,gate:!increased && total>gate ? gate : null};
  }
  return {rows,words,changes,directlySupported,directProgress:projection(directTotal),progress:projection(progressForScores([...merged.values()]))};
}
