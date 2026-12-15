// Run with TEST_DATABASE_URL and Playwright installed, against a disposable test DB.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {createHash,randomBytes} from 'node:crypto';


test('touch navigation, cover reuse and progress during a delayed save',async t=>{
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
  process.env.READER_ORIGIN='http://127.0.0.1:37849';
  const reports=[];
  const sink=createServer(async(req,res)=>{
    let data='';
    for await(const part of req)data+=part;
    if(data)reports.push(data);
    res.setHeader('Access-Control-Allow-Origin',process.env.READER_ORIGIN);
    res.end('{}');
  });
  sink.listen(0,'127.0.0.1');
  await once(sink,'listening');
  t.after(()=>sink.close());
  process.env.SENTRY_READER_DSN='http://fixture@127.0.0.1:'+sink.address().port+'/1';
  process.env.SENTRY_PERFORMANCE_ENABLED='true';
  process.env.SENTRY_PERFORMANCE_SAMPLE_RATE='1';
  const {testStore,publishRequiredLevels}=await import('../tests/postgres-fixture.ts');
  const {advancePlacement}=await import('../src/placement.ts');
  const {createApp}=await import('../src/server.ts');
  const store=await testStore(),db=store.db;
  await publishRequiredLevels(db.pool);
  await db.pool.query("UPDATE stories SET content=jsonb_set(content,'{cover}', '{}'::jsonb) WHERE id LIKE 'fixture-%'");
  await db.pool.query("INSERT INTO story_art(id,status,image) SELECT id,'ready',$1 FROM stories WHERE id LIKE 'fixture-%'",[await readFile(new URL('../public/baobao.png',import.meta.url))]);
  await advancePlacement(db,{action:'choose-level',revision:0});
  await advancePlacement(db,{action:'confirm',revision:1,value:15});
  const {setStrength}=await import('../src/strength.ts');
  await setStrength(db,'character','茶','red');
  await db.prepare("UPDATE item_encounters SET due_at=1 WHERE text='茶'").run();
  const token=randomBytes(32).toString('hex');
  await db.pool.query("INSERT INTO sessions VALUES($1,$2,now()+interval '1 day')",[createHash('sha256').update(token).digest('hex'),db.accountId]);
  const text={zh:'茶',en:'Tea'};
  const question={prompt:{zh:'茶水',en:'Tea or water?'},choices:[text,{zh:'水',en:'Water'}],correct:0,paragraph:0,token:0,word:'茶',sense:'1',characters:[]};
  const chapter={title:'Tea',questions:[question],paragraphs:[[{text:'茶',sentence:0}]]};
  await store.saveStory({id:'mobile',title:'Tea',difficulty:'easy',chapters:[chapter,{...chapter,title:'Second'}]});
  const server=await createApp(db.pool);
  server.listen(37849,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const url=process.env.READER_ORIGIN;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true});
  await page.context().addCookies([{url,name:'dudian_session',value:token}]);
  const errors=[];
  let documents=0;
  page.on('request',request=>{if(request.isNavigationRequest() && request.frame()===page.mainFrame())documents++;});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',response=>{if(response.status()>=400)errors.push(response.status()+' '+response.url());});
  page.setDefaultTimeout(6000);
  await page.addLocatorHandler(page.locator('.library-guide[open]').first(),async dialog=>dialog.evaluate(el=>el.close()));
  await page.addInitScript(()=>{
    // Keep the first render independent of how fast the features API responds.
    document.addEventListener('readystatechange',()=>{
      if(document.readyState!=='interactive')return;
      window.shelfReady=new Promise(resolve=>window.releaseShelf=resolve);
      const request=window.fetch;
      window.fetch=async(path,...args)=>{
        if(path==='/api/features'){
          window.fetch=async(path,...args)=>{
            if(path==='/api/history?focus')await window.shelfReady;
            return request(path,...args);
          };
          await new Promise(resolve=>setTimeout(resolve,250));
        }
        return request(path,...args);
      };
    });
    window.logoFrames=[];
    function inspectFrame(){
      if(document.querySelector('.brand img')?.getClientRects().length)
        window.logoFrames.push(document.querySelector('main > .page')?'navigation':'startup');
      window.inspectLogo=requestAnimationFrame(inspectFrame);
    }
    requestAnimationFrame(inspectFrame);
  });
  await page.goto(url+'/#/home');
  async function visit(route){
    await page.evaluate(r=>location.hash='#/'+r,route);
    await page.waitForSelector('.page-'+route.split('/')[0]);
    assert.equal(await page.locator('#beta-info[open]').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,route);
  }
  await visit('home');
  await page.evaluate(()=>{
    const request=window.fetch;
    window.fetch=async(path,...args)=>{
      if(path==='/api/profile'||path==='/api/stories/mobile/opened'){
        await new Promise(resolve=>setTimeout(resolve,220));
      }
      return request(path,...args);
    };
    window.navFaults=new Set();
    function inspectPage(){
      const content=document.querySelector('main > .page');
      if(!content?.textContent.trim())navFaults.add('empty '+location.hash.split('/')[1]);
      if(innerWidth<640){
        const hovered=document.querySelector('#nav a:hover:not([aria-current])');
        if(hovered && getComputedStyle(hovered).backgroundColor!=='rgba(0, 0, 0, 0)')
          navFaults.add('duplicate tab highlight');
        for(const tab of document.querySelectorAll('#nav a')){
          if(getComputedStyle(tab).translate.split(' ').some(value=>Math.abs(parseFloat(value))>0))
            navFaults.add('moving tab labels');
        }
      }
      window.inspectPage=requestAnimationFrame(inspectPage);
    }
    inspectPage();
  });
  assert.equal(await page.locator('#nav a:visible').count(),4);
  assert.equal(await page.locator('.brand-group:visible').count(),0);
  await page.locator('.profile-link').click();
  assert.equal(await page.locator('.account-menu-links a:visible').count(),2);
  await page.locator('.account-menu-links a[href="#/profile"]').tap();
  await page.waitForSelector('.profile-hero');
  await page.locator('#nav a[href="#/home"]').tap();
  await page.waitForSelector('.page-home');
  async function checkToolbar(){
    const box=await page.locator('.lib-controls').boundingBox();
    assert.ok(box.height<65);
    assert.equal(await page.locator('.library-summary:visible').count(),0);
    await page.locator('.filter-trigger').click();
    await page.waitForSelector('.story-filters[open] .reading-switch');
    await page.waitForSelector('.story-filters[open] .library-help');
    await page.locator('.filter-show').click();
  }
  assert.equal(await page.evaluate(()=>location.hash),'#/home');
  await page.locator('#nav a[href="#/stories"]').click();
  await page.waitForSelector('.loading-stories .loading-toolbar');
  assert.equal(await page.locator('.loading-grid > div').count(),6);
  await page.evaluate(()=>window.releaseShelf());
  await page.waitForSelector('.page-stories');
  await checkToolbar();
  await page.waitForSelector('.managed-story');
  await page.waitForFunction(()=>[...document.images].every(x=>x.complete||x.loading==='lazy'));
  await page.waitForFunction(()=>[...document.images].some(img=>img.src.includes('/art/image')&&img.naturalWidth>0));
  await page.locator('#nav a[href="#/library"]').click();
  await page.waitForSelector('.page-library .lib-review');
  await page.setViewportSize({width:320,height:680});
  await checkToolbar();
  await page.waitForSelector('.lib-review');
  const visiblePractice=await page.locator('.lib-review').innerText();
  const due=await page.locator('.due-count').textContent();
  assert.match(due,/\([1-9]\d*\)/);
  assert.equal(visiblePractice,'Practice'+due);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.setViewportSize({width:375,height:812});
  await page.waitForSelector('.lib-tile');
  assert.equal(await page.locator('.tile-gloss:visible').count(),0);
  assert.equal(await page.locator('.lib-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
  await page.evaluate(()=>window.scrollTo(0,400));
  const tile=page.locator('.lib-tile').nth(19);
  await tile.evaluate(el=>el.addEventListener('click',()=>window.dictionaryTop=window.scrollY,{once:true}));
  await tile.click();
  await page.waitForFunction(()=>location.hash.includes('/entry/')&&!document.querySelector('.lib-grid'));
  await page.locator('#nav a[href="#/library"]').click();
  await page.waitForSelector('.lib-grid');
  const [before,after]=await page.evaluate(()=>[window.dictionaryTop,window.scrollY]);
  assert.ok(before>0);
  assert.equal(after,before);
  await page.locator('#nav a[href="#/progression"]').click();
  await page.waitForSelector('.page-progression');
  assert.equal(documents,1,'tab switches should stay in the original document');
  assert.deepEqual(await page.evaluate(()=>{
    cancelAnimationFrame(window.inspectLogo);
    return window.logoFrames;
  }),[]);
  const stop=await page.locator('.roadmap-tick').nth(2).boundingBox();
  assert.ok(stop.width>=56 && stop.width===stop.height);
  await page.locator('.roadmap-tick.locked').last().click();
  await page.waitForSelector('.roadmap-rail .roadmap-test');
  await page.evaluate(()=>{
    window.savedProgress=document.querySelector('.page-progression');
    const original=window.fetch;
    window.pageReads=[];
    window.fetch=(path,...args)=>{
      if(/^\/api\/(history|reading-progress|reading-week|library|progression)(\?|$)/.test(path))pageReads.push(path);
      return original(path,...args);
    };
    window.temporaryViews=[];
    new MutationObserver(changes=>{
      for(const change of changes)for(const node of change.addedNodes)
        if(node.matches?.('.tab-placeholder'))temporaryViews.push(location.hash);
    }).observe(document.querySelector('main'),{childList:true});
  });
  for(const name of ['stories','home','library','progression']){
    await page.locator('#nav a[href="#/'+name+'"]').tap();
  }
  await page.waitForSelector('main:not([aria-busy]) > .page-progression:not([inert])');
  await page.waitForFunction(()=>{
    const nav=document.querySelector('#nav');
    const current=nav.querySelector('a[href="#/progression"][aria-current="page"]');
    return current && Math.abs(new DOMMatrix(getComputedStyle(nav,'::before').transform).m41-current.offsetLeft)<1;
  });
  assert.equal(await page.evaluate(()=>window.savedProgress===document.querySelector('.page-progression')),true);
  assert.deepEqual(await page.evaluate(()=>window.temporaryViews),[]);
  assert.deepEqual(await page.evaluate(()=>window.pageReads),[]);
  // Simulate fresh progress arriving while a retained view is visible.
  await page.evaluate(async()=>{
    const original=window.fetch;
    window.fetch=async(path,...args)=>{
      const response=await original(path,...args);
      if(path!=='/api/progression')return response;
      const progress=await response.json();
      return Response.json({...progress,passed:5});
    };
    (await import('/visit-cache.js')).expirePages();
    window.dispatchEvent(new Event('reader-refresh'));
  });
  await page.waitForFunction(()=>document.querySelector('.page-progression') && !window.savedProgress.isConnected);
  assert.deepEqual(await page.evaluate(()=>window.temporaryViews),[]);
  assert.match(await page.locator('.roadmap-tick').nth(5).getAttribute('aria-label'),/Covered|Passed/);
  await page.evaluate(()=>performance.clearResourceTimings());
  await visit('stories');
  await page.waitForFunction(()=>[...document.images].some(img=>img.src.includes('/art/image')&&img.naturalWidth>0));
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/art/image')&&r.transferSize>0).length),0);
  await page.locator('.lib-search').fill('Tea');
  await page.locator('#nav a[href="#/home"]').tap();
  await page.waitForSelector('.page-home');
  await page.locator('#nav a[href="#/stories"]').tap();
  await page.waitForSelector('.page-stories');
  assert.equal(await page.locator('.lib-search').inputValue(),'Tea');
  await page.setViewportSize({width:812,height:375});
  await visit('progression');
  await page.waitForSelector('.roadmap-rail .roadmap-test');
  await page.setViewportSize({width:1024,height:768});
  assert.equal(await page.locator('#nav a:visible').count(),3);
  assert.equal(await page.locator('.brand-group:visible').count(),1);
  await page.setViewportSize({width:375,height:812});
  await visit('introduction/mobile');
  await page.waitForSelector('.story-feedback-actions');
  assert.equal(await page.locator('summary:text-is("More")').count(),0);
  await visit('read/mobile/0');
  await page.waitForSelector('.story-feedback-actions');
  assert.deepEqual(await page.evaluate(()=>{
    cancelAnimationFrame(window.inspectPage);
    return [...window.navFaults];
  }),[]);
  assert.equal(await page.locator('summary:text-is("More")').count(),0);
  await page.waitForSelector('.check-choices button').catch(async error=>{
    console.log(errors,await page.locator('main').innerText());throw error;
  });
  assert.equal(await page.locator('.check-correct').count(),0);
  // Hold the answer until after the next chapter has rendered.
  await page.evaluate(()=>{
    const fetch=window.fetch;
    window.fetch=async(path,options)=>{
      if(options?.method==='POST' && String(path).endsWith('/check/0'))
        await new Promise(resolve=>window.releaseAnswer=resolve);
      return fetch(path,options);
    };
  });
  await page.locator('.check-choices button').first().click();
  await page.waitForSelector('.check-correct');
  await page.locator('.inline-check a[href="#/read/mobile/1"]').click();
  await page.waitForSelector('.chapter-heading');
  await page.waitForFunction(()=>window.releaseAnswer!==undefined);
  await page.evaluate(()=>window.releaseAnswer());
  await page.evaluate(async()=>await (await import('/reader-sync.js')).settled());
  assert.equal((await db.prepare("SELECT choice FROM quiz_attempts WHERE story_id='mobile' AND chapter=0").get())?.choice,0);
  await page.waitForSelector('.check-choices button:enabled');
  await page.evaluate(()=>{
    const fetch=window.fetch;
    window.fetch=async(path,options)=>{
      if(options?.method==='POST' && String(path).endsWith('/check/1')){
        window.pendingSave=true;
        return new Promise(()=>{});
      }
      return fetch(path,options);
    };
  });
  await page.locator('.check-choices button').first().click();
  await page.waitForFunction(()=>window.pendingSave);
  await page.reload();
  await page.waitForSelector('.page-read');
  await page.evaluate(async()=>await (await import('/reader-sync.js')).settled());
  assert.equal((await db.prepare("SELECT count(*) n FROM quiz_attempts WHERE story_id='mobile' AND choice=0").get())?.n,2);
  const diagnostics=reports.filter(text=>text.includes('"transaction":"reader.'));
  const retained=diagnostics.map(text=>JSON.parse(text.split('\n')[2])).filter(event=>event.tags.view==='retained');
  t.diagnostic('Retained tab preparation (ms): '+retained.map(event=>event.transaction+' '+event.contexts.trace.data.prepare_ms.toFixed(1)).join(', '));
  assert.ok(diagnostics.some(text=>text.includes('reader.skeleton')));
  assert.ok(diagnostics.some(text=>text.includes('"view":"retained"')&&text.includes('prepare_ms')));
  assert.ok(diagnostics.some(text=>text.includes('reader.answer')));
  assert.ok(diagnostics.some(text=>text.includes('database_ms')));
  for(const envelope of diagnostics){
    for(const secret of [token,db.accountId,'/api/stories/','Tea or water?','/check/0','dudian_session'])
      assert.equal(envelope.includes(secret),false);
  }
  assert.deepEqual(errors,[]);
});
