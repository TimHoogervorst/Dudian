import type {ErrorEvent} from '@sentry/node';

export const dataCollection = {
  userInfo:false,cookies:false,httpHeaders:false,httpBodies:[],urlQueryParams:false,
  stackFrameVariables:false,frameContextLines:0,genAI:{inputs:false,outputs:false}
};

const errorTypes = new Set(['Error','TypeError','RangeError','ReferenceError','SyntaxError','URIError','AggregateError']);
const workflows = new Set(['request','session','proxy','browser','generation','backup','process']);
export function diagnosticRoute(url:string|undefined) {
  const path=url?.split(/[?#]/,1)[0]??'';
  if(/^\/api\/(session|registration|catalog-readiness|reader-count|login|register|logout|setup|setup-info)$/.test(path))return path;
  if(path.startsWith('/api/stories/'))return '/api/stories/:id';
  if(path.startsWith('/internal/admin/'))return '/internal/admin/:operation';
}

// Build a fresh event. Exception messages, frame context, breadcrumbs and SDK
// enrichment can all contain learner content, even with default PII disabled.
export function diagnosticEvent(event:ErrorEvent, service:string, defaultImpact:string,
  sourceFile:(filename:string)=>string|undefined):ErrorEvent|null {
  const workflow = String(event.tags?.workflow ?? 'process');
  const safeWorkflow = workflows.has(workflow) ? workflow : 'process';
  const values = event.exception?.values?.map(exception => {
    const type = errorTypes.has(exception.type ?? '') ? exception.type : 'Error';
    const frames = (exception.stacktrace?.frames ?? []).flatMap(frame => {
      const filename = sourceFile((frame.filename ?? '').split(/[?#]/,1)[0].replaceAll('\\','/'));
      return filename ? [{filename,lineno:frame.lineno,colno:frame.colno,in_app:true}] : [];
    });
    return {type,value:`${service} ${safeWorkflow} failure`,stacktrace:{frames}};
  });
  if (!values?.length) return null;
  return {
    type:event.type,event_id:event.event_id,timestamp:event.timestamp,platform:event.platform,level:'error',
    release:event.release,environment:'production',exception:{values},
    tags:{service,workflow:safeWorkflow,impact:event.tags?.impact === 'admin' ? 'admin' : defaultImpact,
      ...(event.tags?.route ? {route:diagnosticRoute(String(event.tags.route))} : {})}
  };
}
