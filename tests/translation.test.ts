import {loadVersion} from '../src/admin/versions.ts';
import {fillTranslations} from '../src/admin/stories.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {testStore} from './postgres-fixture.ts';
import {LearnerDatabase} from '../src/postgres/learner-database.ts';
import {seedStory} from '../src/seed.ts';
import {isTranslation} from '../src/paragraph-translation.ts';

test('the starter story supplies an English translation for every paragraph',()=>{
  for(const chapter of seedStory.chapters){
    assert.equal(chapter.translations?.length,chapter.paragraphs.length);
    assert(chapter.translations?.every(isTranslation));
  }
});
test('learner role can read catalog content and cannot change it or read provider keys',async()=>{
  const store=await testStore();
  const db=new LearnerDatabase(store.db.pool,store.db.accountId);
  assert.equal((await db.prepare('SELECT id FROM stories').get())?.id,'tea-shop');
  for(const sql of ["SELECT content FROM story_drafts","UPDATE story_versions SET content=content","UPDATE stories SET title=title","DELETE FROM stories","SELECT key FROM artwork_credentials",
    "UPDATE story_levels SET level=1","INSERT INTO generation_job(stage) VALUES ('queued')"]){
    await assert.rejects(db.prepare(sql).run(),{code:'42501'});
  }
});

test('Admin fills legacy gaps, preserves saved English and skips complete chapters on retry',async()=>{
  const store=await testStore();
  const story=await store.story('tea-shop');
  story.id='partial';
  story.chapters[0].translations![1]=null;
  await store.saveStory(story);
  let requests=0;
  const translate=async(prompt:string)=>{
    assert.deepEqual(JSON.parse(prompt).missing,[1]);
    requests++;
    return JSON.stringify(['What would you like to drink?']);
  };
  assert.deepEqual(await fillTranslations(store.db.pool,story.id,translate),{filled:1});
  assert.deepEqual(await fillTranslations(store.db.pool,story.id,translate),{filled:0});
  assert.equal(requests,1);
  assert.equal((await store.story(story.id)).chapters[0].translations![1],null);
  const saved=(await loadVersion(store.db.pool,story.id)).story;
  assert.deepEqual(saved.chapters[0].translations,[story.chapters[0].translations![0],'What would you like to drink?',...story.chapters[0].translations!.slice(2)]);
});
