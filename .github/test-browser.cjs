/* Run the production release locally inside the CI runner without contacting
   the public website, form service, analytics or ads networks. */
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium,webkit}=require('../_source/node_modules/playwright');
const manifest=require('../_source/tools/release-paths.json');
const origin='https://www.bloomingfinancials.com';
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2','.webp':'image/webp','.webmanifest':'application/manifest+json'};
async function localPage(context,issues){
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==origin || req.method()!=='GET'){
      issues.push('Unexpected request to '+url.origin);
      return route.abort();
    }
    let p='.'+url.pathname+(url.pathname.endsWith('/')?'index.html':'');
    if(!fs.existsSync(p)){issues.push('Missing '+p);return route.abort();}
    return route.fulfill({path:p,contentType:mime[path.extname(p)]||'application/octet-stream'});
  });
  const page=await context.newPage();
  page.on('pageerror',e=>issues.push(e.message));
  page.setDefaultTimeout(7000);
  return page;
}

async function checkMenu(browser,issues) {
  const portrait={width:440,height:808};
  const context=await browser.newContext({viewport:portrait,hasTouch:true,isMobile:true,deviceScaleFactor:3,
    reducedMotion:'reduce',serviceWorkers:'block'});
  try {
    const page=await localPage(context,issues);
    const toggle=page.locator('[data-sheet-toggle]');
    const sheet=page.locator('#sheet');
    const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    async function checkSurface(){
      await settle();
      const state=await page.evaluate(()=>{
        const bar=document.querySelector('.header__inner').getBoundingClientRect();
        const header=document.querySelector('[data-header]');
        const panel=document.getElementById('sheet').getBoundingClientRect();
        const close=document.querySelector('[data-sheet-toggle]');
        const x=close.getBoundingClientRect();
        const hit=document.elementFromPoint(x.left+x.width/2,x.top+x.height/2);
        return {top:header.getBoundingClientRect().top,barTop:bar.top,gap:panel.top-bar.bottom,
          bottom:innerHeight-panel.bottom,background:getComputedStyle(header).backgroundColor,
          closeVisible:x.top>=0 && x.bottom<=panel.top && close.contains(hit),
          closeLabel:close.getAttribute('aria-label'),expanded:close.getAttribute('aria-expanded'),
          blocked:document.querySelector('main').inert,
          logo:header.querySelector('.brand').getBoundingClientRect().width>0};
      });
      assert.ok(Math.abs(state.top)<1 && state.barTop>=0 && Math.abs(state.gap)<1 && Math.abs(state.bottom)<=1,JSON.stringify(state));
      assert.equal(state.background,'rgb(255, 255, 255)');
      assert.ok(state.closeVisible && state.blocked && state.logo,JSON.stringify(state));
      assert.equal(state.closeLabel,'Close menu');
      assert.equal(state.expanded,'true');
    }
    async function checkClosed(y){
      await sheet.waitFor({state:'hidden'});
      await settle();
      assert.equal(await toggle.getAttribute('aria-expanded'),'false');
      assert.equal(await page.locator('main').evaluate(el=>el.inert),false);
      const actual=await page.evaluate(()=>scrollY);
      assert.ok(Math.abs(actual-y)<=2,'Expected '+y+' after close, got '+actual);
    }
    for(const path of ['/','/services/bookkeeping/','/blogs/rsus-stock-sales-explained.html']){
      await page.goto(origin+path);
      await page.evaluate(()=>document.fonts.ready);
      await toggle.tap();
      await checkSurface();
      await toggle.tap();
      await checkClosed(0);
      // Test the scrolled page with Safari-sized toolbar changes and rotation.
      await page.evaluate(()=>window.scrollTo({top:900,behavior:'instant'}));
      await settle();
      const y=await page.evaluate(()=>scrollY);
      assert.ok(y>100);
      await toggle.tap();
      await checkSurface();
      await page.setViewportSize({width:440,height:895});
      await checkSurface();
      await sheet.locator('summary').first().tap();
      await sheet.locator('details[open]').waitFor();
      await page.setViewportSize({width:895,height:390});
      await checkSurface();
      const moved=await sheet.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop;});
      assert.ok(moved>0,'Expanded list should scroll within the panel');
      await checkSurface();
      await page.setViewportSize(portrait);
      await checkSurface();
      await toggle.tap();
      await checkClosed(y);
      await toggle.tap();
      assert.equal(await sheet.locator('details[open]').count(),0);
      assert.equal(await sheet.evaluate(el=>el.scrollTop),0);
      await page.keyboard.press('Escape');
      await checkClosed(y);
      if(path==='/'){
        await toggle.tap();
        await sheet.locator('a[href="#consultation"]').tap();
        await page.locator('.request-dialog[open]').waitFor();
        await page.locator('[data-close-dialog]').tap();
        await checkClosed(y);
      }
      console.log(browser.browserType().name(),'mobile menu passed at top, scrolled, resized and rotated',path);
    }
    await toggle.tap();
    await checkSurface();
    await page.setViewportSize({width:1200,height:840});
    // The desktop CSS can hide the panel before WebKit delivers the media
    // query change. Require the JS close operation, not just display:none.
    await page.locator('#sheet[hidden]').waitFor({state:'attached',timeout:2000});
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('html.menu-open').count(),0);
    assert.equal(await page.locator('main').evaluate(el=>el.inert),false);
    await page.locator('.header__inner .nav a[href="/pricing/"]').click();
    await page.waitForURL(origin+'/pricing/');
    console.log(browser.browserType().name(),'desktop switch restored navigation');
  } finally { await context.close(); }
}

