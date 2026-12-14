/* Run the production release locally inside the CI runner without contacting
   the public website, form service, analytics or ads networks. */
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {chromium}=require('../_source/node_modules/playwright');
const manifest=require('../_source/tools/release-paths.json');
const origin='https://www.bloomingfinancials.com';
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2','.webp':'image/webp','.webmanifest':'application/manifest+json'};
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  const issues=[];
  try {
    for(const width of [390,1440,320]){
      const context=await browser.newContext({viewport:{width,height:860},reducedMotion:'reduce',serviceWorkers:'block'});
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
      const paths=width===320?['/','/pricing/','/contact/','/services/bookkeeping/','/blogs/']:manifest.paths;
      for(const p of paths){
        await page.goto(origin+p,{waitUntil:'load'});
        const state=await page.evaluate(async()=>{
          await document.fonts.ready;
          const doc=document.documentElement, choice=document.querySelector('[data-usage-choice]');
          return {overflow:doc.scrollWidth-doc.clientWidth,choices:!!choice&&!choice.hidden,title:document.title,
            h1:document.querySelectorAll('h1').length, tracking:!!(window.gtag||window.oaiq)};
        });
        if(!state.title||state.h1!==1||state.overflow>1||!state.choices||state.tracking)issues.push([p,width,JSON.stringify(state)].join(' '));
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
      await page.locator('[data-measure="decline"]').click();
      await page.reload();
      assert.equal(await page.locator('[data-usage-choice]').isVisible(),false);
      assert.equal(await page.evaluate(()=>Boolean(window.gtag||window.oaiq)),false);
      console.log(paths.length,'pages checked at width',width);
      await context.close();
    }
  } finally {await browser.close();}
  if (issues.length)throw new Error(issues.join('\n'));
})().catch(error=>{console.error(error);process.exitCode=1});
