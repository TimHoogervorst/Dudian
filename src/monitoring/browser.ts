import {captureException,init,globalHandlersIntegration,getClient,metrics} from '@sentry/browser';
import {transferTags} from './transfer.ts';
import {sendSupportFile} from './transfer-attachment.ts';
import {dataCollection,diagnosticEvent} from './privacy.ts';

declare const monitoringConfig:{dsn:string,release?:string,service:'reader'|'admin',rate?:number,slow?:boolean};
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

type Timing={view?:string,prepare:number,prepareBudget:number,budget:number,hit:boolean,items:number,pending:number,blocked:number,paintDelay:number,
  api:{start:number,end:number,server:number,database:number}[]};
const slowReports=new Map<string,number>();
function hex(bytes:number){
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
function reportReaderTiming(action:string,start:number,end:number,detail:Timing){
  const {rate,slow}=monitoringConfig;
  if(rate===undefined || !['skeleton','home','stories','library','progression','chapter','answer','press','startup','save'].includes(action))return;
  const baseline=Math.random()<rate;
  const duration=end-start;
  const ratio=Math.max(detail.budget?duration/detail.budget:0,detail.prepareBudget?detail.prepare/detail.prepareBudget:0);
  const severity=!detail.budget?'unbudgeted':ratio>3?'very_slow':ratio>=1?'slow':'healthy';
  if(!baseline){
    if(!slow || !['slow','very_slow'].includes(severity))return;
    const key=action+severity;
    if((slowReports.get(key)??-Infinity)>end-60000)return;
    slowReports.set(key,end);
  }
  const time=(ms:number)=>(performance.timeOrigin+ms)/1000;
  const trace_id=hex(16),span_id=hex(8),event_id=hex(16);
  const ua=navigator.userAgent;
  const network=(navigator as Navigator & {connection?:{effectiveType?:string}}).connection?.effectiveType;
  const tags={workflow:'reader',view:detail.view==='retained'?'retained':detail.view==='built'?'built':'other',sample:baseline?'baseline':'diagnostic',severity,cache:detail.hit?'hit':'miss',
    device:innerWidth<=640?'phone':innerWidth<=1000?'tablet':'desktop',
    browser:/Edg/.test(ua)?'Edge':/Firefox/.test(ua)?'Firefox':/Chrome/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'Other',
    platform:/Android/.test(ua)?'Android':/iPhone|iPad/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'macOS':'Other',
    connection:network && ['4g','3g','2g','slow-2g'].includes(network)?network:'unknown'};
  // Export only measured durations. No request URLs, payloads, learner IDs or DOM text.
  const spans=detail.api.slice(0,32).map(r=>({
    op:'http.client',status:'ok',description:'Reader API',trace_id,parent_span_id:span_id,span_id:hex(8),
    start_timestamp:time(Number(r.start)),timestamp:time(Number(r.end)),
    data:{server_ms:Number(r.server),database_ms:Number(r.database)}
  }));
  const event={type:'transaction' as const,event_id,transaction:'reader.'+action,release,
    environment:'production',start_timestamp:time(start),timestamp:time(end),tags,spans,
    contexts:{trace:{trace_id,span_id,op:'reader.interaction',data:{budget_ms:Number(detail.budget),prepare_ms:Number(detail.prepare),prepare_budget_ms:Number(detail.prepareBudget),
      item_count:Number(detail.items),pending_count:Number(detail.pending),blocked_ms:Number(detail.blocked),paint_delay_ms:Number(detail.paintDelay)}}}};
  void getClient()?.getTransport()?.send([{event_id,sent_at:new Date().toISOString()},[[{type:'transaction'},event]]]).then(undefined,()=>{});
}

if(service==='reader') Object.assign(window,{
  ...(monitoringConfig.rate!==undefined?{reportReaderTiming}:{}),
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
