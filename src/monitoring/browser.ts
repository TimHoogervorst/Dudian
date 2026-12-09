import {captureException,init,globalHandlersIntegration,getClient,metrics} from '@sentry/browser';
import {transferTags} from './transfer.ts';
import {sendSupportFile} from './transfer-attachment.ts';
import {dataCollection,diagnosticEvent} from './privacy.ts';

declare const monitoringConfig:{dsn:string,release?:string,service:'reader'|'admin'};
declare const browserFiles:string[];
const files=new Set(browserFiles);
const {service,dsn,release}=monitoringConfig;
init({dsn,release,defaultIntegrations:false,integrations:[globalHandlersIntegration()],
  dataCollection,
  beforeSendMetric:metric=>metric.name==='knowledge_transfer.outcome' ? {...metric,attributes:transferTags(metric.attributes)} : null,
  sendClientReports:false,transportOptions:{fetchOptions:{credentials:'omit',referrerPolicy:'no-referrer'}},
  initialScope:{tags:{workflow:'browser'}},
  beforeSend:(event,hint)=>{
    const error=hint.originalException;
    if(error instanceof Error && ['HttpResponseError','AbortError'].includes(error.name))return null;
    return diagnosticEvent(event,service,service,filename=>{
    try {
      const url=new URL(filename,location.href);
      if(url.origin===location.origin && files.has(url.pathname))return url.pathname;
    } catch { /* Non-URL frames carry no trusted source location. */ }
    });
  }});
Object.assign(window,{reportBrowserError:(error:unknown)=>captureException(error)});

if(service==='reader') Object.assign(window,{
  reportTransfer(error:unknown,context:unknown,expected:boolean) {
    const tags=transferTags(context);
    if(expected) {
      metrics.count('knowledge_transfer.outcome',1,{attributes:{stage:tags.stage,reason:tags.reason,connector:tags.connector,container:tags.container}});
    } else captureException(error,{tags:{...tags,workflow:'knowledge_transfer'}});
  },
  traceTransfer(context:unknown,start:number,end:number) {
    const tags=transferTags(context);
    if(!tags.reference || !tags.stage || parseInt(tags.reference.slice(0,4),16)>=6554) return;
    const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    // Explicit, sampled stage transactions avoid recording DOM, SQL or HTTP data.
    const event={type:'transaction' as const,event_id:id,transaction:'knowledge_transfer.'+tags.stage,
      environment:'production',release,start_timestamp:start/1000,timestamp:end/1000,tags,
      contexts:{trace:{trace_id:tags.reference,span_id:id.slice(0,16),op:'knowledge_transfer'}},spans:[]};
    void getClient()?.getTransport()?.send([{event_id:id,sent_at:new Date().toISOString()},[[{type:'transaction'},event]]]).then(undefined,()=>{});
  },
  shareTransferFile:(file:File,context:unknown)=>sendSupportFile(dsn,file,transferTags(context),release)
});
