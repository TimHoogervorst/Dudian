export const isCharacter = value => typeof value === 'string' && /^\p{Script=Han}$/u.test(value);
const hanlyItem = /^\p{Script=Han}+$/u;

export function readingEntry(text,score) {
  return {kind:isCharacter(text)?'character':'word',text,score};
}

export function readingStatus(score) {
  if (score === null) return 'Unseen';
  return score < 0 ? 'Struggling' : score < 6 ? 'Learning' : score < 20 ? 'Strong' : 'Perfect';
}

export function transferError(reason,message) {
  return Object.assign(Error(message),{reason});
}

export function parseKnowledgeText(source,onRecognized=()=>{}) {
  const text = source.replace(/^\uFEFF/, '').trim();
  const entries = [], skipped = {};
  const skip = reason => { skipped[reason] = (skipped[reason] ?? 0) + 1; };
  if (text.startsWith('{')) {
    const details = new Map();
    let data;
    try { data = JSON.parse(text); } catch { throw transferError('invalid_json','This JSON file is incomplete or invalid.'); }
    const records = Object.entries(data);
    if (!records.some(([key,item]) => hanlyItem.test(key.replace(/_reverse$/, '')) && item && Object.hasOwn(item,'progressPercent')))
      throw transferError('unsupported_format','No Hanly progress found in this JSON file.');
    onRecognized('hanly');
    for (const [key,item] of records) {
      if (key.endsWith('_reverse')) { skip('Reverse entries'); continue; }
      if (!hanlyItem.test(key)) { skip('Other entries'); continue; }
      const progress = item?.progressPercent;
      if (typeof progress !== 'number' || !(progress > 0 && progress <= 1)) {
        if (!isCharacter(key)) entries.push(readingEntry(key,null));
        skip(progress === 0 ? 'Zero progress' : 'Invalid progress');
        continue;
      }
      entries.push(readingEntry(key,Math.round(progress * 39) / 2));
      const percent = progress*100;
      details.set(key,{value:percent,label:percent.toLocaleString(undefined,{maximumFractionDigits:2})+'% Hanly'});
    }
    return {format:'Hanly JSON',entries,skipped,review:{column:'hanly_progress_percent',details,reason:'Hanly word progress'}};
  }
  // Dictionary entries are single-line fields. A quoted headword can contain commas or quotes.
  const cells = line => {
    const fields=[];
    for (const match of (line+',').matchAll(/(?:"((?:[^"]|"")*)"|([^",]*)),/gy)) {
      fields.push((match[1]?.replaceAll('""','"') ?? match[2]).trim());
      if (match.index+match[0].length===line.length+1) return fields;
    }
    return [];
  };
  const [header,...lines] = text.split(/\r?\n/);
  const columns=cells(header).join(',');
  const legacy=columns==='dudian_version,character,score,status,hsk_band,character_sublevel';
  if (!legacy && columns!=='dudian_version,kind,text,score,status,hsk_band,character_sublevel,evidence')
    throw transferError('unsupported_format','Choose a Dudian knowledge CSV, Hanly progress JSON, or Anki deck package.');
  onRecognized('dudian');
  for (const [index,line] of lines.entries()) {
    if (!line.trim()) continue;
    const fields = cells(line);
    const [version,kind,item,value]=legacy?[fields[0],'character',fields[1],fields[2]]:fields;
    const evidence=legacy?'direct':fields[7];
    const score = Number(value);
    if (version !== (legacy?'1':'2')) throw transferError('unsupported_version','Unsupported Dudian CSV version on line ' + (index + 2) + '.');
    if (fields.length !== (legacy?6:8) || !item || (legacy && !isCharacter(item)) ||
        kind!==(Array.from(item).length===1?'character':'word') || !(evidence==='direct' || (kind==='word' && evidence==='estimated')) ||
        !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value) ||
        !Number.isFinite(score) || score < -6 || score > 20)
      throw transferError('invalid_row','Invalid reading entry on CSV line ' + (index + 2) + '.');
    const entry={kind,text:item,score};
    if (!legacy) entry.saved=true;
    if (evidence==='estimated') entry.estimated=true;
    entries.push(entry);
  }
  return {format:'Dudian CSV',entries,skipped};
}
