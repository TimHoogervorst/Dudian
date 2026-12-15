import {isIPv4} from 'node:net';
const address=new URL(process.env.READER_ORIGIN ?? 'http://localhost:3000');
if(address.origin!==address.href.replace(/\/$/,'') ||
   (address.protocol!=='https:' && !(address.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(address.hostname))))
  throw Error('READER_ORIGIN must be an HTTPS origin or a local HTTP origin.');
export const readerOrigin=address.origin;

export function allowedOrigin(origin:string,host:unknown,lan=process.env.ALLOW_LAN_DEV==='true'){
  if(origin===readerOrigin)return true;
  if(!lan || address.protocol!=='http:' || origin!=='http://'+host)return false;
  try {
    const url=new URL(origin);
    if(url.origin!==origin || url.port!==address.port || !isIPv4(url.hostname))return false;
    const [a,b]=url.hostname.split('.').map(Number);
    return a===10 || a===192&&b===168 || a===172&&b>=16&&b<=31;
  }catch{return false;}
}
