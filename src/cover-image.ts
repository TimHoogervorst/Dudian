import { readFileSync } from 'node:fs';
import { HttpError,type ReadingStore } from './store.ts';
export const imageLimit=12*1024*1024;
export function imageType(bytes:Buffer) {
  if(bytes.length>imageLimit)throw new HttpError(413,'Choose an image smaller than 12 MB.');
  if(bytes.length>24 && bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) && bytes.toString('ascii',12,16)==='IHDR')return 'image/png';
  if(bytes[0]===255 && bytes[1]===216 && bytes[2]===255)return 'image/jpeg';
  if(bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP')return 'image/webp';
  throw new HttpError(400,'Choose a PNG, JPEG, or WebP image.');
}
export async function portrait(store:ReadingStore) {
  const row=await store.db.prepare('SELECT portrait FROM art_settings WHERE id=1').get();
  return row?.portrait instanceof Uint8Array?Buffer.from(row.portrait):readFileSync(new URL('../public/baobao.png',import.meta.url));
}
