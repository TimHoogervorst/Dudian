import test from 'node:test';
import assert from 'node:assert/strict';
import {badges,localReadingTime,readingCounts} from '../src/achievements.ts';
import {finishChapter} from '../src/completion.ts';
import {startPractice,submitPractice} from '../src/library-practice.ts';
import {storySummary} from '../src/story-summary.ts';
import {testStore} from './postgres-fixture.ts';

test('morning uses local completion time, including both ends of the window and date rollover',()=>{
  const tokyo=(time:string)=>localReadingTime(Date.parse('2026-11-29T'+time+'Z'),'Asia/Tokyo');
  assert.deepEqual(tokyo('19:59'),{day:'2026-11-30',morning:false});
  assert.deepEqual(tokyo('20:00'),{day:'2026-11-30',morning:true});
  assert.deepEqual(tokyo('01:00'),{day:'2026-11-29',morning:false});
  assert.deepEqual(localReadingTime(0),{day:null,morning:null});
  assert.deepEqual(badges({book:9})[0],{id:'book',count:9,tier:0,next:10});
  assert.deepEqual(badges({book:9},{book:8}),[]);
  assert.equal(badges({book:104})[0].count,104);
  assert.equal(badges({book:50},{book:49})[0].upgraded,true);
  assert.deepEqual(badges({book:101},{book:100}),[]);
});

test('historical Books count toward bronze while calendar awards use captured local dates only',async()=>{
  const store=await testStore(),{db}=store;
  await db.prepare(`INSERT INTO stories(id,title,content,created_at)
    SELECT 'old-'||n,title,content,0 FROM stories CROSS JOIN generate_series(1,9) n WHERE id='tea-shop'`).run();
  await db.prepare("INSERT INTO story_completions(story_id,at) SELECT id,0 FROM stories WHERE id LIKE 'old-%'").run();
  const time=Date.parse('2026-11-29T20:00Z');
  await finishChapter(store,'tea-shop',0,time,'Asia/Tokyo');
  await Promise.all([finishChapter(store,'tea-shop',1,time,'Asia/Tokyo'),finishChapter(store,'tea-shop',1,time,'Asia/Tokyo')]);
  const [award]=(await storySummary(store,'tea-shop')).badges;
  assert.deepEqual(award,{id:'book',count:10,tier:1,next:50,gain:1,upgraded:true});
  assert.deepEqual(await readingCounts(db),{book:10,dialogue:0,scenario:0,morning:1,weekday:1,weekdays:[1]});
});

test('Library bronze counts finished sets once, including wrong answers',async()=>{
  const {db}=await testStore();
  await startPractice(db,{kind:'character',words:['水']});
  for(let count=1;count<=10;count++){
    const set=await startPractice(db,{kind:'character',words:['水']});
    const choice=set.exercise!.options.findIndex(option=>option!=='water');
    const {next}=await submitPractice(db,set.id,0,[choice]);
    if(count<10)assert.deepEqual(next.badges,[]);
    else{
      assert.deepEqual(next.badges,[{id:'practice',count:10,tier:1,next:50,gain:1,upgraded:true}]);
      assert.deepEqual((await submitPractice(db,set.id,0,[choice])).next.badges,next.badges);
    }
  }
});
