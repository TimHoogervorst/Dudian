import {createAdmin} from '../src/admin/server.ts';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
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
  const review=async(write:(prompt:string)=>Promise<string>,only?:string)=>{
    const job=await enqueueAction(pool,id,'review');
    await runReview(pool,id,job.id,write,only);
    return loadVersion(pool,id);
  };
  return {store,pool,id,review};
}
const payload=(prompt:string)=>JSON.parse(prompt.split('\n').at(-1)!);
const resolvedIds=(prompt:string)=>payload(prompt).previous?.map((f:any)=>f.id)??[];
const pass=async(prompt:string)=>{
  if(prompt.startsWith('Reconstruct'))return JSON.stringify({plan:'Tea in one chapter.'});
  if(prompt.startsWith('Adjudicate'))return JSON.stringify({decisions:payload(prompt).reports.map((r:any)=>({
    ids:[r.id],severity:r.severity,impact:'Misleads the reader',fix:'Correct the passage'
  }))});
  return JSON.stringify({findings:[],resolvedIds:resolvedIds(prompt)});
};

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
  const failed=await review(async prompt=>prompt.startsWith('Check subject')?JSON.stringify({findings:[{problem:'Wrong day'},{problem:'Wrong name'}]}):pass(prompt));
  assert.equal(failed.checks.find(c=>c.key==='coherence')?.findings.length,2);
  await assert.rejects(versionAction(pool,id,'publish',failed),/Review/);
  await assert.rejects(review(async()=>'{bad json','coherence'),/unavailable/);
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
    if(prompt.startsWith('Check subject')){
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
    return JSON.stringify({findings:[level],resolvedIds:resolvedIds(p)});
  },'language-0');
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
  assert.deepEqual(calls,['Reconstruct','Check','Verify','Adjudicate','Correct','Check']);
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
      JSON.stringify({paragraphs:[{paragraph:0,english:'Worse'}]}):p.startsWith('Adjudicate')?pass(p):reply,undefined,0,undefined,{action:'fix',chapter:0,paragraph:0});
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

test('editorial decisions consolidate evidence and allow publication with warnings only',async()=>{
  const {pool,id,review}=await fixture();
  let calls=0;
  const draft=await review(async p=>{
    if(p.startsWith('Check HSK'))return JSON.stringify({findings:[
      {paragraph:0,problem:'Difficult word'},{paragraph:0,problem:'Above target level'},{paragraph:0,problem:'Prefer a synonym'}
    ]});
    if(!p.startsWith('Adjudicate'))return pass(p);
    calls++;
    assert.equal(payload(p).reports.length,3);
    return JSON.stringify({decisions:[{ids:[0,1],severity:'warning'},{ids:[2],severity:'dismiss'}]});
  });
  assert.equal(calls,1);
  const items=draft.checks.flatMap(c=>c.findings);
  assert.equal(items.length,1);
  assert.equal(items[0].reports?.length,2);
  assert.equal(items[0].severity,'warning');
  assert.ok(ready(draft.checks));
  const job=await enqueueAction(pool,id,'fix');
  await runReview(pool,id,job.id,async()=>{throw Error('Warnings must not trigger repairs.');},undefined,0,undefined,{action:'fix'});
  await versionAction(pool,id,'publish',draft);
  assert.equal((await loadVersion(pool,id)).live,2);
});

test('missing editorial decisions fail closed and structural checks stay critical',async()=>{
  const {pool,id,review}=await fixture();
  await assert.rejects(review(async p=>p.startsWith('Check HSK')?JSON.stringify({findings:[{problem:'Wrong translation'}]}):
    p.startsWith('Adjudicate')?'{"decisions":[]}':pass(p)),/unavailable/);
  const draft=await loadVersion(pool,id);
  assert.equal(draft.checks.find(c=>c.key==='language-0')?.status,'Unavailable');
  await assert.rejects(versionAction(pool,id,'publish',draft),/Review/);
  await pool.query("UPDATE story_drafts SET content=jsonb_set(content,'{chapters,0,translations,0}','null') WHERE id=$1",[id]);
  const checked=await review(pass);
  const translation=checked.checks.find(c=>c.key==='translations')!.findings[0];
  assert.equal(translation.severity,'critical');
  assert.equal(translation.rule,undefined);
  assert.ok(!ready(checked.checks));
});

