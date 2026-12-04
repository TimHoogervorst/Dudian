import {captureException,init,globalHandlersIntegration} from '@sentry/browser';
import {dataCollection,diagnosticEvent} from './privacy.ts';

declare const monitoringConfig:{dsn:string,release?:string,service:'reader'|'admin'};
declare const browserFiles:string[];
const files=new Set(browserFiles);
const {service,dsn,release}=monitoringConfig;
init({dsn,release,defaultIntegrations:false,integrations:[globalHandlersIntegration()],
  dataCollection,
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
