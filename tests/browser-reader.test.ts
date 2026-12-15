import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ui,pageNavigation} from '../public/ui.js';
import {activeSlice} from '../public/features/reading-week.js';
import {trackParagraph} from '../public/paragraph-scroll.js';
import {storyStops} from '../public/story-navigation.js';
import {storyFragment} from '../public/resume-route.js';
import {parseHTML} from 'linkedom';
import {readFileSync} from 'node:fs';
import {setupReleaseDialog} from '../public/release-dialog.js';
import {readerFrame,readingText} from '../public/reader-layout.js';
import {setup as wordActions} from '../public/features/word-actions.js';

test('release notes open once per dismissed version and the version button still opens history',async t=>{
  const page=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  t.after(()=>previous?Object.defineProperty(globalThis,'document',previous):delete globalThis.document);
  let version='0.4.0';
  const dismissed=new Set();
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    if(path==='/release-history.json')return Response.json([{version,notes:'New features'},{version:'0.3.0',notes:'Earlier notes'}]);
    assert.equal(path,'/api/release-dismissal');
    if(options.method==='POST')dismissed.add(JSON.parse(options.body).version);
    return Response.json({version,dismissed:dismissed.has(version)});
  });
  async function visit(){
    const {document}=parseHTML(page.replaceAll('{{releaseVersion}}',version));
    Object.defineProperty(globalThis,'document',{configurable:true,value:document});
    const dialog=document.querySelector('#beta-info');
    dialog.showModal=()=>dialog.setAttribute('open','');
    await setupReleaseDialog();
    return {dialog,button:document.querySelector('.beta-pill'),versions:document.querySelector('#release-version'),
      notes:document.querySelector('#release-notes')};
  }
  const first=await visit();
  assert.equal(first.dialog.hasAttribute('open'),true);
  assert.equal(first.notes.textContent,'New features');
  first.versions.selectedIndex=1;
  first.versions.onchange();
  assert.equal(first.notes.textContent,'Earlier notes');
  await first.dialog.onclose();
  assert.deepEqual([...dismissed],['0.4.0']);
  const returning=await visit();
  assert.equal(returning.dialog.hasAttribute('open'),false);
  await returning.button.onclick();
  assert.equal(returning.notes.textContent,'New features');
  version='0.4.1';
  assert.equal((await visit()).dialog.hasAttribute('open'),true);
});

test('pinyin settings remember the scope and the reader follows new word and character marks',async t=>{
  const {document,window}=parseHTML('<html><body></body></html>');
  const storage=new Map();
  let selected=['new'];
  t.mock.method(globalThis,'fetch',async()=>Response.json({pinyin:true,pinyinCategories:selected}));
  const hooks=new Map();
  const app={guest:true,on:(name,fn)=>hooks.set(name,fn)};
  const globals={document,window,localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)}};
  for(const [key,value] of Object.entries(globals)){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>previous?Object.defineProperty(globalThis,key,previous):delete globalThis[key]);
  }
  wordActions(app);
  const root=document.body;
  await hooks.get('settings-reading')({root});
  const toggle=root.querySelector('[role=switch]'),options=root.querySelector('fieldset');
  assert.equal(options.disabled,true);
  await toggle.onclick();
  assert.equal(options.disabled,false);
  const all=options.querySelector('[value=all]'),newWords=options.querySelector('[value=new]');
  assert.equal(all.checked,true);assert.equal(newWords.disabled,true);
  all.checked=false;await all.onchange();
  assert.equal(newWords.disabled,false);
  newWords.checked=false;await newWords.onchange();
  all.checked=true;await all.onchange();
  await toggle.onclick();await toggle.onclick();
  all.checked=false;await all.onchange();
  assert.equal(newWords.checked,false);
  assert.deepEqual(JSON.parse(storage.get('dudian.guest.pinyinCategories')),['struggling','learning']);

  app.guest=false;
  const chapter={paragraphs:[[
    {text:'我',pinyin:'wǒ'},{text:'看书',pinyin:'kàn shū'},{text:'今天',pinyin:'jīntiān'},
    {text:'书',pinyin:'shū',cast:'person'},{text:'明天',pinyin:'míngtiān'}
  ]],unseenItems:['书','今天'],strugglingCharacters:['看'],strugglingWords:['明天'],learningItems:['我']};
  const article=readingText(chapter.paragraphs);
  await hooks.get('reader')({story:{chapters:[chapter]},position:{chapter:0},article,
    signal:new AbortController().signal,onLeave(){}});
  assert.deepEqual(Array.from(article.querySelectorAll('rt'),rt=>rt.textContent),['shū','jīntiān']);
  assert.equal(article.querySelector('.unseen-character').textContent,'书');
  selected=['new','struggling'];
  const combined=readingText(chapter.paragraphs);
  await hooks.get('reader')({story:{chapters:[chapter]},position:{chapter:0},article:combined,
    signal:new AbortController().signal,onLeave(){}});
  assert.deepEqual(Array.from(combined.querySelectorAll('rt'),rt=>rt.textContent),['kàn','shū','jīntiān','míngtiān']);
  for(const [categories,expected] of [
    [['learning'],['wǒ']],
    [['learning','struggling'],['wǒ','kàn','míngtiān']],
    [['all'],['wǒ','kàn shū','jīntiān','shū','míngtiān']],
    [[],[]]
  ]){
    selected=categories;
    const article=readingText(chapter.paragraphs);
    await hooks.get('reader')({story:{chapters:[chapter]},position:{chapter:0},article,
      signal:new AbortController().signal,onLeave(){}});
    assert.deepEqual(Array.from(article.querySelectorAll('rt'),rt=>rt.textContent),expected);
    assert.equal(article.querySelector('[data-word="我"]').classList.contains('has-reading-status'),false);
  }
});

