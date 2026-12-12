import {test} from 'node:test';
import assert from 'node:assert/strict';
import {testStore} from './postgres-fixture.ts';
import {loadVersion,versionAction} from '../src/admin/versions.ts';
import {enqueueAction} from '../src/admin/job-history.ts';
import {runReview,ready} from '../src/admin/review.ts';
import {queueEditorJob,edition} from '../src/admin/story-editor.ts';
import {listCatalogStories} from '../src/admin/insights.ts';
import type {Story} from '../src/store.ts';

async function fixture(){
  const store=await testStore(),pool=store.db.pool;
  await pool.query('UPDATE art_settings SET enabled=0');
  const id='versioned';
  const story:Story={id,title:'Tea',storyLevel:0.5,chapters:[{title:'Tea',paragraphs:[[{text:'茶',entry:'茶',sense:1}]],
    translations:['Tea'],questions:[{word:'茶',sense:1,characters:[],prompt:{en:'What drink?',zh:''},choices:['Tea','Water','Juice'].map(en=>({en,zh:''})),correct:0,paragraph:0,token:0}]}]};
  await store.saveStory(story);
  const review=async(write:(prompt:string)=>Promise<string>)=>{
    const job=await enqueueAction(pool,id,'review');
    await runReview(pool,id,job.id,write);
    return loadVersion(pool,id);
  };
  return {store,pool,id,review};
}
const pass=async(prompt:string)=>JSON.stringify(prompt.startsWith('Reconstruct')?{plan:'Tea in one chapter.'}:{findings:[]});

test('legacy review is lazy, publication is explicit and rollback preserves a draft and pinned sessions',async()=>{
  const {store,pool,id,review}=await fixture();
  const old=await loadVersion(pool,id);
  assert.equal(old.plan,'');assert.equal(old.live,1);assert.equal(old.draft,undefined);
  await store.startReading(id);
  const draft=await review(pass);
  assert.equal(draft.version,2);assert.ok(ready(draft.checks));assert.ok(draft.plan);
  assert.equal((await listCatalogStories(pool,true)).filter(s=>s.id===id).length,1);
  await queueEditorJob(pool,id,'check-edits',{version:2,edition:edition(draft.story),revision:draft.revision,
    title:'New tea',teaser:'',focus:[],plan:draft.plan,chapters:[{title:'Tea',paragraphs:[{text:'茶',english:'Tea'}]}]});
  await assert.rejects(versionAction(pool,id,'publish',draft),/Review/);
  const calls:string[]=[];
  const verified=await review(async prompt=>{calls.push(prompt);return pass(prompt);});
  assert.equal(calls.length,1);assert.match(calls[0],/continuity/);
  await versionAction(pool,id,'publish',verified);
  assert.equal((await store.story(id)).title,'Tea');
  const next=await testStore(pool);
  assert.equal((await next.startReading(id)).title,'New tea');
  await versionAction(pool,id,'draft',{version:1});
  await versionAction(pool,id,'publish',{version:1});
  assert.equal((await next.story(id)).title,'New tea');
  const state=await loadVersion(pool,id);
  assert.equal(state.live,1);assert.equal(state.draft,3);
  assert.deepEqual(state.versions,[2,1]);
  await assert.rejects(versionAction(pool,id,'draft',{version:2}),/existing draft/);
  await versionAction(pool,id,'discard',{version:3});
  assert.equal((await loadVersion(pool,id)).version,1);
});
test('failed reviewers and stale responses cannot authorize publication',async()=>{
  const {pool,id,review}=await fixture();
  const failed=await review(async prompt=>prompt.includes('continuity')?JSON.stringify({findings:[{problem:'Wrong day'},{problem:'Wrong name'}]}):pass(prompt));
  assert.equal(failed.checks.find(c=>c.key==='coherence')?.findings.length,2);
  await assert.rejects(versionAction(pool,id,'publish',failed),/Review/);
  await assert.rejects(review(async()=>'{bad json'),/unavailable/);
  await assert.rejects(review(async prompt=>{
    await pool.query("UPDATE story_drafts SET plan=to_jsonb('new plan'::text) WHERE id=$1",[id]);
    return pass(prompt);
  }),/changed during review/);
  assert.equal((await loadVersion(pool,id)).live,1);
});
test('changing Chinese saves without an AI call and the next review only translates stale paragraphs',async()=>{
  const {pool,id,review}=await fixture();
  const draft=await review(pass);
  const input={version:2,edition:edition(draft.story),revision:draft.revision,title:'Tea',teaser:'',focus:[],plan:draft.plan,
    chapters:[{title:'Tea',paragraphs:[{text:'茶！',english:'Tea',translate:true}]}]};
  assert.deepEqual(await queueEditorJob(pool,id,'check-edits',input),{saved:true});
  const edited=await loadVersion(pool,id);
  assert.equal(edited.story.chapters[0].translations?.[0],null);
  assert.equal(edited.checks.find(c=>c.key==='translations')?.status,'Failed');
  let translations=0;
  const refreshed=await review(async prompt=>{
    if(prompt.startsWith('Translate')){translations++;return JSON.stringify('Tea!');}
    return pass(prompt);
  });
  assert.equal(translations,1);
  assert.equal(refreshed.story.chapters[0].translations?.[0],'Tea!');
  assert.ok(ready(refreshed.checks));
  await review(async()=>{throw Error('Fresh checks should be reused.');});
});
test('initial repair stops at the retry limit and leaves the unresolved finding on the draft',async()=>{
  const {pool,id}=await fixture();
  const {id:job}=await enqueueAction(pool,id,'review');
  let reviews=0;
  await runReview(pool,id,job,async prompt=>{
    if(prompt.startsWith('Translate'))return JSON.stringify('Tea!');
    if(prompt.includes('continuity')){
      reviews++;
      return JSON.stringify({findings:[{chapter:0,paragraph:0,problem:'Continuity',replacement:reviews%2?'茶！':'茶。'}]});
    }
    return pass(prompt);
  },undefined,3);
  assert.equal(reviews,4);
  const draft=await loadVersion(pool,id);
  const check=draft.checks.find(c=>c.key==='coherence')!;
  assert.equal(check.status,'Failed');assert.equal(check.attempts.length,4);
  assert.equal(draft.live,1);assert.equal(draft.draft,2);
});
