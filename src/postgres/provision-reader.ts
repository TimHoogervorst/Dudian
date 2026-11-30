import {randomBytes} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {database,initializeDatabase,transaction} from './database.ts';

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
    for(const [role,file] of [['dudian_reader',process.env.READER_CREDENTIAL_PATH],['dudian_admin',process.env.ADMIN_CREDENTIAL_PATH]]){
      const password=await credential(file);
      if(!(await db.query('SELECT FROM pg_roles WHERE rolname=$1',[role])).rowCount)
        await db.query('CREATE ROLE '+role+' LOGIN');
      await db.query('ALTER ROLE '+role+" PASSWORD '"+password+"'");
    }
    await credential(process.env.ADMIN_SERVICE_SECRET_FILE);
    await db.query(`GRANT dudian_learner TO dudian_reader;
      GRANT SELECT,INSERT,UPDATE(password_hash) ON accounts TO dudian_reader;
      GRANT SELECT,INSERT,DELETE ON sessions TO dudian_reader;
      GRANT SELECT,INSERT,UPDATE,DELETE ON password_setup TO dudian_reader;
      GRANT SELECT,UPDATE(enabled) ON reader_registration TO dudian_reader;
      GRANT dudian_catalog_writer TO dudian_admin;
      GRANT SELECT(id,username), DELETE ON accounts TO dudian_admin;
      GRANT SELECT(account_id) ON password_setup TO dudian_admin;
      GRANT SELECT ON reader_registration TO dudian_admin;
      GRANT SELECT,INSERT,UPDATE ON catalog_jobs TO dudian_admin;
      GRANT DELETE ON stories,story_art,story_levels TO dudian_admin;
      ALTER ROLE dudian_admin BYPASSRLS`);
  });
}finally{await pool.end();}
