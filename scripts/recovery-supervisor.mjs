import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {Client} from 'pg';
import {setTimeout as delay} from 'node:timers/promises';
import {readJson,recoveryState} from '../src/admin/recovery-files.ts';

// The process group includes the scheduler and any pg_dump it has started.
let child, guard, closing=false, stopping=false;
function stop(signal) {
  if (!child) return;
  try { process.kill(-child.pid,signal); }
  catch(error) { if(error.code!=='ESRCH') throw error; }
}
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{closing=true;stop('SIGTERM');});
let epoch;
while (!closing) {
  const state=await readJson(recoveryState());
  const paused=state?.phase==='switching';
  if(child && (paused || state?.epoch!==epoch)) {
    stopping=true;
    stop('SIGKILL');
    await new Promise(resolve=>child.once('close',resolve));
    child=null;
    await guard.end();
    stopping=false;
  }
  if(!paused && !child && !closing) {
    // PostgreSQL refuses the rename until this process group is fully stopped.
    guard=new Client({password:(await readFile(process.env.READER_PASSWORD_FILE,'utf8')).trim()});
    guard.on('error',()=>{stop('SIGKILL');process.exit(1);});
    await guard.connect();
    epoch=state?.epoch;
    child=spawn(process.execPath,process.argv.slice(2),{stdio:'inherit',detached:true});
    child.once('exit',(code,signal)=>{
      if(stopping || closing)return;
      process.exit(code || 1);
    });
  }
  await delay(250);
}
await guard?.end();
