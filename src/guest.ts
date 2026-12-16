import type {Pool} from 'pg';
import type {Context} from './backend.ts';
import {body} from './http-body.ts';
import {storyActivity} from './feedback.ts';
import {questionLanguages} from './question-language.ts';
import {HttpError,type Story} from './store.ts';
import {storyFocusEntries} from './story-focus.ts';
import {dictionary} from './features/library.ts';
import {imageType} from './cover-image.ts';
import {catalogReadiness} from './catalog-readiness.ts';
import {prepareCover} from './catalog-metadata.ts';
import {prepareScenarioPaper} from './scenarios.ts';
import {bandAt} from './story-fit.ts';

export async function serveGuest(pool:Pool,ctx:Pick<Context,'req'|'res'|'url'|'json'>){
  const {url,json,res}=ctx;
  if(!(await catalogReadiness(pool)).ready)throw new HttpError(409,'The story catalog is being prepared.');
  if(url.pathname==='/api/guest/check' && ctx.req.method==='POST'){
    const {id,chapter,question,choice,version}=await body(ctx.req)??{};
    if(typeof id!=='string' || ![chapter,question,choice].every(n=>Number.isSafeInteger(n) && n>=0))
      throw new HttpError(400,'Choose an answer from the chapter.');
    const {rows}=await pool.query(`SELECT coalesce(v.content,s.content)->'chapters'->$2::int->'questions'->$3::int AS question
      FROM stories s LEFT JOIN story_versions v ON v.id=s.id AND v.version=$4 WHERE s.id=$1 AND s.id NOT LIKE 'extra-reading-%' AND (NOT s.archived OR v.id IS NOT NULL)`,[id,chapter,question,version??null]);
    const q=rows[0]?.question;
    if(!q || q.reviewRound || !q.choices[choice])throw new HttpError(400,'Choose an answer from the chapter.');
    await storyActivity(pool,ctx.req,{storyId:id,event:'answer'});
    return json(200,{correct:q.correct});
  }
  if(await dictionary(ctx))return;
  if(url.pathname==='/api/guest/catalog'){
    const {rows}=await pool.query(`SELECT id,(SELECT a.xmin::text FROM story_art a WHERE a.id=stories.id) AS "artRevision",title,coalesce(content#>>'{format,type}','book') AS "readingType",content->'preview' preview,content->>'difficulty' difficulty,
      content->>'targetBand' band,content->>'storyLevel' level,content->'cover' IS NOT NULL AS "hasCover"
      FROM stories WHERE NOT archived AND id NOT LIKE 'extra-reading-%' ORDER BY id`);
    return json(200,{stories:rows.map(({preview,band,level,...item})=>({...item,
      hskLevel:Number(band)||bandAt(Math.round(Number(level)*10)),focus:storyFocusEntries(preview)}))});
  }
  const match=/^\/api\/guest\/stories\/([^/]+)(\/art\/image)?$/.exec(url.pathname);
  if(!match)throw new HttpError(404,'Unknown guest endpoint.');
  const id=decodeURIComponent(match[1]);
  if(id.startsWith('extra-reading-')||id.startsWith('first-story-'))throw new HttpError(404,'Story not found.');
  const version=Number(url.searchParams.get('version'))||null;
  if(match[2]){
    const {rows}=await pool.query('SELECT CASE WHEN $2 THEN coalesce(dark_image,image) ELSE image END image FROM (SELECT image,dark_image FROM story_versions WHERE id=$1 AND version=$3 UNION ALL SELECT image,dark_image FROM story_art WHERE id=$1 AND $3 IS NULL) art',[id,url.searchParams.get('appearance')==='dark',version]);
    if(!rows[0]?.image){res.writeHead(302,{Location:'/baobao.png'});res.end();return;}
    res.writeHead(200,{'Content-Type':imageType(rows[0].image),'Cache-Control':url.searchParams.has('art')?'private, max-age=31536000, immutable':'private, max-age=60'});res.end(rows[0].image);return;
  }
  const result=await pool.query(`SELECT coalesce(v.content,s.content) content,coalesce(v.version,s.publication) version
    FROM stories s LEFT JOIN story_versions v ON v.id=s.id AND v.version=$2 WHERE s.id=$1 AND (NOT s.archived OR v.id IS NOT NULL)`,[id,version]);
  const story:Story=result.rows[0]?.content;
  if(!story)throw new HttpError(404,'Story not found.');
  prepareCover(story);
  prepareScenarioPaper(story);
  const {title,chapters,format,cover}=story;
  return json(200,{story:{id,version:result.rows[0].version,title,format,chapters:chapters.map(({questions,...chapter})=>({...chapter,
    questions:questions?.flatMap((q,index)=>{
      if(q.reviewRound)return [];
      const language=questionLanguages(story.storyLevel,q);
      return [{index,correct:url.searchParams.has('read')?q.correct:undefined,prompt:q.prompt[language.prompt],choices:q.choices.map(c=>c[language.choices])}];
    })
  })),cover:cover && {teaser:cover.teaser,tokens:cover.tokens}},
    focus:storyFocusEntries(story.preview)});
}
