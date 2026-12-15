import test from 'node:test';
import assert from 'node:assert/strict';
import {parseHTML} from 'linkedom';
import {passageComments,storyEditor} from '../admin/story-editor.js';
import {testStore} from './postgres-fixture.ts';
import {catalog} from '../src/catalog.ts';
import {edition,editorStory,queueEditorJob,runEditorJob} from '../src/admin/story-editor.ts';

const selection={chapter:0,first:0,last:0,start:0,end:5};
const findings=['看 means to visit','给 introduces the person','的 links an attribute'].map((problem,i)=>({
  findingId:'issue-'+i,
  label:'Language',chapter:0,paragraph:0,problem,evidence:'给他看的'
}));

test('Request changes sends the paragraph findings together and stages the accepted meaning for Save',async t=>{
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const main=document.querySelector('main')!;
  Object.defineProperty(globalThis,'getSelection',{configurable:true,value:()=>null});
  t.after(()=>{Reflect.deleteProperty(globalThis,'getSelection');});
  const el=(tag:string,text?:string,cls?:string)=>{
    const node=document.createElement(tag);
    if(tag==='select')Object.defineProperty(node,'value',{writable:true,value:''});
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const button=(label:string,action:()=>void)=>{
    const b=el('button',label);b.onclick=action;return b;
  };
  const text='他来看我。';
  let request:any,saved:any;
  const api=async(path:string,input:any)=>{
    if(path.endsWith('/editor'))return {story:{title:'Tea',chapters:[{title:'One',paragraphs:[[{text}]],translations:['He visits.']}]},
      version:1,draft:1,editing:true,versions:[],feedback:[],words:[],checks:[{key:'language-0',label:'Language',status:'Failed',findings,attempts:[]}]};
    if(path.endsWith('/revise-passage')){request=input;return {id:'revision'};}
    if(path.endsWith('/jobs/revision'))return {stage:'completed',result:{replacements:[text],translations:['He visits.'],
      senses:[{paragraph:0,token:0,word:'看',sense:'visit',before:'watch',meaning:'visit'}]}};
    if(path.endsWith('/check-edits'))saved=input;
  };
  await storyEditor('test',{main,api,el,button,field:(_:string,n:HTMLElement)=>n,link:()=>el('a'),active:()=>true,refresh:()=>{}},0);
  const click=async(label:string)=>{
    const b=[...main.querySelectorAll('button')].find(b=>b.textContent===label)!;
    assert.ok(b&&!b.disabled,label);await b.onclick!({} as any);
  };
  await click('Request changes');
  assert.match(main.textContent!,/3 comments included/);
  await click('Send revision request');
  assert.equal(request.comments.length,3);assert.equal(request.instructions,'');
  assert.match(main.textContent!,/watch → visit/);
  await click('Accept');
  assert.equal(saved,undefined);
  assert.equal(main.querySelectorAll('.editor-comment').length,0);
  assert.doesNotMatch(main.textContent!,/Fix paragraph|Fix all critical/);
  await click('Request changes');
  assert.doesNotMatch(main.textContent!,/comments included/);
  await click('Checks');
  await click('Resolved');
  assert.equal(main.querySelectorAll('.editor-comment').length,3);
  assert.match(main.textContent!,/Awaiting verification/);
  await click('Save');
  assert.deepEqual(saved.acceptedFindings,['issue-0','issue-1','issue-2']);
  assert.deepEqual(saved.chapters[0].paragraphs[0].senses,{0:'visit'});
});

test('revision groups overlapping comments, respecting pending resolutions and paragraph boundaries',()=>{
  const reports=['open','resolved','reopened','elsewhere','lost'].map(id=>({
    id,message:id,resolved:id==='reopened',context:{quote:'看'}
  }));
  const anchors=new Map(reports.map(r=>[r.id,r.id==='lost'?null:{chapter:0,first:r.id==='elsewhere'?1:0,last:1}]));
  const comments=passageComments(selection,[
    ...findings,{...findings[0],chapter:1},{...findings[0],paragraph:1},{...findings[0],stale:true}
  ],reports,anchors,{resolved:true,reopened:false});
  assert.deepEqual(comments.map((c:any)=>c.problem),[...findings.map(f=>f.problem),'open','reopened']);
  assert.equal(comments.at(-1).evidence,'看');
  assert.equal(passageComments({...selection,last:1},[],reports,anchors,{}).filter((c:any)=>c.problem==='open').length,1);
});

test('one AI call can correct multiple meanings without rewriting the paragraph or publishing it',async()=>{
  const store=await testStore(),pool=store.db.pool,id='meanings';
  function token(text:string,match:RegExp){
    const sense=catalog.get('word',text)!.senses.find(s=>match.test(s.meaning))!;
    return {text,entry:text,sense:sense.id,meaning:sense.meaning,pinyin:sense.pinyin};
  }
  const tokens=[token('看',/^to watch$/),token('给',/^to allow$/),token('的',/possessive particle/),token('看',/^to watch$/),{text:'。'}];
  const text=tokens.map(t=>t.text).join(''),english='A sample paragraph.';
  await store.saveStory({id,title:'Meanings',storyLevel:6,chapters:[{title:'One',paragraphs:[tokens],translations:[english]}]});
  const story=await editorStory(pool,id);
  const draft={edition:edition(story),title:story.title,teaser:'',plan:'One scene',focus:[],
    chapters:[{title:'One',paragraphs:[{text,english,translate:false}]}]};
  const comments=passageComments(selection,findings,[],new Map(),{});
  const job=await queueEditorJob(pool,id,'revise-passage',{...draft,selection,comments,instructions:''});
  assert.ok('id' in job);
  let calls=0;
  const corrected=[token('看',/to visit/),token('给',/^to$/),token('的',/after an attribute/)];
  await runEditorJob(pool,job.id,id,'revise-passage',async prompt=>{
    calls++;
    const context=JSON.parse(prompt.split('\n').at(-1)!);
    assert.deepEqual(context.comments,JSON.parse(JSON.stringify(comments)));
    assert.equal(context.plan,draft.plan);
    assert.equal(context.words[0].meaning,'to watch');
    return JSON.stringify({replacements:[text],translations:[english],senses:corrected.map((t,token)=>({paragraph:0,token,sense:t.sense}))});
  });
  assert.equal(calls,1);
  const result=(await pool.query('SELECT checkpoint FROM catalog_jobs WHERE id=$1',[job.id])).rows[0].checkpoint.result;
  assert.equal(result.senses.length,3);
  assert.deepEqual(await editorStory(pool,id),story);
  Object.assign(draft.chapters[0].paragraphs[0],{senses:Object.fromEntries(result.senses.map((s:any)=>[s.token,s.sense]))});
  await queueEditorJob(pool,id,'check-edits',draft);
  const saved=(await editorStory(pool,id)).chapters[0].paragraphs[0];
  assert.deepEqual(saved.slice(0,3),corrected);
  assert.equal(saved[3].meaning,'to watch');
  assert.equal((await store.story(id)).chapters[0].paragraphs[0][0].meaning,'to watch');
});

test('editor separates practice from questions and sends one story-wide ignore decision',async()=>{
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const main=document.querySelector('main')!;
  const el=(tag:string,text?:string)=>{
    const node=document.createElement(tag);
    if(tag==='select')Object.defineProperty(node,'value',{writable:true,value:''});
    if(text)node.textContent=text;
    return node;
  };
  const button=(label:string,action:()=>void)=>{const b=el('button',label);b.onclick=action;return b;};
  const q={prompt:{en:'Drink?'},choices:[{en:'Tea'},{en:'Milk'},{en:'Water'}],correct:0,paragraph:0,token:0};
  const requests:any[]=[];
  let warningsOnly=false;
  const api=async(path:string,input:any)=>{
    if(path.endsWith('/editor'))return {story:{title:'Tea',chapters:[{title:'One',paragraphs:[[{text:'茶',entry:'茶'}]],
      questions:[q,{...q,word:'茶',reviewRound:1}]}]},practiceOptions:[['茶','水']],
      version:1,draft:1,editing:true,revision:'snapshot',versions:[],feedback:[],words:[],checks:warningsOnly?
        [{key:'language-0',label:'Language',attempts:[],status:'Passed',findings:[{...findings[0],severity:'warning'}]}]:[
        {label:'Language',status:'Failed',findings:[{...findings[0],rule:{key:'word'}}]},
        {label:'Round',status:'Failed',findings:[{round:1,chapter:0,question:1,problem:'Ambiguous card'}]}]};
    if(path.endsWith('/jobs/task'))return {stage:'completed'};
    if(input)requests.push([path,input]);
    return {id:'task'};
  };
  await storyEditor('test',{main,api,el,button,field:(_:string,n:HTMLElement)=>n,link:()=>el('a'),active:()=>true,refresh:()=>{}},0);
  const click=async(label:string)=>{
    const b=[...main.querySelectorAll('button')].find(b=>b.textContent===label)!;
    assert.ok(b&&!b.disabled,label);await b.onclick!({} as any);
  };
  assert.doesNotMatch(main.textContent!,/Ambiguous card/);
  await click('Ignore');
  await click('Verify chapter');
  await click('Fix paragraph');
  await click('Word practice 1');
  assert.match(main.textContent!,/Ambiguous card/);
  assert.doesNotMatch(main.textContent!,/Verify chapter/);
  await click('Choose automatically');
  assert.deepEqual(requests,[
    ['stories/test/ignore',{version:1,revision:'snapshot',key:'word'}],
    ['stories/test/review',{version:1,chapter:0}],
    ['stories/test/fix',{version:1,chapter:0,paragraph:0}],
    ['stories/test/regenerate-practice',{version:1,round:1,question:1}]
  ]);
  warningsOnly=true;
  await storyEditor('test',{main,api,el,button,field:(_:string,n:HTMLElement)=>n,link:()=>el('a'),active:()=>true,refresh:()=>{}},0);
  assert.match(main.textContent!,/Publish/);
  assert.doesNotMatch(main.textContent!,/Fix chapter|Fix paragraph|Fix all critical/);
  const warning=main.querySelector('[data-severity="warning"]')!;
  assert.ok(warning.closest('details:not([open])'));
  await click('Improve writing');
  assert.deepEqual(requests.at(-1),['stories/test/improve',{version:1,chapter:0}]);
});

test('stage tabs keep reading text locked and require confirmation for a fresh exercise set',async t=>{
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const main=document.querySelector('main')!;
  const el=(tag:string,text?:string,cls?:string)=>{
    const node=document.createElement(tag);
    if(tag==='select')Object.defineProperty(node,'value',{writable:true,value:''});
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const button=(label:string,action:()=>void)=>{const b=el('button',label);b.onclick=action;return b;};
  const requests:any[]=[];
  const api=async(path:string,input:any)=>{
    if(path.endsWith('/editor'))return {
      story:{title:'Tea',chapters:[{title:'One',paragraphs:[[{text:'茶'}]],translations:['Tea'],
        questions:[{prompt:{en:'Which drink?'},choices:[{en:'Tea'},{en:'Milk'},{en:'Water'}],correct:0,paragraph:0,token:0}]}]},
      version:1,draft:1,editing:true,revision:'current',versions:[],feedback:[],words:[],textApproved:true,
      checks:['text','coherence','exercises'].map((stage,i)=>({stage,key:['language-0','coherence','answers-0'][i],
        label:stage,status:i===2?'Waiting':'Passed',findings:[],attempts:[]}))};
    if(path.endsWith('/jobs/job'))return {stage:'completed'};
    if(input)requests.push(input);
    return {id:'job'};
  };
  await storyEditor('test',{main,api,el,button,field:(_:string,n:HTMLElement)=>n,link:()=>el('a'),active:()=>true,refresh:()=>{}},3);
  const click=async(label:string)=>[...main.querySelectorAll('button')].find(b=>b.textContent===label)!.onclick!({} as any);
  assert.equal(main.querySelectorAll('[role=tab]').length,4);
  assert.equal(main.querySelector('[aria-selected=true]')?.id,'stage-exercises');
  let accept=false;
  Object.defineProperty(globalThis,'confirm',{configurable:true,value:()=>accept});
  t.after(()=>{Reflect.deleteProperty(globalThis,'confirm');});
  await click('Regenerate all');
  assert.deepEqual(requests,[]);
  await click('Keep and verify');
  accept=true;
  await click('Regenerate all');
  assert.deepEqual(requests.map(r=>[r.exercises,r.revision]),[['keep','current'],['fresh','current']]);
  await click('One');
  const translation=()=>main.querySelector('textarea[aria-label="English paragraph 1"]') as HTMLTextAreaElement;
  assert.ok(translation().disabled);
  await click('Unlock text');
  assert.ok(!translation().disabled);
});

test('Contents shows passed chapters live during Retry and removes the mark on edit',async()=>{
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const main=document.querySelector('main')!;
  const el=(tag:string,text?:string,cls?:string)=>{
    const node=document.createElement(tag);
    if(tag==='select')Object.defineProperty(node,'value',{writable:true,value:''});
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const button=(label:string,action:()=>void)=>{const b=el('button',label);b.onclick=action;return b;};
  let polls=0;
  const marked=()=>[...main.querySelectorAll('.chapter-passed')].map(n=>n.textContent);
  const api=async(path:string,input:any)=>{
    if(path.endsWith('/editor'))return {
      story:{title:'Tea',chapters:['One','Two','Three'].map(title=>({title,paragraphs:[[{text:'茶'}]],translations:['Tea']}))},
      version:1,draft:1,editing:true,versions:[],feedback:[],words:[],checks:[0,1,2].flatMap(i=>['language','answers'].map(key=>{
        const failed=key==='language'&&(i===2||i===1&&!polls);
        return {key:key+'-'+i,hash:'current',label:key,status:failed?'Failed':'Passed',
          findings:failed?[{chapter:i,paragraph:0,problem:'Critical issue'}]:i===0?[{severity:'warning',chapter:i,problem:'Optional'}]:[]};
      }))};
    if(path.endsWith('/review')){
      assert.deepEqual(input,{version:1,retry:true});
      return {id:'batch'};
    }
    if(path.endsWith('/jobs/batch')){
      if(++polls===1)return {stage:'checking',children:[{key:'language-1',stage:'completed'},{key:'language-2',stage:'checking'}]};
      assert.deepEqual(marked(),['One','Two']);
      assert.match(main.textContent!,/1 of 2 checks complete/);
      return {stage:'completed'};
    }
    return {};
  };
  await storyEditor('test',{main,api,el,button,field:(_:string,n:HTMLElement)=>n,link:()=>el('a'),active:()=>true,refresh:()=>{}},0);
  assert.deepEqual(marked(),['One']);
  const retry=[...main.querySelectorAll('button')].find(b=>b.textContent==='Retry review')!;
  await retry.onclick!({} as any);
  assert.equal(polls,2);
  const translation=main.querySelector('textarea[aria-label="English paragraph 1"]')! as HTMLTextAreaElement;
  translation.value='New translation';translation.oninput!({} as any);
  assert.deepEqual(marked(),['Two']);
});