test('fix targets critical issues and accepts a verified correction with more warnings',async()=>{
  const {pool,id,review}=await fixture();
  const warnings=[{problem:'Long sentence',severity:'warning'},{problem:'Advanced word',severity:'warning'}];
  await review(async p=>p.startsWith('Check HSK')?JSON.stringify({findings:[{problem:'Wrong meaning'},warnings[0]]}):pass(p));
  const job=await enqueueAction(pool,id,'fix');
  let fixes=0;
  await runReview(pool,id,job.id,async p=>{
    if(p.startsWith('Correct the chapter')){
      fixes++;
      const {issues}=payload(p).feedback;
      assert.deepEqual(issues.map((f:any)=>f.problem),['Wrong meaning']);
      return JSON.stringify({changes:[{id:issues[0].id,summary:'Updated the English meaning.'}],paragraphs:[{paragraph:0,english:'Tea!'}]});
    }
    if(p.startsWith('Check HSK'))return JSON.stringify({resolvedIds:resolvedIds(p),findings:[...warnings,{problem:'Awkward wording',severity:'warning'}]});
    return pass(p);
  },undefined,0,undefined,{action:'fix',chapter:0});
  const result=await loadVersion(pool,id);
  assert.equal(fixes,1);
  assert.ok(ready(result.checks));
  const language=result.checks.find(c=>c.key==='language-0')!;
  assert.equal(language.findings.length,3);
  assert.equal(language.resolved?.[0].history?.[0],'Updated the English meaning.');
  assert.equal(result.story.chapters[0].translations![0],'Tea!');
});

test('manual fixes stop after three improving passes and retain the remaining blocker',async()=>{
  const {pool,id,review}=await fixture();
  await review(async p=>p.startsWith('Check HSK')?JSON.stringify({findings:['A','B','C','D'].map(problem=>({problem}))}):pass(p));
  const job=await enqueueAction(pool,id,'fix');
  let count=0;
  await runReview(pool,id,job.id,async p=>{
    if(p.startsWith('Correct the chapter'))return JSON.stringify({paragraphs:[{paragraph:0,english:'Tea version '+(++count)}]});
    if(p.startsWith('Check HSK'))return JSON.stringify({resolvedIds:resolvedIds(p).slice(0,1),findings:[]});
    return pass(p);
  },undefined,0,undefined,{action:'fix',chapter:0});
  const draft=await loadVersion(pool,id);
  assert.equal(count,3);
  assert.match((await pool.query('SELECT detail FROM catalog_jobs WHERE id=$1',[job.id])).rows[0].detail,/3 of 4 critical issues cleared/);
  assert.deepEqual(draft.checks.flatMap(c=>c.findings.map(f=>f.problem)),['D']);
  assert.ok(!ready(draft.checks));
});

test('Improve writing runs separately on clean text, rechecks and supports undo',async()=>{
  const {pool,id,review}=await fixture();
  await review(pass);
  const job=await enqueueAction(pool,id,'improve',undefined,{chapter:0});
  const calls:string[]=[];
  await runReview(pool,id,job.id,async p=>{
    calls.push(p.split(' ')[0]);
    if(p.startsWith('Improve the writing'))return JSON.stringify({paragraphs:[{paragraph:0,english:'A cup of tea.'}]});
    return pass(p);
  },undefined,0,undefined,{action:'improve',chapter:0});
  const draft=await loadVersion(pool,id);
  assert.deepEqual(calls,['Improve','Check']);
  assert.equal(draft.story.chapters[0].translations![0],'A cup of tea.');
  await versionAction(pool,id,'undo',draft);
  assert.equal((await loadVersion(pool,id)).story.chapters[0].translations![0],'Tea');
});

