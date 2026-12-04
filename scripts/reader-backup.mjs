import {execFile,execFileSync} from 'node:child_process';
import {constants} from 'node:fs';
import {access,readdir,readFile,rename,rm} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {devNull} from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {Client} from 'pg';
import {reportFailure,startMonitoring} from '../src/monitoring/node.ts';

const execute=promisify(execFile);
const directory=process.env.BACKUP_DIR;
if(!directory)throw Error('Set BACKUP_DIR to the backup destination.');
const archivePattern=/^dudian-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d\.\d{3}Z\.dump$/;
const excluded=['sessions','password_setup','artwork_credentials','backup_runtime'];

async function restore(name,target){
  if(!archivePattern.test(name)||!/^([a-z][a-z0-9_]{0,62})$/.test(target??''))
    throw Error('Usage: restore <dudian-...dump> <new_database_name>');
  const file=join(directory,name);
  await execute('pg_restore',['--list',file]);
  // createdb refuses an existing name, including the live reader database.
  // Inherit the operator's terminal so libpq can prompt for the owner password.
  execFileSync('createdb',['--template=template0',target],{stdio:'inherit'});
  execFileSync('pg_restore',['--single-transaction','--exit-on-error','--no-owner','--dbname',target,file],{stdio:'inherit'});
  console.log('Restored into '+target+'. Run migrations before connecting the reader.');
}

async function archive(connectionString){
  const name='dudian-'+new Date().toISOString().replaceAll(':','-')+'.dump';
  // The database advisory lock gives this installation one archive writer.
  const file=join(directory,'.dudian-backup.partial');
  try{
    await rm(file,{force:true});
    await execute('pg_dump',['--format=custom','--file',file,...(connectionString?['--dbname',connectionString]:[]),
      ...excluded.map(table=>'--exclude-table-data=public.'+table)]);
    // Read every compressed segment before publishing or pruning.
    await execute('pg_restore',['--file='+devNull,file]);
    await rename(file,join(directory,name));
  }finally{await rm(file,{force:true});}
}

async function prune(keep){
  const files=(await readdir(directory,{withFileTypes:true}))
    .filter(entry=>entry.isFile()&&archivePattern.test(entry.name)).map(entry=>entry.name).sort().reverse();
  for(const name of files.slice(keep))await rm(join(directory,name));
}

async function work(client,connectionString){
  await client.query('INSERT INTO backup_runtime(id) VALUES(1) ON CONFLICT DO NOTHING');
  await client.query(`UPDATE backup_runtime SET running=false,requested=true,failed=now(),error='Backup worker was interrupted.'
    WHERE id=1 AND running`);
  while(true){
    const writable=await access(directory,constants.W_OK|constants.X_OK).then(()=>true,()=>false);
    await client.query('BEGIN');
    let due,requested;
    try{
      // Take both rows in a fixed order. Schedule edits and manual requests
      // arriving during the dump take effect independently of this claim.
      if(writable)await client.query(`UPDATE backup_settings SET next_at=next_backup(times,zone,now())
        WHERE id=1 AND NOT paused AND next_at IS NULL`);
      const settings=(await client.query('SELECT NOT paused AND next_at<=now() AS due FROM backup_settings WHERE id=1 FOR UPDATE')).rows[0];
      due=settings.due;
      requested=(await client.query('SELECT requested FROM backup_runtime WHERE id=1 FOR UPDATE')).rows[0].requested;
      await client.query('UPDATE backup_runtime SET heartbeat=now(),writable=$1,requested=false,running=$2 WHERE id=1',[writable,!!(due||requested)]);
      if(due)await client.query('UPDATE backup_settings SET next_at=next_backup(times,zone,now()) WHERE id=1');
      await client.query('COMMIT');
    }catch(error){await client.query('ROLLBACK');throw error;}
    if(due||requested){
      const pulse=setInterval(()=>client.query('UPDATE backup_runtime SET heartbeat=now() WHERE id=1').catch(console.error),10000);
      let completed=false;
      try{
        if(!writable)throw Error('Backup destination is unavailable.');
        await archive(connectionString);
        completed=true;
        const {retention}= (await client.query('SELECT retention FROM backup_settings WHERE id=1')).rows[0];
        await prune(retention);
        await client.query('UPDATE backup_runtime SET succeeded=now(),running=false WHERE id=1');
      }catch(error){
        reportFailure(error,'backup','admin');
        console.error(error.message);
        const message=completed?'Backup saved, but old archives could not be removed.':'Backup failed. Check destination space, permissions, and worker logs.';
        await client.query(`UPDATE backup_runtime SET failed=now(),error=$1,running=false,
          succeeded=CASE WHEN $2 THEN now() ELSE succeeded END WHERE id=1`,[message,completed]);
      }finally{clearInterval(pulse);}
    }
    await delay(5000);
  }
}

process.umask(0o077);
if(process.argv[2]==='restore')await restore(process.argv[3],process.argv[4]);
else if(process.argv[2]==='schedule'){
  await startMonitoring('admin','backup');
  if(process.send)process.once('disconnect',()=>process.exit());
  process.env.PGUSER='dudian_backup';
  process.env.PGPASSWORD=(await readFile(join(dirname(process.env.READER_PASSWORD_FILE),'backup-password'),'utf8')).trim();
  let connectionString;
  if(process.env.DATABASE_URL){
    const url=new URL(process.env.DATABASE_URL);
    url.username=process.env.PGUSER;
    url.password='';
    url.searchParams.delete('user');
    url.searchParams.delete('password');
    connectionString=url.toString();
  }
  const client=new Client({connectionString});
  await client.connect();
  try{
    await client.query('SELECT pg_advisory_lock(128014,2)');
    await work(client,connectionString);
  }finally{await client.end();}
}else throw Error('Choose schedule or restore.');
