const options:Record<string,readonly string[]> = {
  stage:['recognize','convert','preview','apply','export','review_csv'],
  connector:['unknown','hanly','anki','dudian'],
  container:['unknown','json','text','csv','zip'],
  size:['under_1mb','1_to_10mb','10_to_40mb','40_to_128mb','over_128mb'],
  reason:['unsupported_format','invalid_archive','invalid_json','unsupported_version','invalid_row','too_large','no_anki_collection',
    'missing_review_history','no_scores','no_matches','timeout','failed','request_rejected','file_shared'],
};

// Only these bounded fields can cross the monitoring boundary. Never forward a file,
// request, exception message or caller-supplied object as diagnostic context.
export function transferTags(input:unknown) {
  const tags:Record<string,string> = {};
  if (!input || typeof input!=='object') return tags;
  const fields=input as Record<string,unknown>;
  for(const [key,allowed] of Object.entries(options)) {
    const value=fields[key];
    if(typeof value==='string' && allowed.includes(value)) tags[key]=value;
  }
  if(typeof fields.reference==='string' && /^[a-f0-9]{32}$/.test(fields.reference)) tags.reference=fields.reference;
  for(const key of ['characters','words','unmatched']) {
    const n=fields[key];
    if((typeof n==='number' || typeof n==='string') && /^\d{1,7}$/.test(String(n))) tags[key]=String(n);
  }
  if(fields.estimates==='on' || fields.estimates==='off') tags.estimates=fields.estimates;
  return tags;
}

export function transferRoute(url?:string) {
  const name=/^\/api\/character-knowledge\/(preview|import|export)$/.exec(url?.split(/[?#]/,1)[0]??'')?.[1];
  return name==='import'?'apply':name;
}

export function transferRequest(url:string|undefined, header:unknown) {
  const stage=transferRoute(url);
  if(!stage) return;
  let context={};
  if(typeof header==='string' && header.length<=512) {
    try {context=transferTags(JSON.parse(header));} catch { /* Older clients have no context. */ }
  }
  return {...context,stage,reason:'failed'};
}
