import type {Pool} from 'pg';
import {randomUUID} from 'node:crypto';
import {transaction} from '../postgres/database.ts';

type Task={key:string;label:string};

// The parent owns the story's queue slot and the editorial decision. Its children
// never enter the standalone generation queue or compete for a second story lock.
export async function reviewBatch(pool:Pool,story:string,parent:string,revision:string,tasks:Task[]){
  const children=tasks.map(({key,label},position)=>({id:randomUUID(),key,label,position}));
  const ids=new Map(children.map(c=>[c.key,c.id]));
  await pool.query(`INSERT INTO catalog_jobs(id,story_id,batch_id,stage,request)
    SELECT c.id,$1,$2,'waiting',jsonb_build_object('action','review-check','only',c.key,'label',c.label,'position',c.position)
    FROM jsonb_to_recordset($3) AS c(id uuid,key text,label text,position int)
    WHERE EXISTS(SELECT FROM catalog_jobs WHERE id=$2 AND stage<>'deleted')`,[story,parent,JSON.stringify(children)]);
  return {
    async stage(key:string,stage:'checking'|'editorial',detail:string){
      const updated=await pool.query(`UPDATE catalog_jobs SET stage=$2,detail=$3 WHERE id=$1 AND stage<>'deleted'
        AND EXISTS(SELECT FROM story_drafts WHERE id=$4 AND revision=$5)`,[ids.get(key),stage,detail,story,revision]);
      if(!updated.rowCount)throw Error('Draft changed during review. Review again.');
    },
    async finish(key:string,result:unknown,detail:string,error?:string){
      await transaction(pool,async db=>{
        const saved=await db.query(`UPDATE story_drafts SET checks=jsonb_set(checks,ARRAY[$3::text],$4)
          WHERE id=$1 AND revision=$2`,[story,revision,key,JSON.stringify(result)]);
        if(!saved.rowCount)throw Error('Draft changed during review. Review again.');
        const updated=await db.query(`UPDATE catalog_jobs SET stage=$2,detail=$3,error=$4 WHERE id=$1 AND stage<>'deleted'`,
          [ids.get(key),error?'failed':'completed',detail,error??null]);
        if(!updated.rowCount)throw Error('Review cancelled.');
      });
    },
    async stop(){
      await pool.query(`UPDATE catalog_jobs SET stage='failed',error='Review interrupted. Retry on the current draft.'
        WHERE batch_id=$1 AND stage IN ('waiting','checking','editorial')`,[parent]);
    }
  };
}

export async function runChecks<T>(tasks:T[],slots:number,run:(task:T)=>Promise<void>){
  let next=0;
  async function worker(){
    while(next<tasks.length){
      const task=tasks[next++];
      try{await run(task);}catch(error){next=tasks.length;throw error;}
    }
  }
  const workers=await Promise.allSettled(Array.from({length:Math.min(slots,tasks.length)},worker));
  for(const result of workers)if(result.status==='rejected')throw result.reason;
}
