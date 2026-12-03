import type {Pool} from 'pg';
import {HttpError} from '../store.ts';

export async function backupStatus(pool:Pool){
  const result=await pool.query(`SELECT s.*,r.writable,r.running,r.requested,r.succeeded,r.failed,r.error,
    coalesce(r.heartbeat>now()-interval '45 seconds',false) AS online
    FROM backup_settings s LEFT JOIN backup_runtime r USING(id) WHERE s.id=1`);
  return {...result.rows[0],configured:!!process.env.BACKUP_DIR};
}

export async function saveBackupSettings(pool:Pool,input:any){
  const {times,zone,retention,paused}=input??{};
  if(!Array.isArray(times)||!times.length||times.length>1440||
    times.some(t=>typeof t!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))||new Set(times).size!==times.length)
    throw new HttpError(400,'Choose distinct daily backup times.');
  if(!Number.isInteger(retention)||retention<1||retention>2147483647)
    throw new HttpError(400,'Choose a positive whole number of backups to keep.');
  if(typeof paused!=='boolean'||typeof zone!=='string'||zone.length>128||
    !(await pool.query('SELECT FROM pg_timezone_names WHERE name=$1',[zone])).rowCount)
    throw new HttpError(400,'Choose a valid time zone and schedule.');
  try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{throw new HttpError(400,'Choose an IANA time zone such as Europe/Amsterdam.');}
  await pool.query(`UPDATE backup_settings SET
    next_at=CASE WHEN $4 OR NOT $5 THEN NULL
      WHEN next_at IS NULL AND NOT EXISTS(SELECT FROM backup_runtime WHERE writable) THEN NULL
      WHEN times=$1 AND zone=$2 AND paused=$4 THEN next_at ELSE next_backup($1,$2,now()) END,
    times=$1,zone=$2,retention=$3,paused=$4 WHERE id=1`,[times.sort(),zone,retention,paused,!!process.env.BACKUP_DIR]);
}

export async function requestBackup(pool:Pool){
  if(!process.env.BACKUP_DIR)throw new HttpError(409,'Backup location required.');
  const result=await pool.query(`UPDATE backup_runtime SET requested=true WHERE id=1
    AND writable AND heartbeat>now()-interval '45 seconds' AND NOT running AND NOT requested`);
  if(!result.rowCount)throw new HttpError(409,'Check the backup worker, destination, and current run.');
}
