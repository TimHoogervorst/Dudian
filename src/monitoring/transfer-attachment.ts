// Leave space for the envelope under Sentry's 40 MB request limit.
const requestBudget=39_000_000;
export async function supportAttachment(file:Blob,container:string) {
  if(file.size>128*1024*1024) throw Error('Sharing is available for files up to 128 MB.');
  const suffix=({json:'json',csv:'csv',zip:'zip'} as Record<string,string>)[container]??'bin';
  let payload=file, filename='import.'+suffix;
  if(file.size>requestBudget) {
    if(typeof CompressionStream==='undefined') throw Error('This browser cannot compress a file this large for Sentry.');
    payload=await new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).blob();
    filename+='.gz';
    if(payload.size>requestBudget) throw Error('This file exceeds Sentry’s upload limit after compression.');
  }
  return {filename,payload};
}

export async function sendSupportFile(dsn:string,file:Blob,tags:Record<string,string>,release?:string) {
  const {filename,payload}=await supportAttachment(file,tags.container);
  const url=new URL(dsn), project=url.pathname.split('/').pop();
  const key=url.username;
  url.username='';
  url.pathname=url.pathname.slice(0,url.pathname.lastIndexOf('/'))+'/api/'+project+'/envelope/';
  url.search=new URLSearchParams({sentry_key:key,sentry_version:'7'}).toString();
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const event={event_id:id,timestamp:Date.now()/1000,platform:'javascript',level:'info',release,environment:'production',
    message:'Import file shared for diagnosis',tags:{...tags,workflow:'knowledge_transfer',service:'reader'},
    contexts:{trace:{trace_id:tags.reference,span_id:id.slice(0,16)}},
    fingerprint:['knowledge_transfer',tags.stage,tags.connector,tags.reason]};
  // A separate envelope binds the attachment to this explicit action only. Check
  // ingestion's HTTP response so an offline or rejected upload can be retried.
  const lines=[{event_id:id},{type:'event'},event,{type:'attachment',filename,length:payload.size,content_type:'application/octet-stream'}];
  const body=new Blob([lines.map(line=>JSON.stringify(line)).join('\n')+'\n',payload]);
  const response=await fetch(url,{method:'POST',body,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok) throw Error('Sentry declined the upload (HTTP '+response.status+').');
}
