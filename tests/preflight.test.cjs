/* Offline regression checks for the production bundles. No third-party scripts
 * or network requests are executed. Account-level settings need separate QA. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const root='https://www.bloomingfinancials.com/';
async function fixture(t,{path='index.html',host=root,saved=false,gpc=false,dir='dist',q=''}={}) {
  const dom=new JSDOM(fs.readFileSync(dir+'/'+path,'utf8'),{
    runScripts:'outside-only',pretendToBeVisual:true, url:host+path.replace(/index.html$/,'')+q,
    referrer:'https://www.google.com/search?q=private_referral'
  });
  const w=dom.window, d=w.document, $=s=>d.querySelector(s);
  t.after(()=>w.close());
  if (gpc) Object.defineProperty(w.navigator,'globalPrivacyControl',{value:true});
  if (saved) w.localStorage.setItem('bf_consent_v1',JSON.stringify({analytics:true,advertising:gpc}));
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.scrollTo=()=>{};
  w.matchMedia=()=>({matches:true,addEventListener(){},addListener(){}});
  let http=200,count=0;
  w.fetch=async()=>{count++;return {ok:http===200,status:http}};
  for (const tag of d.querySelectorAll('script[src^="/assets/"]')) {
    if (!tag.src.includes('/growth.')) w.eval(fs.readFileSync(dir+tag.getAttribute('src'),'utf8'));
  }
  await tick();
  function events(name) {return (w.dataLayer||[]).filter(x=>x[0]==='event' && x[1]===name).map(x=>x[2]);}
  function submit(form) {form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));}
  function input(element,value) {element.value=value;element.dispatchEvent(new w.Event('input',{bubbles:true}));}
  return {w,d,$,events,submit,input,requests:()=>count,status:s=>http=s,config:()=>(w.dataLayer||[]).filter(x=>x[0]==='config')};
}
test('The phone menu keeps the header available and restores the page on dismissal',async t=>{
  const {w,d,$}=await fixture(t);
  const toggle=$('[data-sheet-toggle]'), sheet=$('#sheet');
  const header=$('[data-header]');
  assert.ok(header.contains(toggle) && header.contains(sheet));
  const restored=[];
  w.scrollTo=opts=>{restored.push(opts.top);w.scrollY=opts.top;};
  for (const method of ['close','Escape','link']) {
    w.scrollY=1234;
    toggle.click();
    assert.equal(sheet.hidden,false);
    assert.equal(toggle.getAttribute('aria-label'),'Close menu');
    assert.equal(toggle.getAttribute('aria-expanded'),'true');
    assert.ok(d.documentElement.classList.contains('menu-open'));
    assert.ok($('main').inert && $('.footer').inert && $('.actionbar').inert);
    assert.equal(d.activeElement,sheet.querySelector('summary'));
    sheet.querySelector('details').open=true;
    sheet.scrollTop=120;
    w.scrollY=0;
    if(method==='close')toggle.click();
    if(method==='Escape') {
      d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));
      assert.equal(d.activeElement,toggle);
    }
    if(method==='link') {
      const link=sheet.querySelector('a[href="/pricing/"]');
      link.addEventListener('click',e=>e.preventDefault(),{once:true});
      link.click();
    }
    assert.equal(sheet.hidden,true);
    assert.equal(toggle.getAttribute('aria-expanded'),'false');
    assert.equal(sheet.querySelector('details[open]'),null);
    assert.equal(d.documentElement.classList.contains('menu-open'),false);
    assert.equal($('main').inert,false);
    assert.equal(w.scrollY,1234);
  }
  assert.deepEqual(restored,[1234,1234,1234]);
});
test('A fresh visit has no banner or tracking and the footer supports opt-in and withdrawal',async t=>{
  const {w,$,config,events}=await fixture(t);
  assert.equal(w.gtag,undefined);
  assert.equal($('[data-usage-choice], [data-measure], [data-option-note], #privacyChoices'),null);
  assert.equal(w.localStorage.getItem('bf_consent_v1'),null);
  assert.equal($('script[src*="googletagmanager"]'),null);
  const preferences=$('footer [data-privacy-choices=""]');
  preferences.click();
  assert.equal($('#privacyChoices').hidden,false);
  assert.equal($('#privacy-pref-analytics').checked,false);
  $('#privacy-pref-analytics').click();
  $('[data-privacy-save]').click();
  assert.equal(config().length,1);
  assert.equal(config()[0][1],'G-RVPQPZB973');
  assert.equal(w.oaiq,undefined);
  preferences.click();
  assert.equal($('#privacy-pref-analytics').checked,true);
  $('[data-privacy-decline]').click();
  w.BF.trackLead('contact_form');
  assert.equal(events('generate_lead').length,0);
  assert.equal(w.dataLayer.at(-1)[2].analytics_storage,'denied');
});
test('Decline, GPC, staging, nonproduction hosts and error pages respect their respective controls',async t=>{
  const fresh=await fixture(t);
  fresh.$('footer [data-privacy-choices=""]').click();
  fresh.$('[data-privacy-decline]').click();
  assert.equal(fresh.w.gtag,undefined);
  assert.equal(JSON.parse(fresh.w.localStorage.getItem('bf_consent_v1')).analytics,false);
  const signal=await fixture(t,{gpc:true,saved:true});
  assert.equal(signal.w.oaiq,undefined);
  for(const variant of [{host:'https://draft.example.org/'},{path:'404.html'},{dir:'staging'}]){
    const {w}=await fixture(t,{...variant,saved:true});
    assert.equal(w.gtag,undefined);assert.equal(w.oaiq,undefined);
  }
});
test('Attribution keeps only approved values, canonical URL and referring origin',async t=>{
  const {config,w}=await fixture(t,{saved:true,q:'?utm_source=google&utm_medium=organic&utm_campaign=business_profile&email=private_query#private_fragment'});
  const c=config()[0][2];
  assert.equal(c.campaign_source,'google');assert.equal(c.campaign_medium,'organic');assert.equal(c.campaign_name,'business_profile');
  assert.equal(c.page_location,root);assert.equal(c.page_referrer,'https://www.google.com/');
  assert.equal(c.allow_google_signals,false);
  w.BF.trackEvent('inquiry_error',{lead_source:'contact_form',error_type:'busy',email:'private_email'});
  w.BF.trackEvent('inquiry_error',{lead_source:'contact_form',error_type:'private_detail'});
  w.BF.trackLead('private_source');
  assert.doesNotMatch(JSON.stringify(w.dataLayer),/private_/);
  const x=await fixture(t,{saved:true,q:'?utm_source=google&utm_source=private&utm_medium=cpc&utm_campaign=filing_2027'});
  assert.equal(x.config()[0][2].campaign_source,undefined);
});
test('Consultation validates, records one start and only one lead on accepted double submit',async t=>{
  const {w,$,submit,input,events,requests}=await fixture(t,{saved:true});
  const f=$('#consultationForm');
  $('[data-intake-question] [data-intake-value="unsure"]').click();
  submit(f);await tick();
  assert.equal(events('inquiry_error')[0].error_type,'validation');
  assert.equal(events('generate_lead').length,0);
  for(const [k,v] of Object.entries({name:'Private Sample',email:'synthetic@example.com',phone:'(408) 555-0100'}))input(f.elements.namedItem(k),v);
  submit(f);submit(f);await tick();await tick();
  assert.equal(requests(),1);assert.equal(events('inquiry_start').length,1);
  assert.equal(events('generate_lead').length,1);
  assert.equal(events('generate_lead')[0].lead_source,'consultation_form');
  assert.doesNotMatch(JSON.stringify(w.dataLayer),/Private Sample|synthetic|555-0100|unsure/);
});
test('A provider rejection gives no lead and a successful contact retry gives only one',async t=>{
  const {w,$,input,submit,events,status}=await fixture(t,{saved:true,path:'contact/index.html'});
  const f=$('#contactForm');
  for(const [key,v] of Object.entries({contactName:'Sample Visitor',contactEmail:'synthetic@example.com',contactMessage:'Private details'}))input($('#'+key),v);
  status(429);submit(f);await tick();await tick();
  assert.equal(events('inquiry_error')[0].error_type,'busy');
  assert.equal(events('generate_lead').length,0);
  status(200);submit(f);await tick();await tick();
  assert.equal(events('inquiry_start').length,1);
  assert.equal(events('generate_lead').length,1);assert.equal(events('generate_lead')[0].lead_source,'contact_form');
  assert.doesNotMatch(JSON.stringify(w.dataLayer),/synthetic|Private details|Sample Visitor/);
});
test('Search reports only an outcome and never the search text',async t=>{
  const {w,$,events,input}=await fixture(t,{saved:true,path:'blogs/index.html'});
  input($('#blogSearch'),'synthetic_reference_405');
  await new Promise(r=>setTimeout(r,950));
  assert.equal(events('guide_search')[0].result_group,'empty');
  assert.doesNotMatch(JSON.stringify(w.dataLayer),/synthetic/);
});
test('Service and guide pages retain discoverable markup and old targets',async t=>{
 const {$}=await fixture(t,{path:'services/index.html'});
 for(const id of ['main-content','services-grid','individual-tax-preparation','business-tax-preparation','tax-planning','irs-ftb-notice-support','bookkeeping','payroll','business-consulting'])assert.ok($('#'+id),id);
 const home=await fixture(t);
 const found=[...home.d.querySelectorAll('script[type="application/ld+json"]')].map(e=>JSON.parse(e.textContent)).flat();
 assert.equal(found.find(o=>o['@type']==='WebSite').publisher['@id'],root+'#organization');
});
test('CTA placements, FAQ, phone, portal, email and pricing do not count as leads',async t=>{
  const {w,$,d,events}=await fixture(t,{saved:true});
  d.addEventListener('click',e=>e.preventDefault());
  for (const [selector,name] of [['a[href^="tel:"]','click_to_call'],['a[href^="mailto:"]','click_to_email'],['a[href="/pricing/"]','pricing_click'],['.header__portal','portal_click'],['.header__cta','consultation_click']]){
    assert.ok($(selector),selector);$(selector).click();
    assert.equal(events(name).length,1,name);
  }
  assert.equal(events('consultation_click')[0].placement,'header');
  $('details.faq').open=true;
  await new Promise(r=>setTimeout(r,30));
  assert.equal(events('faq_open').length,1);
  assert.equal(events('generate_lead').length,0);
  assert.doesNotMatch(JSON.stringify(w.dataLayer),/mailto:|tel:|portal\.blooming/);
});
test('Reading milestones occur once and checklist actions do not expose selected items',async t=>{
  const {w,$,events}=await fixture(t,{saved:true,path:'blogs/rsus-stock-sales-explained.html'});
  $('.guide__main').getBoundingClientRect=()=>({height:1000,top:-300});
  for (let i=0;i<2;i++){w.dispatchEvent(new w.Event('scroll'));await new Promise(r=>setTimeout(r,60));}
  assert.deepEqual(Array.from(events('guide_progress'),e=>e.percent_read),[50,90]);
  const x=await fixture(t,{saved:true,path:'tools/document-checklist/index.html'});
  x.d.addEventListener('click',e=>e.stopImmediatePropagation(),true);
  x.$('[data-checklist-copy]').click();x.$('[data-checklist-print]').click();
  for(const n of ['checklist_copy_click','checklist_print_click'])assert.deepEqual(Object.keys(x.events(n)[0]),['page_group']);
});
test('A visitor can submit a request without being measured',async t=>{
  const {w,$,submit,input,events,requests}=await fixture(t,{path:'contact/index.html'});
  assert.equal(w.localStorage.getItem('bf_consent_v1'),null);
  for(const [key,v] of Object.entries({contactName:'Test Visitor',contactEmail:'sample@example.com',contactMessage:'Test message'}))input($('#'+key),v);
  submit($('#contactForm'));await tick();await tick();
  assert.equal(requests(),1);
  assert.equal(events('generate_lead').length,0);
  assert.equal(w.gtag,undefined);
});
test('Only consented, recognized locations start the advertising SDK',async t=>{
 const flag={analytics:true,advertising:true};
 for(const [q,allow] of [['?email=test%40example.com',false],['#sensitive_input',false],['',true],['?utm_source=google&utm_medium=cpc&utm_campaign=filing_2027',true]]){
    const {w}=await fixture(t,{q});
    w.localStorage.setItem('bf_consent_v1',JSON.stringify(flag));
    w.dispatchEvent(new w.StorageEvent('storage',{key:'bf_consent_v1'}));
    assert.equal(Boolean(w.oaiq),allow);
 }
});
