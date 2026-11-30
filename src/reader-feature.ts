import type {Context} from './backend.ts';
import type {ReadingStore} from './store.ts';

export function readerFeature<Operations>(
  bind:(store:ReadingStore)=>Operations,
  handle:(context:Omit<Context,'store'>,operations:Operations)=>Promise<boolean>
){
  return ({store,...request}:Context)=>handle(request,bind(store));
}
