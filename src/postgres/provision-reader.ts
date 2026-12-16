import {randomBytes} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {database,initializeDatabase,transaction} from './database.ts';
import {installTutorial} from '../tutorial-content.ts';

async function credential(file:string|undefined){
  if(!file)throw Error('Missing credential file path.');
  try{await writeFile(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}
  catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
  const value=(await readFile(file,'utf8')).trim();
  if(!/^[a-f0-9]{64}$/.test(value))throw Error('Invalid credential file.');
  return value;
}
const pool=database();
try{
  await initializeDatabase(pool);
  await transaction(pool,async db=>{
    await db.query('SELECT pg_advisory_xact_lock(128014,1)');
    await installTutorial(db);
    const backupCredential=join(dirname(process.env.ADMIN_CREDENTIAL_PATH!),'backup-password');
    for(const [role,file] of [['dudian_reader',process.env.READER_CREDENTIAL_PATH],['dudian_admin',process.env.ADMIN_CREDENTIAL_PATH],['dudian_backup',backupCredential]]){
      const password=await credential(file);
      if(!(await db.query('SELECT FROM pg_roles WHERE rolname=$1',[role])).rowCount)
        await db.query('CREATE ROLE '+role+' LOGIN');
      await db.query('ALTER ROLE '+role+" PASSWORD '"+password+"'");
    }
    await credential(process.env.ADMIN_SERVICE_SECRET_FILE);
    await db.query(`GRANT dudian_learner TO dudian_reader;
      GRANT dudian_catalog_writer TO dudian_admin;
      ALTER ROLE dudian_admin BYPASSRLS;
      GRANT pg_read_all_data TO dudian_backup;
      ALTER ROLE dudian_backup BYPASSRLS;`);
    await db.query(await readFile(new URL('./application-grants.sql',import.meta.url),'utf8'));
  });
}finally{await pool.end();}
