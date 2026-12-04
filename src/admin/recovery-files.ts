import {randomUUID} from 'node:crypto';
import {link, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export const archivePattern = /^dudian-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.dump$/;
export function isRecoveryArchive(name:unknown):name is string {
  return typeof name==='string' && !name.startsWith('.') && name.endsWith('.dump') &&
    Buffer.byteLength(name)<=255 && !/[\\/\x00-\x1f\x7f]/.test(name);
}
export const recoveryState = () => join(process.env.RECOVERY_STATE_DIR!, 'restore-state.json');
export const recoveryRequest = () => join(process.env.DATA_DIR!, '.restore-request.json');

export async function readJson(path:string) {
  try { return JSON.parse(await readFile(path,'utf8')); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

// Publish a complete file. An exclusive request also serializes concurrent clicks.
export async function publishJson(path:string, value:unknown, exclusive=false) {
  const temp=path+'.'+randomUUID();
  try {
    await writeFile(temp,JSON.stringify(value),{mode:0o600,flag:'wx'});
    if (exclusive) await link(temp,path);
    else await rename(temp,path);
  } finally { await rm(temp,{force:true}); }
}