(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  const issues=[];
  try {
    for(const width of [390,1440,320]){
      const context=await browser.newContext({viewport:{width,height:860},reducedMotion:'reduce',serviceWorkers:'block'});
      const page=await localPage(context,issues);
      const paths=width===320?['/','/pricing/','/contact/','/services/bookkeeping/','/blogs/']:manifest.paths;
      for(const p of paths){
        await page.goto(origin+p,{waitUntil:'load'});
        const state=await page.evaluate(async()=>{
          await document.fonts.ready;
          const doc=document.documentElement, banner=document.querySelector('[data-usage-choice],[data-option-note],[data-measure]');
          return {overflow:doc.scrollWidth-doc.clientWidth,banner:!!banner,preferences:!!document.querySelector('footer [data-privacy-choices]'),title:document.title,
            h1:document.querySelectorAll('h1').length, tracking:!!(window.gtag||window.oaiq)};
        });
        if(!state.title||state.h1!==1||state.overflow>1||state.banner||!state.preferences||state.tracking)issues.push([p,width,JSON.stringify(state)].join(' '));
      }
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.goto(origin+'/');
      assert.equal(await page.locator('.motion-toggle').count(),0);
      const hero=page.locator('#home canvas[data-backdrop="hero"]');
      await hero.waitFor({state:'visible'});
      // Compare painted frames instead of assuming a scheduled animation actually renders.
      const changes=()=>hero.evaluate(async canvas=>{
        const frame=canvas.toDataURL();
        await new Promise(resolve=>setTimeout(resolve,350));
        return frame!==canvas.toDataURL();
      });
      assert.ok(await changes(),'Animated header did not advance at width '+width);
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(await changes(),false,'Motion continued after reduced motion was requested');
      console.log('Motion and reduced motion passed without a button at width',width);
      assert.equal(await page.evaluate(()=>localStorage.getItem('bf_consent_v1')),null);
      await page.locator('footer [data-privacy-choices=""]').click();
      await page.locator('[data-privacy-decline]').click();
      await page.reload();
      assert.equal(await page.locator('[data-usage-choice],#privacyChoices').count(),0);
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bf_consent_v1')).analytics),false);
      assert.equal(await page.evaluate(()=>Boolean(window.gtag||window.oaiq)),false);
      console.log(paths.length,'pages checked at width',width);
      await context.close();
    }
    await checkMenu(browser,issues);
  } finally {await browser.close();}
  const safariEngine=await webkit.launch();
  try { await checkMenu(safariEngine,issues); } finally { await safariEngine.close(); }
  if (issues.length)throw new Error(issues.join('\n'));
})().catch(error=>{console.error(error);process.exitCode=1});
