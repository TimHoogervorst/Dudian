export const isCharacter = value => typeof value === 'string' && /^\p{Script=Han}$/u.test(value);

export function readingStatus(score) {
  if (score === null) return 'Unseen';
  return score < 0 ? 'Struggling' : score < 6 ? 'Learning' : score < 20 ? 'Strong' : 'Perfect';
}

export function parseKnowledgeText(source) {
  const text = source.replace(/^\uFEFF/, '').trim();
  const rows = [], skipped = {};
  const skip = reason => { skipped[reason] = (skipped[reason] ?? 0) + 1; };
  if (text.startsWith('{')) {
    const percentages = new Map();
    let data;
    try { data = JSON.parse(text); } catch { throw Error('This JSON file is incomplete or invalid.'); }
    const entries = Object.entries(data);
    if (!entries.some(([key,item]) => isCharacter(key.replace(/_reverse$/, '')) && item && Object.hasOwn(item,'progressPercent')))
      throw Error('No Hanly character progress found in this JSON file.');
    for (const [key,item] of entries) {
      if (key.endsWith('_reverse')) { skip('Reverse entries'); continue; }
      if (!isCharacter(key)) { skip('Other entries'); continue; }
      const progress = item?.progressPercent;
      if (progress === 0) { skip('Zero progress'); continue; }
      if (typeof progress !== 'number' || !(progress > 0 && progress <= 1)) { skip('Invalid progress'); continue; }
      rows.push([key,Math.round(progress * 39) / 2]);
      percentages.set(key,progress);
    }
    return {format:'Hanly JSON',rows,skipped,percentages};
  }
  // All six fields in Dudian v1 are single-line scalars without embedded commas.
  const cells = line => line.split(',').map(cell => cell.trim().replace(/^"([^"]*)"$/, '$1'));
  const [header,...lines] = text.split(/\r?\n/);
  if (cells(header).join(',') !== 'dudian_version,character,score,status,hsk_band,character_sublevel')
    throw Error('Choose a Dudian character CSV, Hanly progress JSON, or Anki deck package.');
  for (const [index,line] of lines.entries()) {
    if (!line.trim()) continue;
    const fields = cells(line);
    const [version,character,value] = fields;
    const score = Number(value);
    if (version !== '1') throw Error('Unsupported Dudian CSV version on line ' + (index + 2) + '.');
    if (fields.length !== 6 || !isCharacter(character) || !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value) ||
        !Number.isFinite(score) || score < -6 || score > 20)
      throw Error('Invalid character or score on CSV line ' + (index + 2) + '.');
    rows.push([character,score]);
  }
  return {format:'Dudian CSV',rows,skipped};
}