test('full and chapter reviews reuse unchanged blockers, warnings and passes across chapters',async()=>{
  const {pool,id,review}=await fixture();
  await versionAction(pool,id,'draft',{version:1});
  await pool.query(`UPDATE story_drafts SET content=jsonb_set(content,'{chapters}',
    (content->'chapters') || (content->'chapters')) WHERE id=$1`,[id]);
  const draft=await review(async p=>{
    if(p.startsWith('Check HSK'))return JSON.stringify({findings:payload(p).chapter===0?
      [{problem:'Incorrect translation',paragraph:0}]:[{problem:'Awkward wording',severity:'warning',paragraph:0}]});
    return pass(p);
  });
  const calls:string[]=[];
  const track=async(p:string)=>{calls.push(p);return pass(p);};
  const unchanged=await review(track);
  assert.equal(ready(unchanged.checks),false);
  assert.deepEqual(unchanged.checks,draft.checks);
  const chapter=await enqueueAction(pool,id,'review',undefined,{chapter:0});
  await runReview(pool,id,chapter.id,track,undefined,0,undefined,{chapter:0});
  assert.equal(calls.length,0);
  assert.match((await pool.query('SELECT detail FROM catalog_jobs WHERE id=$1',[chapter.id])).rows[0].detail,/No AI calls/);
  await queueEditorJob(pool,id,'check-edits',{version:2,edition:edition(draft.story),revision:draft.revision,
    title:'Tea',teaser:'',focus:[],plan:draft.plan,chapters:['A cup of tea.','Tea'].map(english=>({
      title:'Tea',paragraphs:[{text:'茶',english,translate:false}]
    }))});
  const fixed=await review(track);
  assert.equal(calls.length,1);
  assert.match(calls[0],/^Check HSK/);
  assert.equal(payload(calls[0]).chapter,0);
  assert.ok(ready(fixed.checks));
  for(const c of draft.checks.filter(c=>c.hash&&c.key!=='language-0'))
    assert.deepEqual(fixed.checks.find(item=>item.key===c.key),c);
  await review(track);
  assert.equal(calls.length,1);
  await review(track,'answers-1');
  assert.equal(calls.length,2);
  assert.match(calls[1],/^Verify every/);
});

test('a shared critical finding is shown once and both affected reviewers confirm its resolution',async()=>{
  const {pool,id,review}=await fixture();
  const draft=await review(async p=>p.startsWith('Check HSK')||p.startsWith('Verify every')?
    JSON.stringify({findings:[{paragraph:0,problem:'Ambiguous wording'}]}):pass(p));
  assert.equal(draft.checks.flatMap(c=>c.findings).length,1);
  assert.deepEqual(draft.checks.find(c=>c.key==='answers-0')?.shared,['Language · Chapter 1']);
  await pool.query(`UPDATE story_drafts SET content=jsonb_set(content,'{chapters,0,translations,0}',to_jsonb('Some tea.'::text)) WHERE id=$1`,[id]);
  const calls:string[]=[];
  const checked=await review(async p=>{calls.push(p.split(' ')[0]);return pass(p);});
  assert.deepEqual(calls,['Check','Verify']);
  assert.ok(ready(checked.checks));
  assert.equal(checked.checks.flatMap(c=>c.resolved??[]).length,1);
});