test('resume restores reader fragments including bookmarks saved by older clients',()=>{
  assert.equal(storyFragment('#/read/tea%20shop/2'),'#/read/tea%20shop');
  assert.equal(storyFragment('/introduction/tea%2Fshop'),'#/introduction/tea%2Fshop');
  for(const other of [null,'','https://example.org','/settings','#/read/%'])assert.equal(storyFragment(other),'');
});

test('story navigation follows the authored order, including optional introductions and reviews',()=>{
  const story={id:'a/b',format:{type:'dialogue'},chapters:[
    {title:'First conversation',reviews:[{round:1},{round:2}]},{title:'Second conversation'}
  ]};
  const stops=storyStops(story);
  assert.deepEqual(stops.map(stop=>stop.href),[
    '#/read/a%2Fb/0','#/read/a%2Fb/0/review/1','#/read/a%2Fb/0/review/2','#/read/a%2Fb/1','#/summary/a%2Fb'
  ]);
  assert.equal(stops[0].icon,'conversation');
  assert.equal(storyStops({...story,cover:{}})[0].href,'#/introduction/a%2Fb');
});

test('pending reader hooks stop on navigation and the new page waits for previous writes',async()=>{
  const navigation=pageNavigation();
  const first=navigation.next();
  let finishRead,finishWrite;
  const read=new Promise(done=>{finishRead=done;});
  const write=new Promise(done=>{finishWrite=done;});
  let staleHookRan=false;
  ui.on('slow-test',async()=>{await read;});
  ui.on('slow-test',()=>{staleHookRan=true;});
  first.onLeave(()=>write);
  const boot=ui.emit('slow-test',first);
  const middle=navigation.next();
  const last=navigation.next();
  let ready=false;
  last.ready.then(()=>{ready=true;});
  finishRead();await boot;
  assert(first.signal.aborted && middle.signal.aborted);
  assert.equal(staleHookRan,false);assert.equal(ready,false);
  finishWrite();await last.ready;
  assert.equal(ready,true);
});
test('a focused reader can qualify for a minute without input, then becomes idle',()=>{
  assert.equal(activeSlice(0,60000,0,true),60000);
  assert.equal(activeSlice(60000,100000,0,true),15000);
  assert.equal(activeSlice(100000,110000,0,true),0);
  assert.equal(activeSlice(0,60000,0,false),0);
});
test('paragraph tracking ignores restore and programmatic scroll, then flushes a pending user scroll on exit',()=>{
  let saved=-1;
  let rects=[{top:20,bottom:60},{top:80,bottom:240},{top:260,bottom:340}];
  const scan=trackParagraph(()=>rects,()=>300,p=>{saved=p;});
  scan.scrolled();scan.flush();assert.equal(saved,-1);
  scan.intent();scan.scrolled();scan.flush();assert.equal(saved,1);
  rects=[{top:-300,bottom:-240},{top:-230,bottom:-90},{top:0,bottom:250}];
  scan.programmatic();scan.scrolled();scan.flush();assert.equal(saved,1);
  scan.intent();scan.scrolled();scan.flush();assert.equal(saved,2);
});

