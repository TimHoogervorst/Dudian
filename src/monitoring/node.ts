import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dataCollection,diagnosticEvent,diagnosticRoute} from './privacy.ts';
import {transferRequest} from './transfer.ts';

type Service = 'reader'|'backend'|'admin';
let sdk:typeof import('@sentry/node')|undefined;
export function monitoringConfig(service:Service) {
  const dsn = process.env[`SENTRY_${service.toUpperCase()}_DSN`];
  if (!dsn) return;
  try {
    const url = new URL(dsn);
    if (!['http:','https:'].includes(url.protocol) || !url.username || url.password || url.search || url.hash || !/\/\d+$/.test(url.pathname)) return;
    return {dsn,release:process.env.SENTRY_RELEASE || undefined,service};
  } catch { return; }
}

export async function startMonitoring(service:Service, workflow='process') {
  const config = monitoringConfig(service);
  if (!config) return;
  try {
    const root = fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/');
    const files = new Set<string>();
    for (const dir of ['src','scripts']) {
      for (const name of await readdir(root+dir,{recursive:true}).catch(()=>[] as string[])) {
        if (/\.(ts|mjs)$/.test(name)) files.add(dir+'/'+name.replaceAll('\\','/'));
      }
    }
    sdk = await import('@sentry/node');
    sdk.init({dsn:config.dsn,release:config.release,dataCollection,defaultIntegrations:false,enableOpenTelemetrySetup:false,
      integrations:[sdk.onUncaughtExceptionIntegration(),sdk.onUnhandledRejectionIntegration({mode:'strict'})],
      sendClientReports:false,initialScope:{tags:{workflow}},
      beforeSend:event=>diagnosticEvent(event,service,service==='admin'?'admin':'reader',filename=>{
        const path=filename.replace(/^file:\/\/\/?(?=[A-Za-z]:)/,'').replace(/^file:\/\//,'');
        const relative=path.startsWith(root)?path.slice(root.length):path;
        if(files.has(relative))return relative;
      })});
  } catch { console.warn('Error reporting could not be initialized.'); }
}

export function reportFailure(error:unknown, workflow:string, impact?:'reader'|'admin', url?:string,header?:unknown) {
  const transfer=transferRequest(url,header);
  sdk?.captureException(error,{tags:{...transfer,workflow:transfer?'knowledge_transfer':workflow,impact,route:diagnosticRoute(url)}});
}

let bundle:Promise<string>|undefined;
export async function browserMonitoringScript(service:'reader'|'admin') {
  const config=monitoringConfig(service);
  if (!config) return '';
  bundle ??= readFile(new URL('../../node_modules/.cache/dudian/monitor.js',import.meta.url),'utf8')
    .catch(error=>{bundle=undefined;throw error;});
  const rate=Number(process.env.SENTRY_PERFORMANCE_SAMPLE_RATE??0.1);
  const settings=service==='reader' && process.env.SENTRY_PERFORMANCE_ENABLED==='true'
    ?{...config,rate:rate>=0&&rate<=1?rate:0.1,slow:process.env.SENTRY_SLOW_INTERACTIONS_ENABLED!=='false'}
    :config;
  return `(()=>{const monitoringConfig=${JSON.stringify(settings)};\n${await bundle}\n})();`;
}