test('accepted sense corrections stay resolved across Save, require review and reopen on recurrence',async()=>{
  const {pool,id,review}=await fixture();
  const issue={category:'sense',subject:'叫',problem:'Wrong gloss for a bell ringing',chapter:0,paragraph:0};
  const senses=catalog.get('word','叫')!.senses;
  const token={text:'叫',entry:'叫',sense:senses[0].id,meaning:senses[0].meaning};
  await versionAction(pool,id,'draft',{version:1});
  await pool.query(`UPDATE story_drafts SET content=jsonb_set(jsonb_set(content,'{chapters,0,paragraphs,0,0}',$2),
    '{chapters,0,questions,0,word}',to_jsonb('叫'::text)) WHERE id=$1`,[id,JSON.stringify(token)]);
  const report=async(p:string)=>p.startsWith('Check HSK')?
    JSON.stringify({findings:[issue,{...issue,evidence:'Same problem'}]}):pass(p);
  const draft=await review(report);
  const finding=draft.checks.flatMap(c=>c.findings)[0];
  assert.ok(finding.findingId);
  assert.equal(finding.reports?.length,2);
  const save=async(current:typeof draft,sense:string)=>queueEditorJob(pool,id,'check-edits',{
    version:2,edition:edition(current.story),revision:current.revision,title:'Tea',teaser:'',focus:[],plan:current.plan,
    acceptedFindings:[finding.findingId],chapters:[{title:'Tea',paragraphs:[{text:'叫',english:'Tea',translate:false,senses:{0:sense}}]}]
  });
  await save(draft,senses[1].id);
  const saved=await loadVersion(pool,id);
  const language=saved.checks.find(c=>c.key==='language-0')!;
  assert.equal(language.status,'Outdated');
  assert.equal(language.findings.length,0);
  assert.equal(language.resolved?.length,1);
  assert.equal(language.resolved?.[0].pending,true);
  await assert.rejects(versionAction(pool,id,'publish',saved),/Review/);
  await assert.rejects(review(async()=>'{bad'),/unavailable/);
  assert.equal((await loadVersion(pool,id)).checks.find(c=>c.key==='language-0')!.resolved?.[0].pending,true);
  const reopened=await review(report);
  const open=reopened.checks.flatMap(c=>c.findings);
  assert.equal(open.length,1);
  assert.deepEqual(open[0].history,['Accepted passage revision.','Reopened after verification.']);
  await save(reopened,senses[0].id);
  const verified=await review(pass);
  assert.ok(ready(verified.checks));
  const history=verified.checks.flatMap(c=>c.resolved??[]);
  assert.equal(history.length,1);
  assert.equal(history[0].pending,undefined);
});

