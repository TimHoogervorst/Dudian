const expectedReasons=new Set(['too_large','unsupported_format','invalid_archive','invalid_json','unsupported_version','invalid_row',
  'no_anki_collection','missing_review_history','no_scores','no_matches','request_rejected']);

export function transferAttempt(file,previous={}) {
  const reference=previous.reference ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const context={reference,connector:file?'unknown':'dudian',container:file?'unknown':'csv',...previous};
  if(file) {
    const mb=file.size/1024/1024;
    context.size=mb<1?'under_1mb':mb<10?'1_to_10mb':mb<=40?'10_to_40mb':mb<=128?'40_to_128mb':'over_128mb';
  }
  let start,stage;
  return {
    context,
    begin(name) {stage=name;start=Date.now();},
    finish() {window.traceTransfer?.({...context,stage},start,Date.now());},
    headers() {return {'x-dudian-transfer':JSON.stringify(context)};},
    failure(error) {
      const reason=error.reason ?? (error.status && error.status<500?'request_rejected':'failed');
      const tags={...context,stage,reason};
      // The service returning a 5xx owns the issue. Both ends have the same reference.
      if(!(error.status>=500)) window.reportTransfer?.(error,tags,expectedReasons.has(reason));
      const panel=document.createElement('div'), message=document.createElement('p');
      message.textContent=error.message+' Support reference: '+reference;
      panel.append(message);
      if(file && file.size<=128*1024*1024 && window.shareTransferFile) {
        const info=document.createElement('p'), button=document.createElement('button');
        info.textContent='Sharing sends the entire selected file to Sentry. Decks can include personal notes and media.';
        button.type='button';button.textContent='Share file for diagnosis';
        button.onclick=async()=>{
          button.disabled=true;
          try {await window.shareTransferFile(file,tags);info.textContent='Sentry accepted the file report.';button.remove();}
          catch(e) {info.textContent='File sharing failed. '+e.message;button.disabled=false;}
        };
        panel.append(info,button);
      }
      return panel;
    }
  };
}
