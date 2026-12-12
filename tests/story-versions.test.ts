import {eligible,replacePractice} from '../src/admin/practice.ts';
import {catalog} from '../src/catalog.ts';
import {wordReviewCards} from '../src/word-review.ts';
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
test('verification leaves stale translations for an explicit fix',async()=>{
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
  assert.equal(translations,0);
  assert.equal(refreshed.story.chapters[0].translations?.[0],null);
  assert.ok(!ready(refreshed.checks));
  const job=await enqueueAction(pool,id,'fix');
  await runReview(pool,id,job.id,async prompt=>prompt.startsWith('Correct the chapter')?
    JSON.stringify({paragraphs:[{paragraph:0,english:'Tea!'}]}):pass(prompt),undefined,0,undefined,{action:'fix'});
  const fixed=await loadVersion(pool,id);
  assert.equal(fixed.story.chapters[0].translations?.[0],'Tea!');
  assert.ok(ready(fixed.checks));
  await review(async()=>{throw Error('Fresh checks should be reused.');});
});
test('initial repair stops when no progress is made and leaves the unresolved finding on the draft',async()=>{
  const {pool,id}=await fixture();
  const {id:job}=await enqueueAction(pool,id,'review');
  let reviews=0;
  await runReview(pool,id,job,async prompt=>{
    if(prompt.startsWith('Correct the chapter'))return JSON.stringify({paragraphs:[{paragraph:0,text:'茶！',english:'Tea!'}]});
    if(prompt.includes('continuity')){
      reviews++;
      return JSON.stringify({findings:[{chapter:0,paragraph:0,problem:'Continuity',replacement:reviews%2?'茶！':'茶。'}]});
    }
    return pass(prompt);
  },undefined,3);
  assert.equal(reviews,2);
  const draft=await loadVersion(pool,id);
  const check=draft.checks.find(c=>c.key==='coherence')!;
  assert.equal(check.status,'Failed');assert.equal(check.attempts.length,2);
  assert.equal(draft.live,1);assert.equal(draft.draft,2);
});

test('one story exception groups duplicate evidence, survives publication and can be revoked',async()=>{
  const {pool,id,review}=await fixture();
  const level={category:'level',subject:'茶',problem:'Too advanced',paragraph:0};
  const findings=[level,{...level,evidence:'Second report'},{...level,category:'sense',problem:'Wrong sense'}];
  const draft=await review(async p=>p.startsWith('Check HSK')?JSON.stringify({findings}):pass(p));
  const language=draft.checks.find(c=>c.key==='language-0')!;
  assert.equal(language.findings.length,2);
  assert.equal(language.findings[0].reports?.length,2);
  const key=language.findings[0].rule!.key;
  await versionAction(pool,id,'ignore',{...draft,key});
  const ignored=await loadVersion(pool,id);
  assert.deepEqual(ignored.checks.flatMap(c=>c.findings.map(f=>f.problem)),['Wrong sense']);
  const verified=await review(async p=>{
    assert.match(p,/Too advanced/);
    return JSON.stringify({findings:[level]});
  });
  assert.ok(ready(verified.checks));
  await versionAction(pool,id,'publish',verified);
  const next=await review(async p=>p.startsWith('Check HSK')?JSON.stringify({findings:[level]}):pass(p));
  assert.ok(ready(next.checks));
  await versionAction(pool,id,'revoke',{...next,key});
  const revoked=await loadVersion(pool,id);
  assert.equal(revoked.exceptions.length,0);
  assert.equal(ready(revoked.checks),false);
  await assert.rejects(versionAction(pool,id,'ignore',{...revoked,key:'translations'}),/editorial/);
});