test('Retry saves each chapter before the slowest finishes and leaves existing exercises for a decision',async t=>{
  const {pool,id,review}=await fixture();
  await versionAction(pool,id,'draft',{version:1});
  await pool.query(`UPDATE story_drafts SET content=jsonb_set(content,'{chapters}',
    (content->'chapters') || (content->'chapters')) WHERE id=$1`,[id]);
  await pool.query('UPDATE catalog_generation_settings SET concurrency=2');
  await review(async p=>p.startsWith('Check subject')?pass(p):
    p.startsWith('Check HSK')||p.startsWith('Verify every')?JSON.stringify({findings:[{problem:p.split(' ')[0]}]}):pass(p));
  const calls:string[]=[];
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>release=resolve);
  const admin=await createAdmin(pool,'operator','test-password',async prompt=>{
    calls.push(prompt.split(' ')[0]);
    if(prompt.startsWith('Check HSK')&&payload(prompt).chapter===0)await gate;
    return pass(prompt);
  });
  admin.listen(0,'127.0.0.1');await once(admin,'listening');
  t.after(()=>{release();admin.close();});
  const base='http://127.0.0.1:'+(admin.address() as {port:number}).port+'/api/';
  const {token}=await (await fetch(base+'login',{method:'POST',body:JSON.stringify({username:'operator',password:'test-password'})})).json();
  const api=async(path:string,body?:object)=>{
    const response=await fetch(base+path,{headers:{Authorization:'Bearer '+token},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    assert.ok(response.ok,path+' '+response.status);
    return response.json();
  };
  const path='stories/'+id;
  const parent=await api(path+'/review',{retry:true,version:2});
  const wait=async(done:(state:any)=>boolean)=>{
    for(let i=0;i<100;i++){
      const state=await api(path+'/editor/jobs/'+parent.id);
      assert.notEqual(state.stage,'failed',state.error);
      if(done(state))return state;
      await delay(100);
    }
    assert.fail('Timed out waiting for review children');
  };
  const progress=await wait(state=>state.children?.some((c:any)=>c.stage==='completed'));
  assert.equal(progress.children.length,2);
  assert.equal(progress.children.find((c:any)=>c.key==='language-0').stage,'checking');
  const editing=await api(path+'/editor');
  assert.equal(editing.activeJob,parent.id);
  assert.equal(editing.checks.find((c:any)=>c.key==='language-1').status,'Passed');
  assert.equal(editing.checks.find((c:any)=>c.key==='answers-0').status,'Failed');
  assert.equal(editing.checks.find((c:any)=>c.key==='language-0').status,'Failed');
  release();
  const done=await wait(state=>state.stage==='completed');
  assert.ok(done.children.every((c:any)=>c.detail==='Passed'));
  assert.deepEqual(calls,['Check','Check']);
  const history=await api('jobs?group='+parent.id);
  assert.equal(history.filter((r:any)=>r.batch_id===parent.id).length,2);
  const approved=await api(path+'/editor');
  assert.equal(approved.textApproved,true);
  assert.equal(ready(approved.checks),false);
  const keep=await api(path+'/review',{exercises:'keep',revision:approved.revision,retry:true});
  parent.id=keep.id;
  await wait(state=>state.stage==='completed');
  assert.deepEqual(calls,['Check','Check','Verify','Verify']);
  assert.ok(ready((await loadVersion(pool,id)).checks));
});

test('staged review blocks exercises until approved and replaces existing work only on explicit success',async()=>{
  const {pool,id}=await fixture();
  const prompts:string[]=[];
  let blocked=true,fail=true,offline=false;
  const write=async(p:string)=>{
    prompts.push(p.split(' ')[0]);
    if(offline&&p.startsWith('Verify every'))throw Error('Verifier offline');
    if(p.startsWith('Check HSK')&&blocked)return JSON.stringify({findings:[{problem:'Check the meaning',severity:'critical'}]});
    if(p.startsWith('Write a chapter')){
      if(fail)throw Error('Generation interrupted');
      return JSON.stringify({questions:[{word:'茶',characters:[],paragraph:0,token:0,correct:0,
        prompt:{en:'Which drink is mentioned?'},choices:[{en:'Tea'},{en:'Milk'},{en:'Water'}]}]});
    }
    return pass(p);
  };
  async function run(exercises?:'keep'|'fresh',revision?:string){
    const job=await enqueueAction(pool,id,'review');
    await runReview(pool,id,job.id,write,undefined,0,undefined,{staged:true,retry:true,exercises,revision});
    return loadVersion(pool,id);
  }
  const first=await run();
  assert.deepEqual(prompts,['Reconstruct','Check']);
  await assert.rejects(run('fresh',first.revision),/Approve the text/);
  blocked=false;
  const approved=await run();
  assert.deepEqual(prompts.splice(0),['Reconstruct','Check','Check','Check']);
  assert.deepEqual(approved.story,first.story);
  await assert.rejects(run('fresh',approved.revision),/Generation interrupted/);
  assert.deepEqual((await loadVersion(pool,id)).story,first.story);
  fail=false;
  offline=true;
  await assert.rejects(run('fresh',approved.revision),/unavailable/);
  assert.deepEqual((await loadVersion(pool,id)).story,first.story);
  offline=false;
  const fresh=await run('fresh',approved.revision);
  assert.deepEqual(prompts,['Write','Write','Verify','Write','Verify']);
  assert.ok(ready(fresh.checks));
  assert.deepEqual(fresh.story.chapters[0].paragraphs,first.story.chapters[0].paragraphs);
  assert.equal(fresh.story.chapters[0].questions![0].prompt.en,'Which drink is mentioned?');
  await assert.rejects(run('fresh',approved.revision),/Draft changed/);
});

test('one unavailable child leaves passing siblings reusable and the remaining critical issue visible',async()=>{
  const {pool,id}=await fixture();
  const parent=await enqueueAction(pool,id,'review');
  await assert.rejects(runReview(pool,id,parent.id,async prompt=>{
    if(prompt.startsWith('Verify every'))throw Error('Offline');
    if(prompt.startsWith('Check HSK'))return JSON.stringify({findings:[{problem:'Wrong word'}]});
    return pass(prompt);
  }),/unavailable/);
  const rows=(await pool.query('SELECT stage,detail,error FROM catalog_jobs WHERE batch_id=$1',[parent.id])).rows;
  assert.equal(rows.length,3);
  assert.ok(rows.some(r=>r.stage==='failed'&&r.error==='Offline'));
  assert.ok(rows.some(r=>r.stage==='completed'&&r.detail==='Passed'));
  assert.ok(rows.some(r=>r.stage==='completed'&&r.detail==='1 critical'));
  const draft=await loadVersion(pool,id);
  assert.ok(!ready(draft.checks));
  assert.equal(draft.checks.find(c=>c.key==='language-0')?.status,'Failed');
});
