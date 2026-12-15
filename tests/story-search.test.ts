import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchesStory,storiesUrl,storyFilters,storyPage,storyPageSizes} from '../public/story-search.js';
import {storyFocusEntries} from '../src/story-focus.ts';

test('Library links combine multiple choices, reading type and the recommendation badge',()=>{
  const filters={q:'tea / 茶',type:'dialogue',level:['2','3'],difficulty:['easy','medium'],
    status:['new','reading'],recommended:true};
  const url=storiesUrl(filters,2,10);
  const params=new URLSearchParams(decodeURIComponent(url.split('/')[2]));
  const restored=storyFilters(params,true);
  assert.deepEqual(restored,filters);
  const story={title:'Tea / 茶',readingType:'dialogue',hskLevel:3,difficulty:'medium',started:true,fit:'Recommended'};
  assert.ok(matchesStory(story,restored));
  assert.ok(matchesStory({...story,started:false,hskLevel:2,difficulty:'easy'},restored));
  for(const change of [{fit:'Locked'},{fit:'Unrecommended'},{finished:true},{readingType:'book'},{hskLevel:4},{difficulty:'hard'}])
    assert.ok(!matchesStory({...story,...change},restored));
  assert.ok(matchesStory({...story,finished:true,fit:undefined},storyFilters(params,false)));
  assert.deepEqual(storyFilters(new URLSearchParams('level=2&level=2&level=9&status=finished'),true).level,['2']);
});

test('story pages preserve ranking, filter across the catalog, and clamp a stale page',()=>{
  const stories=Array.from({length:53},(_,i)=>({title:'Story '+i,finished:i>=30}));
  const filters={q:'',level:'',status:'',difficulty:''};
  for(const size of storyPageSizes){
    const result=storyPage(stories,filters,2,size);
    assert.deepEqual(result.items,stories.slice(size,size*2));
    assert.equal(result.total,53);
  }
  const finished={...filters,status:'finished'};
  const last=storyPage(stories,finished,99,10);
  assert.equal(last.page,3);
  assert.equal(last.total,23);
  assert.deepEqual(last.items,stories.slice(50));
  const saved=new URLSearchParams(decodeURIComponent(storiesUrl({...finished,q:'茶 / tea'},2,20).split('/')[2]));
  assert.deepEqual(Object.fromEntries(saved),{q:'茶 / tea',status:'finished',page:'2',size:'20'});
});

test('Library searches the full focus list while only strong characters qualify for the preview',()=>{
  const focus=storyFocusEntries({
    characters:[{text:'茶',pinyin:'chá',meaning:'tea'}],review:[],reviewCharacters:['茶','水'],
    wordReview:[{text:'茶',pinyin:'chá'},{text:'馆',pinyin:'guǎn',meaning:'hall'}]
  });
  assert.deepEqual(focus.filter(item=>item.strong).map(item=>item.text),['茶','水']);
  const story={title:'Rainy afternoon',focus,hskLevel:2,difficulty:'easy',started:true,finished:false};
  const filters={q:'',status:'reading',level:'2',difficulty:'easy'};
  for(const q of ['RAINY','茶','cha','chá','cha2','tea','馆','hall'])
    assert.ok(matchesStory(story,{...filters,q}),q);
  for(const change of [{q:'茶馆'},{level:'1'},{level:'3'},{difficulty:'hard'},{status:'finished'}])
    assert.ok(!matchesStory(story,{...filters,...change}));
  assert.deepEqual(storyFocusEntries(undefined),[]);
});
