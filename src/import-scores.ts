import {entryKind} from './catalog.ts';
import {HttpError} from './store.ts';
import type {ImportedReadingEntry} from './knowledge-import.ts';

// Translate requests from older Settings clients at the HTTP boundary.
function legacyImport(input: unknown) {
  const legacy = Array.isArray(input);
  const request = legacy ? {scores:input,source:'characters',includeEstimates:false} : input;
  if (!request || typeof request!=='object' || !('scores' in request) || !Array.isArray(request.scores) ||
      !('source' in request) || (request.source!=='characters' && request.source!=='anki' && request.source!=='hanly') ||
      !('includeEstimates' in request) || typeof request.includeEstimates!=='boolean') throw new HttpError(400,'Invalid import request.');
  const entries:ImportedReadingEntry[] = [];
  const unscored = 'unscoredWords' in request ? request.unscoredWords : [];
  if (!Array.isArray(unscored) || (unscored.length && request.source!=='hanly') ||
      unscored.some(text=>typeof text!=='string' || !/^\p{Script=Han}{2,}$/u.test(text))) throw new HttpError(400,'Invalid unscored word list.');
  for (const row of request.scores) {
    if (!Array.isArray(row) || row.length !== 2) throw new HttpError(400,'Invalid character score.');
    const [text,score] = row;
    if (typeof score !== 'number' || !Number.isFinite(score) || score < -6 || score > 20 ||
        typeof text !== 'string' || !/^\p{Script=Han}+$/u.test(text) ||
        (Array.from(text).length>1 && (request.source==='characters' || (request.source==='anki' && ![1,6].includes(score)))) ||
        (request.source==='hanly' && (score<0 || score>19.5 || !Number.isInteger(score*2))))
      throw new HttpError(400,'Invalid item or reading strength.');
    entries.push({kind:entryKind('word',text),text,score});
  }
  for (const text of unscored) entries.push({kind:'word',text,score:null});
  return {entries,legacy,includeEstimates:request.includeEstimates};
}

export function importScores(input:unknown) {
  const request = input && typeof input==='object' && !Array.isArray(input) && 'entries' in input
    ? {entries:input.entries,legacy:false,includeEstimates:'includeEstimates' in input ? input.includeEstimates : undefined}
    : legacyImport(input);
  if (!Array.isArray(request.entries) || typeof request.includeEstimates!=='boolean')
    throw new HttpError(400,'Invalid import request.');
  const entries = new Map<string,ImportedReadingEntry>();
  for (const entry of request.entries) {
    if (!entry || typeof entry!=='object') throw new HttpError(400,'Invalid reading entry.');
    const {kind,text,score,estimated=false,saved=false} = entry;
    if (typeof saved!=='boolean' || typeof text!=='string' || !text || /[\u0000-\u001f]|^\s*[=+@-]/u.test(text) ||
        (!saved && !/^\p{Script=Han}+$/u.test(text)) || kind!==entryKind('word',text) ||
        typeof estimated!=='boolean' || (estimated && (kind!=='word' || score===null)) ||
        !(score===null && kind==='word' || typeof score==='number' && Number.isFinite(score) && score>=-6 && score<=20))
      throw new HttpError(400,'Invalid item or reading strength.');
    const previous = entries.get(text);
    if (previous && previous.score!==null) {
      if (score===null || (estimated && !previous.estimated)) continue;
      if (estimated===Boolean(previous.estimated) && previous.score>=score) continue;
    }
    entries.set(text,{kind,text,score,estimated,saved});
  }
  return {entries,legacy:request.legacy,includeEstimates:request.includeEstimates};
}
