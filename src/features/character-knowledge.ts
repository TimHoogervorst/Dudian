import { readerFeature } from '../reader-feature.ts';
import { catalog } from '../catalog.ts';
import { sublevels } from '../story-levels.ts';
import { progressForScores, recordedStrengths, strength } from '../strength.ts';
import { nextTestLevel } from '../milestone-progress.ts';
import { HttpError, type ReadingStore } from '../store.ts';
import { body } from '../http-body.ts';

const labels: Record<string,string> = {red:'Struggling', yellow:'Learning', green:'Strong', gold:'Perfect', gray:'Unseen'};
const csvHeader = 'dudian_version,character,score,status,hsk_band,character_sublevel';

function importScores(input: unknown) {
  if (!Array.isArray(input)) throw new HttpError(400,'Expected character scores.');
  const scores = new Map<string,number>();
  for (const row of input) {
    if (!Array.isArray(row) || row.length !== 2) throw new HttpError(400,'Invalid character score.');
    const [character,score] = row;
    if (typeof character !== 'string' || !/^\p{Script=Han}$/u.test(character) ||
        typeof score !== 'number' || !Number.isFinite(score) || score < -6 || score > 20)
      throw new HttpError(400,'Invalid character or reading strength.');
    scores.set(character, Math.max(scores.get(character) ?? -Infinity, score));
  }
  return scores;
}

function operations({db}: ReadingStore) {
  const read = () => db.prepare("SELECT text,score FROM reading_strength WHERE kind='character' ORDER BY text").all();
  async function project(scores:Map<string,number>) {
    const stored = await recordedStrengths(db);
    const characters = new Map(stored.filter(s=>s.kind==='character').map(s=>[s.text,s.score]));
    const rows = [...scores].map(([character,incoming])=>({character,incoming,current:characters.get(character) ?? null}));
    const gate = await nextTestLevel(db);
    const before = progressForScores(stored);
    for (const row of rows) characters.set(row.character,Math.max(row.current ?? -Infinity,row.incoming));
    const merged = stored.filter(s=>s.kind==='word');
    for (const [text,score] of characters) merged.push({kind:'character',text,score});
    const after = progressForScores(merged);
    // Only new curriculum credit can advance the learner's prior-knowledge baseline.
    const increased = after > before + 1e-12;
    const covered = increased ? Math.min(6,Math.floor(after+1e-10)) : 0;
    return {rows,covered,gate,progress:{current:Math.min(before,gate),projected:increased ? after : Math.min(before,gate),
      gate:!increased && before>gate ? gate : null}};
  }
  return {
    async csv() {
      const rows = (await read()).map(({text,score}) => [
        1, text, score, labels[strength(Number(score)).color], catalog.characterLevel(text), sublevels.get(text)?.toFixed(1)
      ].join(','));
      return '\uFEFF' + [csvHeader,...rows].join('\r\n') + '\r\n';
    },
    async preview(scores: Map<string,number>, includeProgress:boolean) {
      return db.readSnapshot(async()=>{
        const {rows,progress} = await project(scores);
        return includeProgress ? {rows,progress} : rows;
      });
    },
    async apply(scores: Map<string,number>) {
      return db.transaction(async () => {
        const {covered,gate} = await project(scores);
        // Manual changes participate in score history without inventing reading or review activity.
        const row = await db.prepare(`WITH incoming AS (
          SELECT * FROM unnest($1::text[], $2::numeric[]) AS i(text,score)
        ), prior AS MATERIALIZED (
          SELECT i.*,r.score AS previous FROM incoming i LEFT JOIN reading_strength r
            ON r.kind='character' AND r.text=i.text
        ), changed AS (
          INSERT INTO reading_strength(kind,text,score)
          SELECT 'character',text,score FROM prior WHERE previous IS NULL OR score>previous
          ON CONFLICT(account_id,kind,text) DO UPDATE SET score=excluded.score
            WHERE excluded.score>reading_strength.score
          RETURNING text,score
        ), logged AS (
          INSERT INTO score_changes(kind,text,before_score,after_score,at,manual)
          SELECT 'character',c.text,coalesce(p.previous,0),c.score,$3,1
          FROM changed c JOIN prior p USING(text) WHERE c.score<>coalesce(p.previous,0)
        ) SELECT count(*) AS updated FROM changed`).get([...scores.keys()],[...scores.values()],Date.now());
        if (covered>=gate) await db.prepare('UPDATE reader_preferences SET placement_milestone=greatest(placement_milestone,$1) WHERE id=1').run(covered);
        return {updated:Number(row!.updated)};
      });
    }
  };
}

export default readerFeature(operations, async ({req,res,url,json}, knowledge) => {
  const path = url.pathname;
  if (path === '/api/character-knowledge/export' && req.method === 'GET') {
    const csv = await knowledge.csv();
    res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="dudian-character-knowledge.csv"','Cache-Control':'no-store'});
    res.end(csv);
  } else if (req.method === 'POST' && path === '/api/character-knowledge/preview') {
    json(200,await knowledge.preview(importScores(await body(req, 5*1024*1024)),url.searchParams.has('progress')));
  } else if (req.method === 'POST' && path === '/api/character-knowledge/import') {
    json(200,await knowledge.apply(importScores(await body(req, 5*1024*1024))));
  } else return false;
  return true;
});
