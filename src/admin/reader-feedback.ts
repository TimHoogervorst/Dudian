import type {Pool} from 'pg';

export async function storyStatistics(pool:Pool){
  const [activity,votes,feedback,settings]=await Promise.all([
    pool.query(`SELECT story_id,guest,count(*)::int AS opened,count(*) FILTER(WHERE started)::int AS started,
      count(*) FILTER(WHERE answered)::int AS answered,count(*) FILTER(WHERE finished)::int AS finished,
      count(*) FILTER(WHERE rating='up')::int AS up,count(*) FILTER(WHERE rating='down')::int AS down
      FROM story_activity GROUP BY story_id,guest`),
    pool.query(`SELECT story_id,count(*) FILTER(WHERE rating='up')::int AS up,count(*) FILTER(WHERE rating='down')::int AS down FROM story_ratings GROUP BY story_id`),
    pool.query(`SELECT story_id,count(*)::int AS total,count(*) FILTER(WHERE NOT resolved)::int AS open FROM reader_feedback WHERE kind='story' AND story_id IS NOT NULL GROUP BY story_id`),
    pool.query('SELECT started_at FROM feedback_settings')
  ]);
  const empty=()=>({opened:0,started:0,answered:0,finished:0,up:0,down:0});
  const entries=new Map<string,{guest:ReturnType<typeof empty>,account:ReturnType<typeof empty>,total:number,open:number}>();
  function get(id:string){
    let item=entries.get(id);
    if(!item){item={guest:empty(),account:empty(),total:0,open:0};entries.set(id,item);}
    return item;
  }
  for(const {story_id,guest,...counts} of activity.rows)Object.assign(guest?get(story_id).guest:get(story_id).account,counts);
  for(const {story_id,up,down} of votes.rows)Object.assign(get(story_id).account,{up,down});
  for(const {story_id,total,open} of feedback.rows)Object.assign(get(story_id),{total,open});
  return {since:settings.rows[0].started_at,stories:Object.fromEntries(entries)};
}

export async function inbox(pool:Pool){
  return (await pool.query(`SELECT id,kind,message,context,story_id,resolved,created_at,
      NULL::text AS username,NULL::smallint AS level_step,NULL::text AS status FROM reader_feedback
    UNION ALL SELECT r.id,'request','',NULL,NULL,r.status<>'requested',r.created_at,a.username,r.level_step,r.status
      FROM story_requests r JOIN accounts a ON a.id=r.account_id ORDER BY created_at DESC,id`)).rows;
}