test('one chapter fix waits for both reviewers, resolves on recheck and supports undo',async()=>{
  const {pool,id}=await fixture();
  const job=await enqueueAction(pool,id,'fix',undefined,{chapter:0});
  const calls:string[]=[];
  await runReview(pool,id,job.id,async p=>{
    calls.push(p.split(' ')[0]);
    if(p.startsWith('Reconstruct'))return pass(p);
    if(p.startsWith('Correct the chapter')){
      const data=JSON.parse(p.split('\n').at(-1)!);
      assert.equal(data.feedback.issues.length,2);
      return JSON.stringify({paragraphs:[{paragraph:0,english:'A cup of tea.'}]});
    }
    if(p.startsWith('Check HSK')&&!p.includes('A cup of tea.'))return JSON.stringify({findings:[{problem:'A'},{problem:'B'}]});
    return pass(p);
  },undefined,0,undefined,{action:'fix',chapter:0});
  assert.deepEqual(calls,['Reconstruct','Check','Verify','Correct','Check']);
  const fixed=await loadVersion(pool,id);
  assert.equal(fixed.checks.find(c=>c.key==='language-0')!.resolved?.length,2);
  assert.equal(fixed.checks.find(c=>c.key==='coherence')!.status,'Waiting');
  assert.equal(fixed.canUndo,true);
  await versionAction(pool,id,'undo',fixed);
  const restored=await loadVersion(pool,id);
  assert.equal(restored.story.chapters[0].translations![0],'Tea');
  assert.equal(restored.canUndo,false);
  assert.equal(restored.checks.find(c=>c.key==='language-0')!.status,'Outdated');
});

test('regression and failed recheck both keep the last verified text and open findings',async()=>{
  const {pool,id,review}=await fixture();
  await review(async p=>p.startsWith('Check HSK')?JSON.stringify({findings:[{problem:'Original',paragraph:0}]}):pass(p));
  const fix=async(reply:string)=>{
    const job=await enqueueAction(pool,id,'fix');
    await runReview(pool,id,job.id,async p=>p.startsWith('Correct the chapter')?
      JSON.stringify({paragraphs:[{paragraph:0,english:'Worse'}]}):reply,undefined,0,undefined,{action:'fix',chapter:0,paragraph:0});
  };
  await fix(JSON.stringify({findings:[{problem:'New issue'},{problem:'Another'}]}));
  await assert.rejects(fix('bad response'),/unavailable/);
  const draft=await loadVersion(pool,id);
  assert.equal(draft.story.chapters[0].translations![0],'Tea');
  assert.equal(draft.checks.flatMap(c=>c.findings)[0].problem,'Original');
  assert.equal(draft.canUndo,false);
});

test('practice replacement respects the boundary, current focus and other cards',()=>{
  const chapters:Story['chapters']=['茶水','你好','我'].map(text=>({title:text,paragraphs:[[...[...text].map(text=>{
    const sense=catalog.get('word',text)!.senses[0];
    return {text,entry:text,meaning:sense.meaning,sense:sense.id};
  })]]}));
  const story:Story={id:'round',title:'Tea',storyLevel:1,reviewTeachingCharacters:['你'],chapters};
  const cards=chapters[1].questions=wordReviewCards(chapters,1,['茶','水'],1);
  const kept=structuredClone(cards[1]);
  assert.equal(eligible(story,1)[0],'你');
  assert.throws(()=>replacePractice(story,1,0,'我'),/eligible/);
  replacePractice(story,1,0);
  assert.equal(cards[0].word,'你');
  assert.equal(cards[0].sourceChapter,1);
  assert.deepEqual(cards[1],kept);
  replacePractice(story,1,0,'好');
  assert.equal(cards[0].word,'好');
});

test('a passage fix includes coherence findings there and never rewrites another paragraph',async()=>{
  const {pool,id,review}=await fixture();
  await review(async p=>p.startsWith('Check subject')?JSON.stringify({findings:[{chapter:0,paragraph:0,problem:'Wrong day'}]}):pass(p));
  const fix=async(paragraph:number)=>{
    const job=await enqueueAction(pool,id,'fix');
    await runReview(pool,id,job.id,async p=>{
      if(!p.startsWith('Correct the chapter'))return pass(p);
      const data=JSON.parse(p.split('\n').at(-1)!);
      assert.equal(data.feedback.issues[0].problem,'Wrong day');
      return JSON.stringify({paragraphs:[{paragraph,text:'茶！',english:'Tea!'}]});
    },undefined,0,undefined,{action:'fix',chapter:0,paragraph:0});
  };
  await assert.rejects(fix(1),/outside selected passage/);
  await fix(0);
  const draft=await loadVersion(pool,id);
  assert.equal(draft.story.chapters[0].translations![0],'Tea!');
  assert.ok(ready(draft.checks));
  assert.equal(draft.checks.find(c=>c.key==='coherence')!.resolved?.[0].history?.length,1);
});
