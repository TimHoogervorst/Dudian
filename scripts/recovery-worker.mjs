import {Client,Pool} from 'pg';
import {randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {open,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {isRecoveryArchive,publishJson,readJson,recoveryRequest,recoveryState} from '../src/admin/recovery-files.ts';
import {initializeDatabase} from '../src/postgres/database.ts';

const live=process.env.PGDATABASE;
if (!live || ['postgres','template0','template1'].includes(live)) throw Error('Recovery requires a dedicated application database.');
const control=new Client({database:'postgres'});
await control.connect();
await control.query('SELECT pg_advisory_lock(128014, 17)');
const identifier=name=>'"'+name.replaceAll('"','""')+'"';
const save=state=>publishJson(recoveryState(),state);

function run(command,args,database,stdin='ignore') {
  return new Promise((resolve,reject)=>{
    const child=spawn(command,args,{env:{...process.env,PGDATABASE:database},stdio:[stdin,'inherit','inherit']});
    child.once('error',reject);
    child.once('exit',(code,signal)=>code===0?resolve():reject(Error(command+' failed ('+(signal||code)+')')));
  });
}
async function exists(name) {
  return (await control.query('SELECT FROM pg_database WHERE datname=$1',[name])).rowCount>0;
}
async function complete(state) {
  await save({...state,phase:'complete',epoch:state.id});
}
async function swap(state) {
  for(let attempt=0;;attempt++) {
    await control.query('BEGIN');
    try {
      await control.query("SET LOCAL lock_timeout='2s'");
      await control.query('ALTER DATABASE '+identifier(live)+' RENAME TO '+identifier(state.previous));
      await control.query('ALTER DATABASE '+identifier(state.staging)+' RENAME TO '+identifier(live));
      await control.query('COMMIT');
      return;
    } catch(error) {
      await control.query('ROLLBACK');
      if(!['55006','55P03'].includes(error.code)||attempt>=8)throw error;
      await delay(500);
    }
  }
}

async function recover(state) {
  try {
    const file=await open(join(process.env.BACKUP_DIR,state.archive),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try {
      if(!(await file.stat()).isFile())throw Error('Archive is unavailable.');
      await control.query('CREATE DATABASE '+identifier(state.staging)+' TEMPLATE template0');
      await run('pg_restore',['--single-transaction','--exit-on-error','--no-owner','--dbname',state.staging],state.staging,file.fd);
    } finally {await file.close();}
    const candidate=new Pool({database:state.staging});
    try {
      const schema=await candidate.query('SELECT max(version) AS version FROM dudian_schema_versions');
      if(!schema.rows[0].version)throw Error('Missing Dudian schema version.');
      await initializeDatabase(candidate);
      await candidate.query(await readFile(new URL('../src/postgres/application-grants.sql',import.meta.url),'utf8'));
    } finally {await candidate.end();}
    await save({...state,phase:'switching'});
    await swap(state);
    await complete(state);
  } catch(error) {
    console.error('Restore failed:',error.message);
    await settle(state);
  }
}

// Resolve interruptions from the committed database names, including a crash
// between the atomic rename and publication of its result.
async function settle(state) {
  if(await exists(state.previous) && !await exists(state.staging))return complete(state);
  if(await exists(state.staging))await control.query('DROP DATABASE '+identifier(state.staging)+' WITH (FORCE)');
  await save({...state,phase:'failed'});
}

const prior=await readJson(recoveryState());
if(prior && ['preparing','switching'].includes(prior.phase)) await settle(prior);
for(;;) {
  const request=await readJson(recoveryRequest());
  if(request) {
    const last=await readJson(recoveryState());
    if(last?.id!==request.id && isRecoveryArchive(request.archive)) {
      const suffix=randomUUID().replaceAll('-','');
      const state={id:request.id,archive:request.archive,phase:'preparing',epoch:last?.epoch,
        previous:'dudian_previous_'+suffix,staging:'dudian_restore_'+suffix};
      await save(state);
      await recover(state);
    }
    await rm(recoveryRequest(),{force:true});
  }
  await delay(500);
}
