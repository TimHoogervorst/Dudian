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
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',response=>{if(response.status()>=400)errors.push(response.status()+' '+response.url());});
  page.setDefaultTimeout(6000);
  await page.addLocatorHandler(page.locator('dialog[open]').first(),async dialog=>dialog.evaluate(el=>el.close()));
  await page.goto(url+'/#/home');
  async function visit(route){
    await page.evaluate(r=>location.hash='#/'+r,route);
    await page.waitForSelector('.page-'+route.split('/')[0]);
    await page.evaluate(()=>document.querySelectorAll('dialog[open]').forEach(x=>x.close()));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,route);
  }
  await visit('home');
  assert.equal(await page.locator('#nav a:visible').count(),4);
  await visit('stories');
  await page.waitForSelector('.managed-story');
  await page.waitForFunction(()=>[...document.images].every(x=>x.complete||x.loading==='lazy'));
  await page.waitForFunction(()=>[...document.images].some(img=>img.src.includes('/art/image')&&img.naturalWidth>0));
  await visit('library');
  await page.waitForSelector('.lib-tile');
  assert.equal(await page.locator('.tile-gloss:visible').count(),0);
  assert.equal(await page.locator('.lib-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);
  await page.evaluate(()=>window.scrollTo(0,400));
  await page.locator('.lib-tile').nth(10).click();
  await page.waitForFunction(()=>location.hash.includes('/entry/')&&!document.querySelector('.lib-grid'));
  await page.locator('#nav a[href="#/library"]').click();
  await page.waitForSelector('.lib-grid');
  await page.waitForFunction(()=>window.scrollY>0);
  await visit('progression');
  await page.locator('.roadmap-tick.locked').last().click();
  await page.waitForSelector('.roadmap-rail .roadmap-test');
  await page.evaluate(()=>performance.clearResourceTimings());
  await visit('stories');
  await page.waitForFunction(()=>[...document.images].some(img=>img.src.includes('/art/image')&&img.naturalWidth>0));
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/art/image')&&r.transferSize>0).length),0);
  await page.setViewportSize({width:812,height:375});
  await visit('progression');
  await page.waitForSelector('.roadmap-rail .roadmap-test');
  await page.setViewportSize({width:1024,height:768});
  assert.equal(await page.locator('#nav a:visible').count(),3);
  await page.setViewportSize({width:375,height:812});
  await visit('read/mobile/0');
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
  assert.ok(diagnostics.some(text=>text.includes('reader.answer')));
  assert.ok(diagnostics.some(text=>text.includes('database_ms')));
  for(const envelope of diagnostics){
    for(const secret of [token,db.accountId,'/api/stories/','Tea or water?','/check/0','dudian_session'])
      assert.equal(envelope.includes(secret),false);
  }
  assert.deepEqual(errors,[]);
});
