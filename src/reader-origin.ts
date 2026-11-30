const address=new URL(process.env.READER_ORIGIN ?? 'http://localhost:3000');
if(address.origin!==address.href.replace(/\/$/,'') ||
   (address.protocol!=='https:' && !(address.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(address.hostname))))
  throw Error('READER_ORIGIN must be an HTTPS origin or a local HTTP origin.');
export const readerOrigin=address.origin;
