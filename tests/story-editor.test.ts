import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {testStore} from './postgres-fixture.ts';
import {edition,editorStory,queueEditorJob,runEditorJob,commitEditor} from '../src/admin/story-editor.ts';
import {catalog} from '../src/catalog.ts';
import type {Story,Token} from '../src/store.ts';
import {wordReviewCards} from '../src/word-review.ts';

function word(text:string):Token{
  const {id:sense,meaning,pinyin}=catalog.get('word',text)!.senses[0];
  return {text,entry:text,sense,meaning,pinyin,sentence:0};
}
async function fixture(){
  const store=await testStore(),pool=store.db.pool;
  const story:Story={id:'editor',title:'Tea',storyLevel:6,chapters:[{title:'At home',focus:['茶'],paragraphs:[[word('茶'),{text:'。'}]],translations:['Tea.']}],preview:{characters:[{text:'茶'}],review:[]}};
  await store.saveStory(story);
  const original=await editorStory(pool,story.id);
  const draft={title:story.title,edition:edition(original),teaser:'',focus:['茶'],chapters:[{title:'At home',paragraphs:[{text:'茶。',english:'Tea.',translate:false}]}],
    resolutions:{} as Record<string,boolean>,anchors:{} as Record<string,unknown>};
  const report=randomUUID();
  await pool.query("INSERT INTO reader_feedback(id,kind,story_id,message,context) VALUES($1,'story','editor','Fix this',$2)",[report,JSON.stringify({quote:'茶'})]);
  return {pool,original,draft,report};
}
const noModel=async()=>{throw Error('Unexpected model request.');};
test('focus and feedback save together without generation, and a stale editor cannot overwrite them',async()=>{
  const {pool,draft,report}=await fixture();
  draft.focus=[];draft.resolutions[report]=true;
  assert.deepEqual(await queueEditorJob(pool,'editor','check-edits',draft),{saved:true});
  const saved=await editorStory(pool,'editor');
  assert.deepEqual(saved.chapters[0].focus,[]);assert.deepEqual(saved.preview?.characters,[]);
  assert.equal((await pool.query('SELECT resolved FROM reader_feedback WHERE id=$1',[report])).rows[0].resolved,true);
  assert.equal((await pool.query("SELECT FROM catalog_jobs WHERE story_id='editor'")).rowCount,0);
  await assert.rejects(queueEditorJob(pool,'editor','check-edits',draft),/another session/);
});
test('a passage proposal stays unpublished, and Save refreshes just stale English before committing',async()=>{
  const {pool,original,draft,report}=await fixture();
  const request={...draft,selection:{chapter:0,first:0,last:0,start:0,end:1},instructions:'Repeat the word'};
  const proposal=await queueEditorJob(pool,'editor','revise-passage',request);
  assert.ok('id' in proposal);
  await runEditorJob(pool,proposal.id,'editor','revise-passage',async prompt=>{
    assert.match(prompt,/Repeat the word/);return JSON.stringify({replacements:['茶茶'],translations:['Tea, tea.']});
  });
  const result=(await pool.query('SELECT checkpoint FROM catalog_jobs WHERE id=$1',[proposal.id])).rows[0].checkpoint.result;
  assert.deepEqual(result.replacements,['茶茶']);
  assert.deepEqual(await editorStory(pool,'editor'),original);
  Object.assign(draft.chapters[0].paragraphs[0],{text:'茶！',translate:true});
  draft.resolutions[report]=true;draft.anchors[report]=null;
  const save=await queueEditorJob(pool,'editor','check-edits',draft);
  assert.ok('id' in save);
  await runEditorJob(pool,save.id,'editor','check-edits',async prompt=>{
    if(prompt.startsWith('Translate'))return JSON.stringify('Tea!');
    const sense=catalog.get('word','茶')!.senses[0].id;
    return JSON.stringify({selections:[{id:'c1-p1-s1-t1',sense}]});
  });
  assert.deepEqual(await editorStory(pool,'editor'),original);
  await commitEditor(pool,'editor',save.id);
  const after=await editorStory(pool,'editor');
  assert.equal(after.chapters[0].paragraphs[0].map(t=>t.text).join(''),'茶！');
  assert.equal(after.chapters[0].translations![0],'Tea!');
  assert.deepEqual((await pool.query('SELECT resolved,context FROM reader_feedback WHERE id=$1',[report])).rows[0],{resolved:true,context:{quote:'茶',editorAnchor:null}});
});
test('verification failure leaves published content and pending resolutions untouched',async()=>{
  const {pool,draft,original,report}=await fixture();
  Object.assign(draft.chapters[0].paragraphs[0],{text:'!',english:'Tea!'});
  draft.resolutions[report]=true;
  const job=await queueEditorJob(pool,'editor','check-edits',draft);assert.ok('id' in job);
  await assert.rejects(runEditorJob(pool,job.id,'editor','check-edits',noModel),/Chapter 1, paragraph 1/);
  assert.deepEqual(await editorStory(pool,'editor'),original);
  assert.equal((await pool.query('SELECT resolved FROM reader_feedback WHERE id=$1',[report])).rows[0].resolved,false);
});

test('reviewing changed evidence preserves manual English and relocates retained answer and practice cards',async()=>{
  const {pool,draft,original}=await fixture();
  const card=wordReviewCards(original.chapters,0,['茶'],1)[0];
  const question={...card,reviewRound:undefined};
  original.chapters[0].questions=[question,card];
  await pool.query("UPDATE stories SET content=$1 WHERE id='editor'",[JSON.stringify(original)]);
  draft.edition=edition(await editorStory(pool,'editor'));
  Object.assign(draft.chapters[0].paragraphs[0],{text:'“茶！”',english:'“Tea!”'});
  const edits={...draft,review:{'chapter-0':'keep','card-0-1':'keep'}};
  const save=await queueEditorJob(pool,'editor','check-edits',edits);assert.ok('id' in save);
  await runEditorJob(pool,save.id,'editor','check-edits',async prompt=>{
    assert.match(prompt,/Select the dictionary sense/);
    return JSON.stringify({selections:[{id:'c1-p1-s1-t2',sense:card.sense}]});
  });
  await commitEditor(pool,'editor',save.id);
  const chapter=(await editorStory(pool,'editor')).chapters[0];
  assert.equal(chapter.translations![0],'“Tea!”');
  for(const item of chapter.questions!){assert.equal(item.token,1);assert.equal(chapter.paragraphs[0][item.token].sense,item.sense);}
});
