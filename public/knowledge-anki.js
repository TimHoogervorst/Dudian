import {readingEntry} from './knowledge-formats.js';

// Modern Anki stores the front and back formats in fields 1 and 2 of Template.Config.
function templateFormats(bytes) {
  const formats = [], decoder = new TextDecoder();
  let position = 0;
  function number() {
    let value = 0;
    for (let shift = 0; shift < 70 && position < bytes.length; shift += 7) {
      const byte = bytes[position++];
      value += (byte & 127) * 2 ** shift;
      if (!(byte & 128)) return value;
    }
    throw Error('Invalid Anki template metadata.');
  }
  while (position < bytes.length) {
    const tag = number(), wire = tag % 8, field = Math.floor(tag / 8);
    if (wire === 0) number();
    else if (wire === 1) position += 8;
    else if (wire === 5) position += 4;
    else if (wire === 2) {
      const length = number();
      if (field === 1 || field === 2) formats[field] = decoder.decode(bytes.subarray(position, position + length));
      position += length;
    } else throw Error('Unsupported Anki template metadata.');
    if (position > bytes.length) throw Error('Incomplete Anki template metadata.');
  }
  return formats;
}

function templatesFor(db) {
  const templates = new Map();
  if (db.selectValue("SELECT 1 FROM sqlite_master WHERE type='table' AND name='templates'")) {
    const fields = new Map();
    db.exec('SELECT ntid,ord,name FROM fields', {rowMode:'object',callback:({ntid,ord,name}) => {
      if (!fields.has(ntid)) fields.set(ntid,[]);
      fields.get(ntid)[ord] = name;
    }});
    db.exec('SELECT t.ntid,t.ord,t.name,t.config,n.name AS model FROM templates t JOIN notetypes n ON n.id=t.ntid', {rowMode:'object',callback:row => {
      const [,front,back] = templateFormats(row.config);
      templates.set(row.ntid+'/'+row.ord,{name:row.model+' / '+row.name,fields:fields.get(row.ntid),front,back});
    }});
  } else {
    const models = JSON.parse(db.selectValue('SELECT models FROM col'));
    for (const model of Object.values(models)) {
      const fields = [];
      for (const field of model.flds) fields[field.ord] = field.name;
      for (const template of model.tmpls)
        templates.set(model.id+'/'+template.ord,{name:model.name+' / '+template.name,fields,front:template.qfmt,back:template.afmt});
    }
  }
  return templates;
}

// Interpret simple text cards only. Never execute deck HTML, scripts or template code.
function cardText(format,fields,parser) {
  const rendered = (format ?? '').replace(/{{([#^])([^{}]+)}}([\s\S]*?){{\/\2}}/g,
    (_,condition,name,inner) => Boolean(fields.get(name)) === (condition === '#') ? inner : '')
    .replace(/{{(?:text:)?([^{}]+)}}/g, (original,name) => name === 'FrontSide' ? '' : fields.get(name) ?? original);

  const doc = parser.parseFromString('<html><body>'+rendered+'</body></html>','text/html');
  for (const node of doc.querySelectorAll('script,style')) node.replaceWith(' [embedded content] ');
  for (const node of doc.querySelectorAll('img,audio,video,svg')) node.replaceWith(' [media] ');

  return (doc.body?.textContent ?? '')
    .replace(/&nbsp;|&#160;/gi,' ')
    .replace(/\s+/g,' ')
    .trim();
}

export function readAnki(db,parser) {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON');
  const definitions = templatesFor(db), groups = new Map(), skipped = {};
  const skip = reason => { skipped[reason] = (skipped[reason] ?? 0) + 1; };
  const history = new Map();
  db.exec(`SELECT cid,id,ease FROM revlog WHERE ease BETWEEN 1 AND 4 AND type BETWEEN 0 AND 3 ORDER BY id`, {rowMode:'object',callback:review => {
    const state = history.get(review.cid) ?? {passed:false,multipleDays:false,lastPassed:false};
    state.lastPassed = review.ease > 1;
    if (state.lastPassed) {
      const day = new Date(review.id).toDateString();
      if (state.passed && state.firstDay !== day) state.multipleDays = true;
      state.firstDay ??= day;
      state.passed = true;
    }
    history.set(review.cid,state);
  }});
  db.exec(`SELECT c.id,c.ord,c.ivl,c.type,n.mid,n.flds FROM cards c JOIN notes n ON n.id=c.nid`, {rowMode:'object',callback:card => {
    const key = card.mid+'/'+card.ord, definition = definitions.get(key);
    if (!definition) { skip('Unsupported card template'); return; }
    const values = card.flds.split('\x1f');
    const fields = new Map(definition.fields.map((name,i)=>[name,values[i] ?? '']));
    const front = cardText(definition.front,fields,parser), back = cardText(definition.back,fields,parser);
    if (!groups.has(key)) groups.set(key,{name:definition.name,example:'',selected:false,entries:[]});
    const group = groups.get(key);
    const example = front.slice(0,100)+' → '+back.slice(0,100);
    if (!group.example) group.example = example;
    if (!/^\p{Script=Han}+$/u.test(front)) { skip('Prompt is not Chinese text'); return; }
    const evidence = history.get(card.id);
    if (!evidence?.passed || card.type === 0) { skip('No qualifying successful review'); return; }
    if (!group.entries.length) {
      group.example = example;
      // Leave unfamiliar note types for the learner to identify explicitly.
      group.selected = /{{(?:text:)?(?:Meaning|Definition|English)}}/i.test(definition.back)
        && !/\p{Script=Han}/u.test(back);
    }
    const strong = evidence.multipleDays && evidence.lastPassed && card.ivl >= 21;
    group.entries.push(readingEntry(front,strong ? 6 : 1));
  }});
  return {format:'Anki deck',templates:[...groups.values()],skipped,history:history.size > 0,review:{reason:'Reviewed Anki recognition card'}};
}

export function readAnkiBytes(sqlite,bytes,parser) {
  const {capi,wasm} = sqlite;
  const db = new sqlite.oo1.DB(':memory:');
  try {
    // Exported databases are checkpointed. SQLite's in-memory VFS cannot open a WAL sidecar.
    if (bytes[18] === 2 && bytes[19] === 2) bytes[18] = bytes[19] = 1;
    const buffer = wasm.allocFromTypedArray(bytes);
    db.checkRc(capi.sqlite3_deserialize(db.pointer,'main',buffer,bytes.length,bytes.length,
      capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_READONLY));
    // Modern Anki schemas declare this collation on names. Our lookups use numeric IDs.
    const decoder = new TextDecoder();
    const name = (pointer,length) => decoder.decode(wasm.heap8u().subarray(pointer,pointer+length)).toLowerCase();
    db.checkRc(capi.sqlite3_create_collation_v2(db.pointer,'unicase',capi.SQLITE_UTF8,0,(_,aLen,a,bLen,b) =>
      name(a,aLen).localeCompare(name(b,bLen)),0));
    return readAnki(db,parser);
  } finally { db.close(); }
}