test('a Scenario clean view preserves every live word and its paragraph and token addresses',t=>{
  const {document}=parseHTML('<html><body></body></html>');
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:document});
  t.after(()=>previous?Object.defineProperty(globalThis,'document',previous):delete globalThis.document);
  const frame=readerFrame(document.body,{title:'Market',dictionary:true});
  const chapter={title:'Gate notice',situation:'You are walking to the market.',sections:['heading','field'],
    paragraphs:[[{text:'时间'}],[{text:'六点',pinyin:'liù diǎn'}]],
    paper:{purpose:'Gate notice',font:'Long Cang',mark:'water',x:52,y:38,scale:35,rotation:4,intensity:18}};
  const {article}=frame.chapter(chapter,{label:'Chapter 1',audio:false,pinyin:true});
  assert.equal(frame.center.querySelector('.scenario-situation').textContent,chapter.situation);
  const time=article.querySelector('[data-word="六点"]');
  assert.equal(time.dataset.paragraph,'1');
  assert.equal(time.dataset.token,'0');
  time.classList.add('selected-word');
  const toggle=frame.center.querySelector('button');
  toggle.click();
  assert.equal(toggle.getAttribute('aria-pressed'),'true');
  assert.equal(toggle.textContent,'Original View');
  assert.equal(article.querySelectorAll('.paper-mark').length,1);
  assert.equal(article.querySelector('.paper-mark').dataset.mark,'water');
  assert.equal(article.querySelector('.selected-word'),time);
  assert.equal(time.querySelector('rt').textContent,'liù diǎn');
});

test('Scenario aids reveal one translation and play only the Chinese text across view changes',t=>{
  const {document}=parseHTML('<html><body></body></html>');
  const spoken:string[]=[];
  let stops=0;
  class Speech {
    text:string;
    constructor(text:string){this.text=text;}
  }
  const synth={speak:(s:Speech)=>spoken.push(s.text),cancel:()=>stops++};
  const window={speechSynthesis:synth,SpeechSynthesisUtterance:Speech};
  for(const [key,value] of Object.entries({document,window,SpeechSynthesisUtterance:Speech})){
    const previous=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>previous?Object.defineProperty(globalThis,key,previous):Reflect.deleteProperty(globalThis,key));
  }
  const mark={x:20,y:80,scale:25,rotation:0,intensity:15};
  const chapter={title:'Reminder',paragraphs:[[{text:'下'},{text:'星期',pinyin:'xīng qī'}],[{text:'还'}]],
    translations:['Next week','Return'],paper:{font:'Long Cang',marks:[{...mark,mark:'ink'},{...mark,mark:'fold'}]}};
  const frame=readerFrame(document.body,{title:'Market',dictionary:true});
  const signal=new AbortController().signal;
  const {article}=frame.chapter(chapter,{label:'Note',pinyin:true,translation:true,signal});
  assert.equal(article.querySelectorAll('.paper-mark').length,2);
  const [reveal,toggle]=frame.center.querySelectorAll('.scenario-toolbar button');
  const panel=frame.center.querySelector('.scenario-aids');
  assert.ok(panel.hidden);
  reveal.click();
  assert.equal(panel.hidden,false);
  assert.deepEqual(Array.from(panel.querySelectorAll('p'),(p:HTMLElement)=>p.textContent),chapter.translations);
  assert.deepEqual(spoken,[]);
  assert.equal(panel.querySelectorAll('button').length,1);
  panel.querySelector('button').click();
  assert.deepEqual(spoken,['下星期','还']);
  toggle.click();
  assert.equal(panel.hidden,false);
  assert.equal(stops,0);
  reveal.click();
  assert.equal(stops,1);
  const printed=readerFrame(document.body,{title:'Notice',dictionary:true});
  printed.chapter({...chapter,paper:{...chapter.paper,font:undefined}},{label:'Test',translation:false,signal});
  assert.equal(printed.center.querySelector('.scenario-toolbar [aria-pressed]'),null);
  assert.equal(printed.center.querySelector('.scenario-aids p'),null);
  assert.equal(printed.center.querySelectorAll('.reader-speaker').length,1);
  reveal.click();
  printed.center.querySelector('.reader-speaker').click();
  reveal.click();
  assert.equal(stops,1,'closing a panel leaves other audio alone');
  printed.center.querySelector('.reader-speaker').click();
  assert.equal(stops,2);
  const silent=readerFrame(document.body,{title:'Notice',dictionary:true});
  silent.chapter({...chapter,paper:{...chapter.paper,font:undefined}},{label:'Note',translation:true,audio:false});
  assert.equal(silent.center.querySelector('.scenario-toolbar button').textContent,'Translation');
  assert.equal(silent.center.querySelector('.reader-speaker'),null);
  assert.equal(silent.center.querySelectorAll('.scenario-aids p').length,2);
});
