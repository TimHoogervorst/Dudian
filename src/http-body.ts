import type { IncomingMessage } from 'node:http';
import { HttpError } from './store.ts';
export async function body(req: IncomingMessage, maxBytes = 1024*1024) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > maxBytes) throw new HttpError(413,'Request is too large.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400,'Expected a JSON request.'); }
}
