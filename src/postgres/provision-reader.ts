import {randomBytes} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {database,initializeDatabase,transaction} from './database.ts';

const pool=database();
try{
  await initializeDatabase(pool);
  const file=process.env.READER_CREDENTIAL_PATH;
  if(!file)throw Error('Set READER_CREDENTIAL_PATH to the reader password file.');
  try{await writeFile(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}
  catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
  const password=(await readFile(file,'utf8')).trim();
  if(!/^[a-f0-9]{64}$/.test(password))throw Error('Invalid reader credential file.');
  await transaction(pool,async db=>{
    await db.query('SELECT pg_advisory_xact_lock(128014,1)');
    if(!(await db.query("SELECT FROM pg_roles WHERE rolname='dudian_reader'")).rowCount)
      await db.query('CREATE ROLE dudian_reader LOGIN');
    await db.query("ALTER ROLE dudian_reader PASSWORD '"+password+"'");
    await db.query('GRANT dudian_learner TO dudian_reader');
    await db.query('GRANT SELECT,INSERT ON accounts TO dudian_reader');
    await db.query('GRANT SELECT,INSERT,DELETE ON sessions TO dudian_reader');
  });
}finally{await pool.end();}
