import assert from 'node:assert/strict';
import test from 'node:test';
import {diagnosticEvent} from '../src/monitoring/privacy.ts';
import {browserMonitoringScript,monitoringConfig} from '../src/monitoring/node.ts';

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
