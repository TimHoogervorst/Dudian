import {el,api} from '../ui.js';
import {parseKnowledgeText,readingStatus,transferError} from '../knowledge-formats.js';
import {transferAttempt} from '../knowledge-diagnostics.js';
import {displayLevel,projectionBar} from '../reading-progress.js';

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

function scoreLabel(value) {
  return value === null ? 'Unseen' : readingStatus(value)+' ('+value+')';
}

const willUpdate = ({current,incoming}) => current === null || incoming > current;

function hskEstimate({current,projected}) {
  const panel = el('div',null,'import-estimate');
  const delta = projected-current;
  const amount = Math.abs(delta)<0.0001 ? 'Change under 0.0001 HSK' : (delta>0?'+':'')+Number(delta.toFixed(4))+' HSK estimated';
  const caption = el('div',null,'import-estimate-caption');
  const before = displayLevel(current), after = displayLevel(projected);
  caption.append(el('strong','HSK '+before+(before !== after ? ' → '+after : '')),
    el('span',Math.abs(delta)>1e-12 ? amount : 'No HSK level change'));
  panel.append(caption,...projectionBar(current,projected));
  return panel;
}

function wordReason(word,reviewInfo) {
  return word.estimated ? word.reason : reviewInfo?.reason ?? word.reason;
}

