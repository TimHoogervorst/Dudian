import {parseKnowledgeText,transferError} from './knowledge-formats.js';

function openDeck(file,signal,onRecognized) {
  return new Promise((resolve,reject) => {
    const worker = new Worker('/knowledge-worker.js');
    const stop = () => { clearTimeout(timeout); worker.terminate(); signal.removeEventListener('abort',cancel); };
    const cancel = () => { stop(); reject(new DOMException('Cancelled','AbortError')); };
    const timeout = setTimeout(() => { stop(); reject(transferError('timeout','This deck took too long to read. Try exporting a smaller deck without media.')); },60000);
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage = ({data}) => {
      if(data.recognized) {onRecognized('anki');return;}
      stop(); if (data.error) reject(transferError(data.reason,data.error)); else resolve(data.result);
    };
    worker.onerror = () => { stop(); reject(Error('Unable to open the deck reader.')); };
    worker.postMessage(file);
  });
}

export async function readKnowledgeFile(file,signal,recognized=()=>{},context={}){
  if(file.size>128*1024*1024)throw transferError('too_large','Choose a file under 128 MB. For Anki, export one deck without media.');
  const signature=new Uint8Array(await file.slice(0,4).arrayBuffer());
  signal.throwIfAborted();
  const zipped=signature[0]===80&&signature[1]===75;
  const text=zipped?'':await file.text();
  context.container=zipped?'zip':/^[\s\uFEFF]*[\[{]/u.test(text)?'json':'text';
  return zipped?openDeck(file,signal,recognized):parseKnowledgeText(text,recognized);
}

export function reviewedEntries(templates){
  const reviewed=new Map();
  for(const template of templates.filter(t=>t.selected)){
    for(const entry of template.entries){
      if(!reviewed.has(entry.text)||entry.score>reviewed.get(entry.text).score)reviewed.set(entry.text,entry);
    }
  }
  return [...reviewed.values()];
}
