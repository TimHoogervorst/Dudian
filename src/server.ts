// Integration entry point for callers supplying their own database pool.
import type {Pool} from 'pg';
import {createBackend} from './backend.ts';
import {createWeb} from './web.ts';
export type {Context} from './backend.ts';
export {body} from './http-body.ts';

export async function createApp(pool:Pool){
  const backend=await createBackend(pool);
  const address=await backend.listen({host:'127.0.0.1',port:0});
  const web=createWeb(address);
  web.once('close',()=>{void backend.close();});
  return web;
}