export function reviewCsv(rows,reviewInfo,words=[]) {
  const csvText=text=>/[",\r\n]/.test(text)?'"'+text.replaceAll('"','""')+'"':text;
  const headers = [words.length?'item':'character','current_score','current_status','imported_score','imported_status','result_score','action'];
  if (reviewInfo?.column) headers.push(reviewInfo.column);
  if (words.length) headers.push('kind','evidence','hsk_level','reason');
  const lines = rows.map(row=>{
    const updated = willUpdate(row);
    const cells = [csvText(row.character),row.current,readingStatus(row.current),row.incoming,readingStatus(row.incoming),
      updated ? row.incoming : row.current,updated ? 'Update' : 'Keep'];
    if (reviewInfo?.column) cells.push(reviewInfo.details.get(row.character)?.value ?? '');
    if (words.length) cells.push('character','direct','','');
    return cells.join(',');
  });
  for (const word of words) {
    const cells = [csvText(word.text),word.current,readingStatus(word.current),word.incoming,readingStatus(word.incoming),
      word.result,word.changed?'Update':'Keep'];
    if (reviewInfo?.column) cells.push(word.estimated ? '' : reviewInfo.details.get(word.text)?.value ?? '');
    cells.push('word',word.estimated?'estimated':'direct',word.level,'"'+wordReason(word,reviewInfo).replaceAll('"','""')+'"');
    lines.push(cells.join(','));
  }
  return '\uFEFF'+[headers.join(','),...lines].join('\r\n')+'\r\n';
}

function previewReview(rows,reviewInfo,words) {
  const review = el('div',null,'import-review');
  const details = el('details'), table = el('table'), head = el('tr');
  details.append(el('summary',rows.length>50 ? 'Review first 50 of '+rows.length.toLocaleString()+' characters' : 'Review '+rows.length+' characters'),table);
  for (const title of ['Character','Reading strength','Action']) head.append(el('th',title));
  table.createTHead().append(head);
  const body = table.createTBody();
  for (const row of rows.slice(0,50)) {
    const tr = el('tr'), character = el('td',row.character,'import-character');
    const label = reviewInfo?.details?.get(row.character)?.label;
    if (label) character.append(el('small',label));
    const scores = el('td',scoreLabel(row.current));
    scores.append(el('small','Import: '+scoreLabel(row.incoming)));
    tr.append(character,scores,el('td',willUpdate(row)?'Update':'Keep'));
    body.append(tr);
  }
  if (rows.length) review.append(details);
  if (words.length) {
    const list = el('details'), items = el('ul',null,'import-word-list');
    list.append(el('summary',words.length>50?'Review first 50 of '+words.length+' words':'Review '+words.length+' words'),items);
    for (const w of words.slice(0,50)) {
      const item = el('li');
      item.append(el('strong',w.text),document.createTextNode(' · '+scoreLabel(w.current)+' → '+scoreLabel(w.result)),
        el('small',(w.level?'HSK '+w.level+' · ':'')+wordReason(w,reviewInfo)+
          (!w.estimated && reviewInfo?.details?.has(w.text)?' · '+reviewInfo.details.get(w.text).label:'')+
          (w.estimated?'':' · Source '+scoreLabel(w.incoming))));
      items.append(item);
    }
    review.append(list);
  }
  return review;
}

function saveCsv(blob,name) {
  const url=URL.createObjectURL(blob), anchor=el('a');
  try {
    anchor.href=url;anchor.download=name;
    document.body.append(anchor);anchor.click();
  } finally {anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}

function reviewDownload(rows,reviewInfo,words,context) {
  const download = el('button','Download review CSV');
  download.type = 'button';
  download.onclick = ()=>{
    const attempt=transferAttempt(undefined,context);
    attempt.begin('review_csv');
    try {saveCsv(new Blob([reviewCsv(rows,reviewInfo,words)],{type:'text/csv;charset=utf-8'}),'dudian-import-review.csv');attempt.finish();}
    catch(error) {download.after(attempt.failure(error));}
  };
  return download;
}

function updateCount(count,singular,plural) {
  const metric = el('span',null,'import-count');
  metric.append(el('strong',count.toLocaleString()),document.createTextNode(' '+(count===1?singular:plural)+' to update'));
  return metric;
}

export function setup(ui) {
  ui.on('settings',({root,signal,onLeave}) => {
    const group = el('section',null,'settings-group');
    const box = el('div',null,'settings-card knowledge-transfer');
    const actions = el('div',null,'knowledge-actions');
    const choose = el('button','Import','button'), download = el('a','Export','button');
    download.href = '/api/character-knowledge/export';
    download.download = 'dudian-reading-knowledge.csv';
    const fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = '.csv,.json,.apkg';
    fileInput.hidden = true;
    choose.type = 'button';
    choose.onclick = () => fileInput.click();
    actions.append(choose,download);
    const panel = el('section');
    panel.setAttribute('aria-live','polite');
    download.onclick=async e=>{
      e.preventDefault();
      const attempt=transferAttempt();attempt.begin('export');
      try {
        const res=await fetch(download.href,{headers:attempt.headers(),signal});
        if(!res.ok) throw Object.assign(Error('Unable to export character knowledge.'),{status:res.status});
        saveCsv(await res.blob(),download.download);attempt.finish();
      } catch(error) {if(!signal.aborted) download.after(attempt.failure(error));}
    };
    box.append(actions,fileInput,panel);
    group.append(el('h2','Import and export'),box);
    root.append(group);
    let active, saving;
    onLeave(() => { active?.abort(); return saving; });
    fileInput.onchange = async () => {
      active?.abort();
      active = new AbortController();
      const fileSignal = active.signal, file = fileInput.files[0];
      panel.replaceChildren();
      if (!file || signal.aborted) return;
      const attempt=transferAttempt(file);
      attempt.begin('recognize');
      function recognized(connector) {
        if(attempt.context.connector===connector)return;
        attempt.context.connector=connector;
        if(connector==='dudian')attempt.context.container='csv';
        attempt.finish();attempt.begin('convert');
      }
      try {
        if (file.size > 128*1024*1024) throw transferError('too_large','Choose a file under 128 MB. For Anki, export one deck without media.');
        panel.append(el('p','Reading file…'));
        const signature = new Uint8Array(await file.slice(0,4).arrayBuffer());
        if (fileSignal.aborted) return;
        const zipped = signature[0] === 80 && signature[1] === 75;
        const text=zipped?'':await file.text();
        attempt.context.container=zipped?'zip':/^[\s\uFEFF]*[\[{]/u.test(text)?'json':'text';
        const data = zipped ? await openDeck(file,fileSignal,recognized) : parseKnowledgeText(text,recognized);
        if (fileSignal.aborted) return;
        attempt.finish();
        panel.replaceChildren();
        const preview = el('section');
        const importContext=attempt.context;
        async function showPreview(entries) {
          const attempt=transferAttempt(file,importContext);
          // A separate container keeps responses for earlier selections out of the current preview.
          const result = el('section');
          preview.replaceChildren(result);
          attempt.begin('preview');
          const scored=entries.filter(entry=>entry.score!==null);
          attempt.context.characters=scored.filter(entry=>entry.kind==='character').length;
          attempt.context.words=scored.length-attempt.context.characters;
          delete attempt.context.unmatched;
          attempt.context.estimates='on';
          if (!scored.length) { result.append(attempt.failure(transferError('no_scores','No eligible scores to import.'))); return; }
          result.append(el('p','Comparing scores…'));
          try {
            const request = {entries,includeEstimates:true};
            const {rows,words,progress,directProgress,directlySupported} = await api('/api/character-knowledge/preview?progress',request,fileSignal,false,attempt.headers());
            if (fileSignal.aborted) return;
            const matchedWords=new Set(words.map(w=>w.text));
            attempt.context.unmatched=scored.filter(e=>e.kind==='word' && !matchedWords.has(e.text)).length;
            if (!rows.length && !words.length) { result.replaceChildren(attempt.failure(transferError('no_matches','No matching dictionary entries to import.'))); return; }
            attempt.finish();
            const updates = rows.filter(willUpdate).length;
            const summary = el('div',null,'import-counts');
            result.replaceChildren(summary);
            const direct = words.filter(w=>!w.estimated), estimates = words.filter(w=>w.estimated);
            const selection = el('input'), output = el('section');
            selection.type = 'checkbox'; selection.checked = true;
            if (estimates.length) {
              const label = el('label'), strong = estimates.filter(w=>w.incoming===6).length;
              label.append(selection,document.createTextNode('Include estimated word scores ('+strong+' Strong · '+(estimates.length-strong)+' Learning)'));
              result.append(label);
            }
            const apply = el('button','Confirm import');
            function renderSelection() {
              request.includeEstimates = selection.checked;
              attempt.context.estimates=selection.checked?'on':'off';
              const selected = selection.checked ? words : direct;
              const wordUpdates = selected.filter(w=>w.changed).length;
              const unchanged = rows.length-updates+selected.length-wordUpdates;
              summary.replaceChildren(updateCount(updates,'character','characters'),updateCount(wordUpdates,'word','words'),
                el('span',unchanged.toLocaleString()+' unchanged','import-unchanged'));
              output.replaceChildren(hskEstimate(selection.checked ? progress : directProgress),
                previewReview(rows,data.review,selected));
              if (estimates.length && selection.checked) output.append(el('p','Word estimates use directly supported HSK '+displayLevel(directlySupported)+'.'));
              const buttons = el('div',null,'knowledge-actions import-review-actions');
              if (updates || wordUpdates) buttons.append(apply);
              buttons.append(reviewDownload(rows,data.review,selected,attempt.context));
              output.append(buttons);
            }
            selection.onchange = renderSelection;
            result.append(output);
            renderSelection();
            apply.onclick = async () => {
              const inputs = [choose,fileInput,...panel.querySelectorAll('button,input')];
              const enabled = inputs.filter(control=>!control.disabled);
              for (const control of enabled) control.disabled = true;
              try {
                attempt.begin('apply');
                saving = api('/api/character-knowledge/import',request,undefined,false,attempt.headers());
                const {updated} = await saving;
                attempt.finish();
                panel.replaceChildren(el('p','Import complete. '+updated+' scores updated.'));
                fileInput.value = '';
              } catch (error) { output.append(attempt.failure(error)); }
              finally { saving = undefined; for (const control of enabled) control.disabled = false; }
            };
          } catch (error) { if (!fileSignal.aborted) result.replaceChildren(attempt.failure(error)); }
        }
        if (data.templates) {
          if (!data.history) {
            panel.append(attempt.failure(transferError('missing_review_history','No graded review history found. Export the deck from Anki with Include Scheduling Information enabled.')));
            return;
          }
          const choices = el('fieldset'), button = el('button','Preview selected templates');
          choices.append(el('legend','Select cards that show a character or word and ask for its meaning'));
          for (const template of data.templates) {
            const item = el('label'), check = el('input');
            check.type = 'checkbox'; check.disabled = !template.entries.length; check.checked = template.selected;
            check.onchange = () => { template.selected = check.checked; preview.replaceChildren(); };
            item.append(check,document.createTextNode(template.name+' · '+template.example+' ('+template.entries.length+' reviewed candidates)'));
            choices.append(item);
          }
          button.onclick = () => {
            const reviewed = new Map();
            for (const template of data.templates.filter(t=>t.selected)) {
              for (const entry of template.entries) {
                if (!reviewed.has(entry.text) || entry.score>reviewed.get(entry.text).score) reviewed.set(entry.text,entry);
              }
            }
            return showPreview([...reviewed.values()]);
          };
          panel.append(choices,button,preview);
        } else {
          panel.append(preview);
          await showPreview(data.entries);
        }
      } catch (error) { if (!fileSignal.aborted) panel.replaceChildren(attempt.failure(error)); }
    };
  });
}
