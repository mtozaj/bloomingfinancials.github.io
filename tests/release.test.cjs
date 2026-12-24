const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const legacy = require('./legacy-routes.json');
const {htmlFiles} = require('../tools/lib');
const www = 'https://www.bloomingfinancials.com';
const read = p=>fs.readFileSync(p,'utf8');
const run = (w,file)=>w.eval(read('src/assets/js/'+file+'.js'));
const route = p=>p.replace(/index\.html$/,'');
const local = p=>p.endsWith('/') ? p+'index.html' : p;

test('Site integrity, SEO, previous URL and anchor coverage, and production forms', t=>{
  const pages = htmlFiles('dist');
  const sm = new Set([...read('dist/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]));
  const anchors = new Map(), links = [], titles = new Set();
  let articles=0, forms=0;
  assert.equal(read('dist/CNAME').trim(), new URL(www).host);
  assert.ok(fs.existsSync('dist/.nojekyll'));
  assert.ok(read('dist/robots.txt').includes(www+'/sitemap.xml'));
  for(const p of pages){
    const full=www+route(p), dom=new JSDOM(read('dist'+p),{url:full}), doc=dom.window.document;
    const ids = [...doc.querySelectorAll('[id]')].map(n=>n.id);
    anchors.set(p,new Set(ids));
    assert.equal(ids.length,anchors.get(p).size,p+' duplicate ID');
    assert.equal(doc.querySelectorAll('h1').length,1,p+' heading');
    const footer = doc.querySelector('footer');
    assert.ok(footer.querySelector('nav[aria-label="Resources"] a[href="/tools/tax-calendar/"]'),p);
    assert.equal(footer.querySelectorAll('a[href^="/who-we-help/"]').length,1,p);
    assert.ok(footer.querySelector('a[href="/who-we-help/"]'),p);
    const audiences = [...doc.querySelectorAll('#menu-who a[href^="/who-we-help/"]')];
    assert.equal(audiences.length,6,p+' audience pages and hub');
    for(const a of audiences) assert.ok(doc.querySelector('#sheet a[href="'+a.getAttribute('href')+'"]'),p);
    const deadline = doc.querySelector('[data-next-service]');
    if (deadline) {
      const label = doc.getElementById(deadline.getAttribute('aria-labelledby'));
      assert.equal(label.textContent.trim(),'Due date for this service',p);
    }
    assert.ok(doc.querySelector('meta[name=description]').content,p);
    assert.ok(!titles.has(doc.title)&&doc.title.trim(),p+' title');
    titles.add(doc.title);
    if(p==='/404.html'){
      assert.equal(doc.querySelector('meta[name=robots]').content,'noindex');
    }else{
      assert.equal(doc.querySelector('link[rel=canonical]').href,full,p);
      assert.ok(sm.delete(full),'missing sitemap entry '+p);
      assert.ok(!doc.querySelector('meta[name=robots][content*=noindex]'),p);
    }
    const old = legacy[p.slice(1)];
    if(old){
      assert.equal(old.canonical,full);
      for(const id of old.anchors) assert.ok(anchors.get(p).has(id),p+'#'+id);
      const sources = new Set([...doc.links].map(n=>n.href));
      for(const a of old.extlinks)assert.ok(sources.has(a),p+' missing source '+a);
    }
    for(const block of doc.querySelectorAll('script[type="application/ld+json"]')){
      const ld=JSON.parse(block.textContent);
      assert.ok(ld['@type'] && ld['@context'],p);
      if(ld['@type']==='BlogPosting'){
        articles++;
        assert.ok(ld.datePublished&&ld.author&&ld.headline&&ld.image,p);
      }
    }
    for(const el of doc.querySelectorAll('a[href],img[src],script[src],link[href]')){
      const href=el.getAttribute('href')||el.getAttribute('src');
      const u=new URL(href,full);
      if(u.origin===www)links.push([p,local(u.pathname),u.hash.slice(1)]);
    }
    for(const img of doc.querySelectorAll('img[srcset]')){
      for(const option of img.srcset.split(','))links.push([p,option.trim().split(' ')[0],'']);
    }
    for (const f of doc.querySelectorAll('#contactForm,#consultationForm')){
      assert.equal(f.method,'post',p);
      assert.equal(f.action,'https://formspree.io/f/'+(f.id==='contactForm'?'mrbqvadb':'xjkwzerg'),p);
      assert.ok(!f.hasAttribute('data-preview'));
      forms++;
    }
    dom.window.close();
  }
  for(const p of Object.keys(legacy))assert.ok(anchors.has('/'+p),p);
  for(const [p,to,frag] of links) {
    assert.ok(fs.existsSync('dist'+to),p+' missing '+to);
    if(frag)assert.ok(anchors.get(to)?.has(decodeURIComponent(frag)),p+' missing '+to+'#'+frag);
  }
  assert.equal(sm.size,0);
  assert.equal(articles,8);
  t.diagnostic(pages.length+' pages, '+links.length+' internal references, '+forms+' production form instances, '+articles+' articles, '+Object.keys(legacy).length+' legacy URLs');
});

test('Tax preparation copy distinguishes C corporation filings and describes who e-files', t=>{
  const business = sample(t,'/services/business-tax-preparation/index.html').document;
  const personal = sample(t,'/services/individual-tax-preparation/index.html').document;
  const home = sample(t,'/index.html').document;
  const services = sample(t,'/services/index.html').document;
  for (const d of [home,services,personal,business]) {
    const step = d.querySelector('.steps .step:last-child').textContent;
    assert.match(step,/we e-file eligible returns/i);
    assert.match(step,/payment options/);
  }
  for (const d of [personal,business])
    assert.equal(d.querySelector('.tagrow__label').textContent,'Forms we work with include');
  const forms = 'C corporation returns (Form 1120 and California Form 100)';
  assert.ok(home.querySelector('#finder-business').textContent.includes(forms));
  assert.ok(services.querySelector('#business-tax-preparation').textContent.includes('C corporations'));
  assert.match(business.querySelector('[aria-labelledby="who-title"]').textContent,/C corporation owners/);
  assert.ok(business.querySelector('[aria-labelledby="inc-title"]').textContent.includes(forms));
  const tags = [...business.querySelectorAll('.tag')].map(n=>n.textContent);
  for (const form of ['Form 1120-S','California Form 100S','Form 1120','California Form 100'])
    assert.ok(tags.includes(form),form);
  const schema = [...business.querySelectorAll('script[type="application/ld+json"]')].map(n=>JSON.parse(n.textContent));
  const offers = schema.find(x=>x['@type']==='Service').hasOfferCatalog.itemListElement;
  assert.ok(offers.some(o=>o.itemOffered.name===forms));
  assert.match(business.querySelector('meta[name="description"]').content,/C corporations/);
});

test('Search results get short titles and summaries, large previews, dated pages and a statewide service area', t=>{
  // The owner chose this title, a little longer than the rest: the firm serves all of California, remotely.
  const homeTitle='California Tax Preparation, Bookkeeping & Payroll | Blooming Financial';
  const changed=new Map([...read('dist/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc><lastmod>(\d{4}-\d\d-\d\d)<\/lastmod>/g)].map(m=>[m[1],m[2]]));
  const schemas=d=>[...d.querySelectorAll('script[type="application/ld+json"]')].map(n=>JSON.parse(n.textContent));
  for(const p of htmlFiles('dist').filter(x=>x!=='/404.html')){
    const d=sample(t,p).document;
    const summary=d.querySelector('meta[name=description]').content;
    if(p==='/index.html') assert.equal(d.title,homeTitle);
    else assert.ok(d.title.length<=67,p+' title is '+d.title.length+' characters');
    assert.ok(summary.length>=100&&summary.length<=160,p+' summary is '+summary.length+' characters');
    assert.equal(d.querySelector('meta[name=robots]').content,'max-image-preview:large',p);
    assert.ok(changed.has(www+route(p)),p+' has no date in src/data/page_dates.yaml');
    const article=schemas(d).find(x=>x['@type']==='BlogPosting');
    if(article){
      const shown=[...d.querySelectorAll('.guide__dates time')].map(n=>n.dateTime);
      assert.equal(article.dateModified,shown.sort().pop()||article.datePublished,p+' shows a different update date than its schema');
      assert.ok(changed.get(www+route(p))>=article.dateModified,p+' changed after its date in src/data/page_dates.yaml');
    }
  }
  const firm=schemas(sample(t,'/index.html').document).find(x=>x['@type']==='AccountingService');
  assert.deepEqual(firm.areaServed,{'@type':'State',name:'California'});
});

test('Form names stay on one line and copy uses typographic apostrophes', t=>{
  const formName=/\b(?:W-[23479]|I-9|K-1|1-A|1099-(?:NEC|B|K)|1120-S|(?:Form|Schedule|DE|FTB) \d|[Ee]-fil(?:e|ing)\b|[CS] corp)/;
  for(const p of htmlFiles('dist')){
    const main=sample(t,p).document.querySelector('main');
    main.querySelectorAll('.nowrap,script,style,svg,button,option,textarea').forEach(n=>n.remove());
    assert.doesNotMatch(main.textContent,formName,p+' can split a form name across two lines');
    if(/^\/(?:privacy|terms)\//.test(p)) continue;
    main.querySelectorAll('blockquote').forEach(n=>n.remove());
    assert.doesNotMatch(main.textContent,/\w'\w/,p);
  }
});

test('All staging pages are noindex, without live form destinations or domain files',()=>{
  assert.ok(!fs.existsSync('staging/CNAME'));
  assert.match(read('staging/robots.txt'),/Disallow: \//);
  for(const p of htmlFiles('staging')){
    const html=read('staging'+p);
    assert.match(html, /name="robots" content="noindex"/);
    assert.ok(!html.includes('https://formspree.io/f/'),p);
    assert.match(html,/class="page" data-env="preview"/);
    for(const [f] of html.matchAll(/<form [^>]*id="(?:consultationForm|contactForm)"[^>]*>/g))assert.match(f,/data-preview method="dialog"/);
  }
});

function sample(t, file, mode='dist', site=www) {
  const dom = new JSDOM(read(mode+file),{runScripts:'outside-only',url:site+route(file)});
  t.after(()=>dom.window.close());
  const w=dom.window;
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.matchMedia=()=>({matches:false,addEventListener(){}});
  return w;
}

test('Analytics and advertising require independent choices, respect GPC and exclude preview',t=>{
  const params={analytics:true,advertising:true};
  for (const [mode,site,settings,gpc,ga,ads] of [
    ['dist',www,null,false,false,false],
    ['dist',www,{analytics:true},false,true,false],
    ['dist',www,{advertising:true},false,false,true],
    ['dist',www,params,false,true,true],
    ['dist',www,params,true,true,false],
    ['dist','https://portal.bloomingfinancials.com',params,false,false,false],
    ['staging',www,params,false,false,false],
    ['dist','http://localhost:4173',params,false,false,false]
  ]){
    const w=sample(t,'/index.html',mode,site);
    if(settings)w.localStorage.setItem('bf_consent_v1',JSON.stringify(settings));
    Object.defineProperty(w.navigator,'globalPrivacyControl',{value:gpc});
    run(w,'consent');
    assert.equal(!!w.gtag,ga);
    assert.equal(!!w.oaiq,ads);
    w.BF.trackLead('contact_form',{services:'private test field'});
    assert.ok(!JSON.stringify(w.dataLayer||[]).includes('private test field'));
    assert.ok(!JSON.stringify(w.oaiq?.q||[]).includes('private test field'));
    if(ads)assert.equal(w.oaiq.q[1][1],'lead_created');
    if(ga)assert.equal(w.dataLayer.at(-1)[1],'generate_lead');
  }
});

test('Calendar filters change the next date and create locally generated all-day events',async t=>{
  const w=sample(t,'/tools/tax-calendar/index.html'), d=w.document;
  let file,download;
  w.TextEncoder=TextEncoder;
  w.Blob=Blob;
  w.URL.createObjectURL=b=>{file=b;return 'blob:example'};
  w.HTMLAnchorElement.prototype.click=function(){download=this.download};
  for(const file of ['deadlines','site','calendar'])run(w,file);
  d.querySelector('[data-cal-filters] button[data-who="employers"]').click();
  const upcoming=[...d.querySelectorAll('.cal__item:not([hidden])')];
  assert.ok(upcoming.length && upcoming.every(li=>li.dataset.who.includes('employers')));
  assert.equal(d.querySelector('.cal-next h2').textContent,upcoming[0].querySelector('h3').textContent);
  const first=upcoming[0], date=first.dataset.date;
  first.querySelector('.cal-save').click();
  const raw=await file.text(), ics=raw.replace(/\r\n /g,'');
  const end=w.BFDeadlines.iso(w.BFDeadlines.addDays(w.BFDeadlines.parse(date),1));
  assert.ok(download.startsWith(date)&&download.endsWith('.ics'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:'+date.replaceAll('-','')));
  assert.ok(ics.includes('DTEND;VALUE=DATE:'+end.replaceAll('-','')));
  assert.ok(ics.includes(first.querySelector('h3').textContent));
  assert.ok(raw.split('\r\n').every(s=>Buffer.byteLength(s)<=75));
});

test('Checklist totals follow selections and completion, and copy includes only active groups',async t=>{
  const w=sample(t,'/tools/document-checklist/index.html'), d=w.document;
  let copied;
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async value=>{copied=value;}}});
  run(w,'checklist');
  for(const id of ['pick-business','pick-rental','doc-everyone-1','pick-business'])d.getElementById(id).click();
  d.querySelector('[data-checklist-copy]').click();
  assert.equal(Number(d.querySelector('[data-count]').textContent),d.querySelectorAll('.cl-group:not([hidden]) li').length-1);
  assert.match(copied,/\[x\] Government-issued/);
  assert.match(copied,/Rental property/);
  assert.doesNotMatch(copied,/Owner contributions/);
  assert.equal(w.localStorage.length,0);
});

test('Contact data survives an unavailable processor, then success records a single lead',async t=>{
  const w=sample(t,'/contact/index.html'),d=w.document;
  let requests=0,leads=0;
  w.BF={trackLead:()=>{leads++}};
  w.fetch=async (dest,init)=>{
    assert.equal(dest,'https://formspree.io/f/mrbqvadb');
    assert.equal(init.method,'POST');
    requests++;
    return {ok:requests>1,status:requests>1?200:429};
  };
  run(w,'contact');
  const click=()=>d.getElementById('contactSubmit').click();
  click();
  assert.equal(requests,0);
  for(const [id,value] of Object.entries({contactName:'Test Visitor',contactEmail:'test@example.com',contactMessage:'Sample message'}))d.getElementById(id).value=value;
  click();click();
  await new Promise(setImmediate);
  assert.equal(requests,1);assert.equal(leads,0);
  assert.equal(d.querySelector('#contactMessage').value,'Sample message');
  assert.ok(!d.getElementById('contactError').hidden);
  click();
  await new Promise(setImmediate);
  assert.equal(leads,1);
  assert.ok(!d.getElementById('contact-thank-you').hidden);
});

test('Guides search finds form variants, topics and acronyms, respecting category and reset', t => {
  const w=sample(t,'/blogs/index.html'), d=w.document;
  run(w,'guides');
  const input=d.querySelector('#blogSearch');
  function search(query){
    input.value=query;
    input.dispatchEvent(new w.Event('input', {bubbles:true}));
    return [...d.querySelectorAll('#postGrid article:not([hidden]) .guide-card__title a')].map(el=>el.getAttribute('href').split('/').pop());
  }
  const entries=search('');
  assert.equal(entries.length,8);
  assert.equal(entries[0], 'rsus-stock-sales-explained.html');
  for (const [name,queries] of [
    ['w4-de4-withholding-guide-california', ['w4','W-4','W 4','form W4','DE4','de-4','DE 4','W4 / DE4','multiple jobs']],
    ['startup-tax-deductions',['home office','home-office','R&D credit','form 6765']],
    ['rsus-stock-sales-explained',['wash sale','wash-sales','form 8949','Schedule D','sell-to-cover']],
    ['top-tax-credits-california-families',['CalEITC','childcare','YCTC','1098-T']],
    ['payroll-compliance-checklist-california',['new hires','I-9','DE 9C','W9']]
  ]) for (const q of queries) assert.deepEqual(search(q),[name+'.html'],q);
  const checklist='2026-tax-documents-to-gather-before-filing-in-2027.html';
  for(const term of ['1099-NEC','1099 NEC','1099nec','Form 1099‑NEC'])
    assert.deepEqual(search(term).sort(),[checklist,'payroll-compliance-checklist-california.html'],term);
  assert.deepEqual(search('1099b').sort(),[checklist,'rsus-stock-sales-explained.html']);
  for(const term of ['2027','tax documents','IP PIN','1098-VLI','1098 VLI','1099da','1099-DA','1099 K'])
    assert.deepEqual(search(term),[checklist],term);
  assert.deepEqual(search('child tax credit').sort(),['2025-tax-law-changes.html','top-tax-credits-california-families.html']);
  assert.deepEqual(search('not-a-real-guide'),[]);
  assert.equal(d.querySelector('#noResults').hidden,false);
  d.querySelector('#blogFilters [data-cat=business]').click();
  assert.deepEqual(search('W4'),[]);
  assert.equal(search('1099 NEC').length,2);
  assert.deepEqual(search('2027'),[checklist]);
  d.querySelector('#blogFilters [data-cat=individual]').click();
  assert.equal(search('W4').length,1);
  assert.deepEqual(search('1099-NEC'),[checklist]);
  d.querySelector('#blogFilters [data-cat=all]').click();
  assert.deepEqual(search(''), entries);
  assert.equal(d.querySelector('#noResults').hidden,true);
  assert.equal(d.querySelector('#postGrid').classList.contains('is-filtered'),false);
});

test('Calendar scope stays visible as the filter moves between corporate and individual payments', t=>{
  const w=sample(t,'/tools/tax-calendar/index.html'), d=w.document, Base=w.Date;
  w.Date=class extends Base {constructor(...args) {super(...(args.length?args:[2026,11,13,12]));}};
  for(const file of ['deadlines','site','calendar'])run(w,file);
  const title=()=>d.querySelector('.cal-next h2').textContent;
  const next=()=>d.querySelector('.cal__item.is-next').dataset.date;
  for(const who of ['all','individuals','businesses','self-employed','all']){
    d.querySelector('[data-cal-filters] button[data-who="'+who+'"]').click();
    const corporate=['businesses','all'].includes(who);
    assert.equal(next(),corporate?'2026-12-15':'2027-01-15');
    assert.equal(title(),corporate?'Fourth estimated tax installment for calendar-year corporations that owe a payment':'Individual estimated tax payment for 2026');
    assert.match(d.querySelector('.cal-next .eyebrow').textContent,/Next date on our calendar/);
  }
});

test('Form names stay on one line after the calendar is redrawn in the browser', t=>{
  const w=sample(t,'/tools/tax-calendar/index.html'), d=w.document;
  for(const file of ['deadlines','site','calendar'])run(w,file);
  const item=[...d.querySelectorAll('.cal__item')].find(x=>x.querySelector('h3').textContent.startsWith('W-2 and 1099-NEC forms'));
  assert.deepEqual([...item.querySelectorAll('h3 .nowrap')].map(n=>n.textContent),['W-2','1099-NEC']);
});

test('Dated article, curated reading and topic links remain available', t=>{
  const first='/blogs/rsus-stock-sales-explained.html';
  for(const file of ['/index.html','/tools/index.html','/blogs/index.html']){
    const d=sample(t,file).document;
    assert.equal(d.querySelector('.guide-card__title a').getAttribute('href'),first);
    assert.equal(d.querySelectorAll('.guide-card__title a')[1].getAttribute('href'), '/blogs/2026-tax-documents-to-gather-before-filing-in-2027.html');
    if(file==='/blogs/index.html') assert.ok(d.querySelector('.guide-card__title a[href="/blogs/2025-tax-law-changes.html"]'));
  }
  const book=sample(t,'/services/bookkeeping/index.html').document;
  assert.deepEqual([...book.querySelectorAll('.guide-mini')].map(a=>a.getAttribute('href')),['/blogs/startup-tax-deductions.html','/blogs/payroll-compliance-checklist-california.html']);
  const cards=new Set();
  for(const file of htmlFiles('dist').filter(x=>x.startsWith('/blogs/')&&!x.endsWith('index.html'))){
    const d=sample(t,file).document;
    const links=[...d.querySelectorAll('.guide-card__title a')].map(x=>x.getAttribute('href'));
    assert.equal(links.includes(file),false);
    assert.ok(links.length>0 && links.length<=3 && new Set(links).size===links.length);
    cards.add(links.join(','));
  }
  assert.equal(cards.size,8);
  for (const [key,url] of [
    ['rsus-stock-sales-explained','/who-we-help/tech-employees-rsus/'],
    ['startup-tax-deductions','/who-we-help/new-businesses/'],
    ['top-tax-credits-california-families','/tools/document-checklist/']
  ]) assert.ok(sample(t,'/blogs/'+key+'.html').document.querySelector('article .guide__main a[href="'+url+'"]'));
  for (const [key,url] of [
    ['individual-tax-preparation','/who-we-help/tech-employees-rsus/'],
    ['business-tax-preparation','/who-we-help/small-business-owners/'],
    ['tax-planning','/who-we-help/self-employed/'],
    ['irs-ftb-notice-support','/who-we-help/behind-on-taxes/']
  ]) assert.ok(sample(t,'/services/'+key+'/index.html').document.querySelector('[aria-labelledby="who-title"] a[href="'+url+'"]'),key);
});

test('The 2026 filing guide has seven topics, secure sharing, 12 official sources and an open intake', t=>{
  const file='/blogs/2026-tax-documents-to-gather-before-filing-in-2027.html';
  const d=sample(t,file).document;
  assert.equal(d.querySelector('h1').textContent,'2026 tax documents to gather before filing in 2027');
  assert.equal(d.querySelectorAll('.toc a').length,9);
  for (const a of d.querySelectorAll('.toc a')) assert.ok(d.querySelector(a.hash+' h2'));
  assert.equal(d.querySelectorAll('#sources a').length,12);
  for(const a of d.querySelectorAll('#sources a')) assert.ok(['www.irs.gov','www.ftb.ca.gov','www.coveredca.com'].includes(a.hostname));
  assert.equal(d.querySelector('#consultationForm').dataset.presetClient,'');
  assert.ok(d.querySelector('#sharing a[href="/tools/document-checklist/"]'));
  assert.match(d.querySelector('#sharing').textContent,/secure client portal/);
  assert.equal(d.querySelector('.guide__reviewed'),null);
  assert.ok(d.querySelector('#sources time'));
});
