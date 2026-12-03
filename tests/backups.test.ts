import assert from 'node:assert/strict';
import test from 'node:test';
import {backupStatus,requestBackup,saveBackupSettings} from '../src/admin/backups.ts';
import {testPool} from './postgres-fixture.ts';

test('backup edits preserve a due run, pausing clears it, and manual requests coalesce',async t=>{
  const pool=await testPool();
  const original=process.env.BACKUP_DIR;
  t.after(()=>{if(original===undefined)delete process.env.BACKUP_DIR;else process.env.BACKUP_DIR=original;});
  delete process.env.BACKUP_DIR;
  await assert.rejects(requestBackup(pool),/location required/);
  process.env.BACKUP_DIR='1';
  const settings={times:['18:00','06:00'],zone:'Europe/Amsterdam',retention:2,paused:false};
  await pool.query('UPDATE backup_runtime SET writable=true,heartbeat=now()');
  await saveBackupSettings(pool,settings);
  assert.deepEqual((await backupStatus(pool)).times,['06:00','18:00']);
  await pool.query("UPDATE backup_settings SET next_at='2025-01-01T10:00:00Z'");
  await saveBackupSettings(pool,{...settings,retention:1});
  assert.equal((await backupStatus(pool)).next_at.toISOString(),'2025-01-01T10:00:00.000Z');
  await saveBackupSettings(pool,{...settings,paused:true});
  assert.equal((await backupStatus(pool)).next_at,null);
  await requestBackup(pool);
  await assert.rejects(requestBackup(pool),/current run/);
  await assert.rejects(saveBackupSettings(pool,{...settings,times:['25:00']}),/daily backup times/);
  await assert.rejects(saveBackupSettings(pool,{...settings,times:[]}),/daily backup times/);
  await assert.rejects(saveBackupSettings(pool,{...settings,zone:'unknown'}),/valid time zone/);
  await assert.rejects(saveBackupSettings(pool,{...settings,retention:0}),/positive whole/);
});

test('daily backup slots follow local time through daylight saving changes',async()=>{
  const pool=await testPool();
  const next=async(after:string)=>(await pool.query(
    "SELECT next_backup(ARRAY['02:30'],'Europe/Amsterdam',$1) AS slot",[after])).rows[0].slot.toISOString();
  assert.equal(await next('2026-03-29T00:00Z'),'2026-03-29T01:30:00.000Z');
  assert.equal(await next('2026-10-25T00:45Z'),'2026-10-25T01:30:00.000Z');
  assert.equal(await next('2026-10-25T01:30Z'),'2026-10-26T01:30:00.000Z');
});
