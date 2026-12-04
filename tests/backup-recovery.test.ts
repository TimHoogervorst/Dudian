import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,mkdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {requestRestore} from '../src/admin/backups.ts';
import {recoveryRequest} from '../src/admin/recovery-files.ts';

test('restore only queues one existing archive from the configured directory',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'dudian-restore-'));
  for(const key of ['BACKUP_DIR','RECOVERY_STATE_DIR','DATA_DIR']){
    const prior=process.env[key];
    t.after(()=>{if(prior===undefined)delete process.env[key];else process.env[key]=prior;});
    process.env[key]=dir;
  }
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await writeFile(join(dir,'imported.dump'),'fixture');
  await mkdir(join(dir,'directory.dump'));
  for(const name of ['../imported.dump','..\\imported.dump','.hidden.dump','notes.sql'])
    await assert.rejects(requestRestore(name),{status:400});
  for(const name of ['missing.dump','directory.dump'])
    await assert.rejects(requestRestore(name),{status:404});
  const requests=await Promise.allSettled([requestRestore('imported.dump'),requestRestore('imported.dump')]);
  assert.equal(requests.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(requests.find(result=>result.status==='rejected')?.reason.status,409);
  assert.equal(JSON.parse(await readFile(recoveryRequest(),'utf8')).archive,'imported.dump');
});
