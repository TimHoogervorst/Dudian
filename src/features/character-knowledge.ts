import { readerFeature } from '../reader-feature.ts';
import { catalog } from '../catalog.ts';
import { sublevels } from '../story-levels.ts';
import { strength } from '../strength.ts';
import { nextTestLevel } from '../milestone-progress.ts';
import type { ReadingStore } from '../store.ts';
import { body } from '../http-body.ts';
import {planKnowledgeImport} from '../knowledge-import.ts';
import {importScores} from '../import-scores.ts';

const labels: Record<string,string> = {red:'Struggling', yellow:'Learning', green:'Strong', gold:'Perfect', gray:'Unseen'};
const csvHeader = 'dudian_version,kind,text,score,status,hsk_band,character_sublevel,evidence';

function operations({db}: ReadingStore) {
  async function project(request:ReturnType<typeof importScores>) {
    const stored = (await db.prepare('SELECT kind,text,score,estimated FROM reading_strength').all())
      .map(row=>({kind:row.kind,text:String(row.text),score:Number(row.score),estimated:Boolean(row.estimated)}));
    const cleared = await db.prepare("SELECT DISTINCT text FROM score_changes WHERE manual=1 AND kind='word' AND after_score=0").all();
    return planKnowledgeImport(stored,request.entries,new Set(cleared.map(row=>String(row.text))),await nextTestLevel(db));
  }
  return {
    async csv() {
      const strengths=await db.prepare('SELECT kind,text,score,estimated FROM reading_strength ORDER BY kind,text').all();
      const rows = strengths.map(({kind,text,score,estimated}) => [
        2, kind, '"'+String(text).replaceAll('"','""')+'"', score, labels[strength(Number(score)).color],
        kind==='word'?catalog.wordLevel(text):catalog.characterLevel(text),
        kind==='character'?sublevels.get(text)?.toFixed(1):'', estimated?'estimated':'direct'
      ].join(','));
      return '\uFEFF' + [csvHeader,...rows].join('\r\n') + '\r\n';
    },
    async preview(request:ReturnType<typeof importScores>, includeProgress:boolean) {
      return db.readSnapshot(async()=>{
        const {rows,words,progress,directProgress,directlySupported} = await project(request);
        if (request.legacy) return includeProgress ? {rows,progress:directProgress} : rows;
        return {rows,words,progress,directProgress,directlySupported};
      });
    },
    async apply(request:ReturnType<typeof importScores>) {
      return db.transaction(async () => {
        const plan = await project(request);
        const changes = plan.changes.filter(item=>request.includeEstimates || !item.estimated);
        if (changes.length) {
          await db.prepare(`WITH incoming AS (
            SELECT * FROM jsonb_to_recordset($1::jsonb) AS i(kind text,text text,score numeric,estimated boolean)
          ), prior AS MATERIALIZED (
            SELECT i.*,r.score AS previous FROM incoming i LEFT JOIN reading_strength r USING(kind,text)
          ), saved AS (
            INSERT INTO reading_strength(kind,text,score,estimated)
            SELECT kind,text,score,estimated FROM prior
            ON CONFLICT(account_id,kind,text) DO UPDATE SET score=excluded.score,estimated=excluded.estimated
            RETURNING kind,text
          ) INSERT INTO score_changes(kind,text,before_score,after_score,at,manual)
            SELECT p.kind,p.text,coalesce(p.previous,0),p.score,$2,1 FROM prior p JOIN saved USING(kind,text)
            WHERE coalesce(p.previous,0)<>p.score`).run(JSON.stringify(changes),Date.now());
          const {covered} = request.includeEstimates ? plan.progress : plan.directProgress;
          if (covered) await db.prepare('UPDATE reader_preferences SET placement_milestone=greatest(placement_milestone,$1) WHERE id=1 AND placement_milestone<$1').run(covered);
        }
        return {updated:changes.length};
      });
    }
  };
}

export default readerFeature(operations, async ({req,res,url,json}, knowledge) => {
  const path = url.pathname;
  if (path === '/api/character-knowledge/export' && req.method === 'GET') {
    const csv = await knowledge.csv();
    res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="dudian-reading-knowledge.csv"','Cache-Control':'no-store'});
    res.end(csv);
  } else if (req.method === 'POST' && path === '/api/character-knowledge/preview') {
    json(200,await knowledge.preview(importScores(await body(req, 5*1024*1024)),url.searchParams.has('progress')));
  } else if (req.method === 'POST' && path === '/api/character-knowledge/import') {
    json(200,await knowledge.apply(importScores(await body(req, 5*1024*1024))));
  } else return false;
  return true;
});
