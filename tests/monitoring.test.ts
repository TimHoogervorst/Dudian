import assert from 'node:assert/strict';
import test from 'node:test';
import {diagnosticEvent} from '../src/monitoring/privacy.ts';
import {browserMonitoringScript,monitoringConfig} from '../src/monitoring/node.ts';
import {transferRequest,transferTags} from '../src/monitoring/transfer.ts';
import {sendSupportFile,supportAttachment} from '../src/monitoring/transfer-attachment.ts';
import {transferAttempt} from '../public/knowledge-diagnostics.js';
import {parseKnowledgeText} from '../public/knowledge-formats.js';

test('diagnostics retain app locations and discard untrusted SDK fields',()=>{
  const secret='private-canary';
  const event=diagnosticEvent({type:undefined,tags:{workflow:'browser',extra:secret},
    user:{email:secret},request:{data:secret},breadcrumbs:[{message:secret}],
    exception:{values:[{type:'TypeError',value:secret,stacktrace:{frames:[
      {filename:'/reader.js?'+secret+'#'+secret,function:secret,vars:{secret},lineno:9},
      {filename:secret}
    ]}}]}},'reader','reader',name=>name==='/reader.js'?name:undefined);
  assert.ok(event);
  assert.equal(JSON.stringify(event).includes(secret),false);
  assert.equal(event.exception?.values?.[0].stacktrace?.frames?.[0].lineno,9);
  assert.deepEqual(event.tags,{service:'reader',workflow:'browser',impact:'reader'});
});

test('blank or malformed reader DSN serves an inert browser script',async t=>{
  const original=process.env.SENTRY_READER_DSN;
  t.after(()=>{if(original===undefined)delete process.env.SENTRY_READER_DSN;else process.env.SENTRY_READER_DSN=original;});
  for(const value of ['','not a DSN','https://key:password@tracker.example/1']){
    process.env.SENTRY_READER_DSN=value;
    assert.equal(monitoringConfig('reader'),undefined);
    assert.equal(await browserMonitoringScript('reader'),'');
  }
});

test('transfer issues group by stage and reason while support references link attempts',()=>{
  const reference='ab'.repeat(16);
  const supplied={reference,stage:'export',connector:'hanly',container:'json',words:37,unmatched:2,filename:'secret',characters:-1};
  const tags=transferRequest('/api/character-knowledge/import?secret',JSON.stringify(supplied));
  assert.deepEqual(tags,{reference,stage:'apply',reason:'failed',connector:'hanly',container:'json',words:'37',unmatched:'2'});
  const event=diagnosticEvent({event_id:'cd'.repeat(16),tags:{...tags,workflow:'knowledge_transfer',route:'/api/character-knowledge/import?secret'},
    exception:{values:[{type:'Error',value:'secret'}]}},'backend','reader',()=>undefined);
  assert.equal(event?.contexts?.trace?.trace_id,reference);
  assert.deepEqual(event?.fingerprint,['knowledge_transfer','apply','hanly','failed']);
  assert(!JSON.stringify(event).includes('secret'));
  assert.deepEqual(transferTags({reference:'private filename',container:'secret',reason:'private JSON',words:'1.2'}),{});
});

test('a rejected file stays local until the share button is clicked',async t=>{
  const reported=[], shared=[];
  const node=()=>({children:[],append(...items){this.children.push(...items);},remove(){}});
  t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected request');});
  const previousWindow=Object.getOwnPropertyDescriptor(globalThis,'window'), previousDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:node}});
  Object.defineProperty(globalThis,'window',{configurable:true,value:{
    reportTransfer:(...args)=>reported.push(args),shareTransferFile:(...args)=>shared.push(args)
  }});
  t.after(()=>{for(const [key,descriptor] of [['window',previousWindow],['document',previousDocument]]) {
    if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
  }});
  const file=new File(['{"secret":"value"}'],'secret.json'), attempt=transferAttempt(file);
  attempt.begin('recognize');attempt.context.container='json';
  let panel;
  try {parseKnowledgeText(await file.text());} catch(error){panel=attempt.failure(error);}
  assert.equal(reported.length,1);
  assert.equal(reported[0][1].reason,'unsupported_format');
  assert.equal(reported[0][2],true);
  assert.equal(shared.length,0);
  assert(!JSON.stringify(reported[0][1]).includes('secret'));
  assert(panel.children[0].textContent.includes(attempt.context.reference));
  await panel.children[2].onclick();
  assert.equal(shared[0][0],file);
  assert.equal(shared[0][1].reference,attempt.context.reference);
  attempt.begin('apply');attempt.failure(Object.assign(Error('backend failure'),{status:500}));
  assert.equal(reported.length,1);
});

test('support upload envelopes contain the original bytes and report rejected uploads',async t=>{
  const bytes=new Uint8Array([0,10,128,255]),file=new File([bytes],'private-name.json');
  const tags={reference:'ab'.repeat(16),container:'json',connector:'unknown',reason:'unsupported_format',stage:'recognize'};
  let status=200;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url.href,'https://tracker.example/prefix/api/12/envelope/?sentry_key=public&sentry_version=7');
    assert.equal(options.credentials,'omit');
    const body=Buffer.from(await options.body.arrayBuffer()), headers=body.subarray(0,-bytes.length).toString();
    const [envelope,,event,attachment]=headers.trimEnd().split('\n').map(line=>JSON.parse(line));
    assert.equal(envelope.event_id,event.event_id);
    assert.equal(event.tags.reference,tags.reference);
    assert.equal(attachment.length,4);assert.equal(attachment.filename,'import.json');
    assert.deepEqual([...body.subarray(-4)],[...bytes]);
    assert(!headers.includes('private-name'));
    return new Response(null,{status});
  });
  const send=()=>sendSupportFile('https://public@tracker.example/prefix/12',file,tags);
  await send();status=413;await assert.rejects(send,/413/);
  const large=new Blob([new Uint8Array(39_000_001)]);
  const compressed=await supportAttachment(large,'zip');
  assert.equal(compressed.filename,'import.zip.gz');
  assert.equal((await new Response(compressed.payload.stream().pipeThrough(new DecompressionStream('gzip'))).blob()).size,large.size);
  await assert.rejects(supportAttachment({size:128*1024*1024+1} as Blob,'unknown'),/128 MB/);
});
