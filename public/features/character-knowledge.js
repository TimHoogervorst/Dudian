import {el,api} from '../ui.js';
import {parseKnowledgeText,readingStatus} from '../knowledge-formats.js';
import {displayLevel} from '../reading-progress.js';

function openDeck(file,signal) {
  return new Promise((resolve,reject) => {
    const worker = new Worker('/knowledge-worker.js');
    const stop = () => { clearTimeout(timeout); worker.terminate(); signal.removeEventListener('abort',cancel); };
    const cancel = () => { stop(); reject(new DOMException('Cancelled','AbortError')); };
    const timeout = setTimeout(() => { stop(); reject(Error('This deck took too long to read. Try exporting a smaller deck without media.')); },60000);
    signal.addEventListener('abort',cancel,{once:true});
    worker.onmessage = ({data}) => { stop(); if (data.error) reject(Error(data.error)); else resolve(data.result); };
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
  const gain = Math.max(0,projected-current);
  const amount = gain < 0.0001 ? 'Gain under 0.0001 HSK' : '+'+Number(gain.toFixed(4))+' HSK estimated';
  const caption = el('div',null,'import-estimate-caption');
  const before = displayLevel(current), after = displayLevel(projected);
  caption.append(el('strong','HSK '+before+(before !== after ? ' → '+after : '')),
    el('span',gain > 1e-12 ? amount : 'No HSK level change'));
  const start = Math.min(Math.floor(current),5), end = Math.max(start+1,Math.ceil(projected));
  const position = value => (value-start)/(end-start)*100+'%';
  const track = el('div',null,'hsk-progress-track'), extension = el('span',null,'hsk-projection');
  track.style.setProperty('--progress',position(current));
  extension.style.width = gain/(end-start)*100+'%';
  track.append(extension);
  const scale = el('div',null,'import-estimate-scale');
  scale.append(el('span','HSK '+start),el('span','HSK '+end));
  scale.setAttribute('aria-hidden','true');
  panel.append(caption,track,scale);
  return panel;
}

export function reviewCsv(rows,percentages) {
  const headers = ['character','current_score','current_status','imported_score','imported_status','result_score','action'];
  if (percentages) headers.push('hanly_progress_percent');
  const lines = rows.map(row=>{
    const updated = willUpdate(row);
    const cells = [row.character,row.current,readingStatus(row.current),row.incoming,readingStatus(row.incoming),
      updated ? row.incoming : row.current,updated ? 'Update' : 'Keep'];
    if (percentages) cells.push(percentages.get(row.character)*100);
    return cells.join(',');
  });
  return '\uFEFF'+[headers.join(','),...lines].join('\r\n')+'\r\n';
}

function previewReview(rows,percentages) {
  const review = el('div',null,'import-review');
  const details = el('details'), table = el('table'), head = el('tr');
  details.append(el('summary',rows.length>50 ? 'Review first 50 of '+rows.length.toLocaleString()+' characters' : 'Review '+rows.length+' characters'),table);
  for (const title of ['Character','Reading strength','Action']) head.append(el('th',title));
  table.createTHead().append(head);
  const body = table.createTBody();
  for (const row of rows.slice(0,50)) {
    const tr = el('tr'), character = el('td',row.character,'import-character');
    if (percentages) character.append(el('small',(percentages.get(row.character)*100).toLocaleString(undefined,{maximumFractionDigits:2})+'% Hanly'));
    const scores = el('td',scoreLabel(row.current));
    scores.append(el('small','Import: '+scoreLabel(row.incoming)));
    tr.append(character,scores,el('td',willUpdate(row)?'Update':'Keep'));
    body.append(tr);
  }
  const download = el('button','Download review CSV','import-review-download');
  download.type = 'button';
  download.onclick = ()=>{
    const url = URL.createObjectURL(new Blob([reviewCsv(rows,percentages)],{type:'text/csv;charset=utf-8'}));
    const anchor = el('a');
    anchor.href = url; anchor.download = 'dudian-import-review.csv';
    review.append(anchor); anchor.click(); anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  review.append(details,download);
  return review;
}

export function setup(ui) {
  ui.on('settings',({root,signal,onLeave}) => {
    const group = el('section',null,'settings-group');
    const box = el('div',null,'settings-card knowledge-transfer');
    const actions = el('div',null,'knowledge-actions');
    const choose = el('button','Import','button'), download = el('a','Export','button');
    download.href = '/api/character-knowledge/export';
    download.download = 'dudian-character-knowledge.csv';
    const fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = '.csv,.json,.apkg';
    fileInput.hidden = true;
    choose.type = 'button';
    choose.onclick = () => fileInput.click();
    actions.append(choose,download);
    const panel = el('section');
    panel.setAttribute('aria-live','polite');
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
      try {
        if (file.size > 128*1024*1024) throw Error('Choose a file under 128 MB. For Anki, export one deck without media.');
        panel.append(el('p','Reading file…'));
        const signature = new Uint8Array(await file.slice(0,4).arrayBuffer());
        if (fileSignal.aborted) return;
        const zipped = signature[0] === 80 && signature[1] === 75;
        const data = zipped ? await openDeck(file,fileSignal) : parseKnowledgeText(await file.text());
        if (fileSignal.aborted) return;
        panel.replaceChildren();
        const preview = el('section');
        async function showPreview(candidates) {
          // A separate container keeps responses for earlier selections out of the current preview.
          const result = el('section');
          preview.replaceChildren(result);
          const unique = new Map();
          for (const [character,score] of candidates) unique.set(character,Math.max(score,unique.get(character) ?? -Infinity));
          const scores = [...unique];
          if (!scores.length) { result.append(el('p','No eligible characters to import.')); return; }
          result.append(el('p','Comparing scores…'));
          try {
            const {rows,progress} = await api('/api/character-knowledge/preview?progress',scores,fileSignal);
            if (fileSignal.aborted) return;
            const updates = rows.filter(willUpdate).length;
            const summary = el('div',null,'import-counts');
            summary.append(el('strong',updates.toLocaleString()),el('span',updates===1?'character to update':'characters to update'),
              el('span',(rows.length-updates).toLocaleString()+' unchanged','import-unchanged'));
            result.replaceChildren(summary,hskEstimate(progress),previewReview(rows,data.percentages));
            if (!updates) return;
            const apply = el('button','Confirm import');
            result.append(apply);
            apply.onclick = async () => {
              const inputs = [choose,fileInput,...panel.querySelectorAll('button,input')];
              const enabled = inputs.filter(control=>!control.disabled);
              for (const control of enabled) control.disabled = true;
              try {
                saving = api('/api/character-knowledge/import',scores);
                const {updated} = await saving;
                panel.replaceChildren(el('p','Import complete. '+updated+' character scores updated.'));
                fileInput.value = '';
              } catch (error) { ui.notice(error.message); }
              finally { saving = undefined; for (const control of enabled) control.disabled = false; }
            };
          } catch (error) { if (!fileSignal.aborted) result.replaceChildren(el('p',error.message)); }
        }
        if (data.templates) {
          if (!data.history) {
            panel.append(el('p','No graded review history found. Export the deck from Anki with Include Scheduling Information enabled.'));
            return;
          }
          const choices = el('fieldset'), button = el('button','Preview selected templates');
          choices.append(el('legend','Select cards that show a character and ask for its meaning'));
          for (const template of data.templates) {
            const item = el('label'), check = el('input');
            check.type = 'checkbox'; check.disabled = !template.rows.length; check.checked = template.selected;
            check.onchange = () => { template.selected = check.checked; preview.replaceChildren(); };
            item.append(check,document.createTextNode(template.name+' · '+template.example+' ('+template.rows.length+' eligible)'));
            choices.append(item);
          }
          button.onclick = () => showPreview(data.templates.filter(t=>t.selected).flatMap(t=>t.rows));
          panel.append(choices,button,preview);
        } else {
          panel.append(preview);
          await showPreview(data.rows);
        }
      } catch (error) { if (!fileSignal.aborted) panel.replaceChildren(el('p',error.message)); }
    };
  });
}
