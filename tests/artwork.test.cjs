const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {amount}=require('../tools/share-tape.cjs');
const {htmlFiles}=require('../tools/lib');
const read=f=>fs.readFileSync(f,'utf8');
const map=JSON.parse(read('src/data/photographs.yaml'));
const png=f=>{const b=fs.readFileSync(f);return [b.readUInt32BE(16),b.readUInt32BE(20)]};
test('Header, full logo, social cards and all twelve routes',()=>{
 const pages=htmlFiles('dist');
 assert.equal(pages.length,35);
 let seen=0;
 for (const path of pages){
   const html=read('dist'+path);
   const dom=new JSDOM(html);
   const d=dom.window.document;
   const route=path.replace(/index\.html$/,'');
   assert.equal(d.querySelector('header.header .brand')?.textContent,'Blooming Financial',path);
   assert.ok(!/california-(spots|ledger)|review-mark|Taxes and books, handled online/.test(html));
   for(const file of ['favicon.svg','favicon.ico','favicon-96x96.png','apple-touch-icon.png','site.webmanifest','safari-pinned-tab.svg']){
     assert.ok(d.querySelector('link[href="/'+file+'"]'),path+' '+file)
   }
   for(const key of ['property="og:image"','name="twitter:image"'])assert.equal(d.querySelector('meta['+key+']')?.content,'https://www.bloomingfinancials.com/og-image.png');
   for(const block of d.querySelectorAll('script[type="application/ld+json"]')){
     const schema=JSON.parse(block.textContent);
     if(schema['@type']==='AccountingService')assert.equal(schema.logo,'https://www.bloomingfinancials.com/blooming-financial-logo.png');
     if(schema['@type']==='BlogPosting')assert.equal(schema.publisher.logo,'https://www.bloomingfinancials.com/blooming-financial-logo.png');
   }
   const pic=d.querySelector('.spot picture img');
   if(map[route]){
    seen++;assert.equal(pic.getAttribute('src'),map[route]+'-384.webp');
    assert.ok(pic.srcset.includes(map[route]+'-768.webp'));
    for(const n of [384,768]){
     const img=fs.readFileSync('dist'+map[route]+'-'+n+'.webp');
     assert.equal(img.subarray(8,12).toString(),'WEBP');
     assert.ok(img.length<90000);
    }
   }else assert.equal(pic,null);
   const curves=!!d.querySelector('#home > canvas.growth-lines');
   assert.equal(d.querySelectorAll('canvas').length,route==='/' ? 1 : 0);
   assert.doesNotMatch(html,/adding-tape|\/assets\/tape\./);
   assert.equal(curves,route==='/');
   assert.equal(/<script src="\/assets\/growth\./.test(html),curves);
   if(curves){
    assert.equal(d.querySelector('h1').textContent,'Your taxes and books,carefully handled.');
    assert.equal(d.querySelector('.motion-toggle'),null);
   }
   dom.window.close()
 }
 assert.equal(seen,12);
 const sheet=read('dist/assets/'+fs.readdirSync('dist/assets').find(x=>/^site\..*\.css$/.test(x)));
 assert.match(sheet,/--brand:#1569b5/i);assert.match(sheet,/\.brand\{[^}]*color:var\(--brand\)[^}]*white-space:nowrap/);
});
test('Correct pixel sizes for app icons, ICO, maskable, logo and sharing files',()=>{
 for (const width of [16,32,48,96])assert.deepEqual(png('dist/favicon-'+width+'x'+width+'.png'),[width,width]);
 assert.deepEqual(png('dist/apple-touch-icon.png'),[180,180]);
 assert.deepEqual(png('dist/blooming-financial-logo.png'),[512,512]);
 assert.deepEqual(png('dist/og-image.png'),[1200,630]);
 const ico=fs.readFileSync('dist/favicon.ico');assert.equal(ico.readUInt16LE(4),3);
 for(const [i,n] of [16,32,48].entries()){
   const a=6+16*i;assert.equal(ico[a],n);assert.equal(ico[a+1],n);
   assert.ok(ico.readUInt32LE(a+12)+ico.readUInt32LE(a+8)<=ico.length)
 }
 const manifest=JSON.parse(read('dist/site.webmanifest'));
 assert.equal(manifest.name,'Blooming Financial');
 assert.ok(manifest.icons.find(x=>x.purpose==='maskable'));
 for(const x of manifest.icons)assert.equal(png('dist'+x.src).join('x'),x.sizes);
});
test('Static link preview artwork uses signed tape arithmetic and whitespace after each total',()=>{
 for(let i=0;i<7;i++)for(let a=-20;a<180;a++){
  const base=7*a,seed=50*i;
  const list=Array.from({length:5},(_,j)=>amount(seed,base+j).cents);
  assert.ok(list.every(Number.isInteger));
  assert.deepEqual(amount(seed,base+5),{cents:list.reduce((a,b)=>a+b),total:true});
  assert.equal(amount(seed,base+6),null);
 }
});

test('Homepage uses the selected sections, quotes and labels',()=>{
 const dom=new JSDOM(read('dist/index.html'));
 const d=dom.window.document;
 const all=sel=>[...d.querySelectorAll(sel)];
 const txt=sel=>d.querySelector(sel).textContent.trim();
 assert.equal(txt('.hero__copy .eyebrow'),'California tax preparation, bookkeeping and payroll');
 assert.equal(txt('.hero__copy .lead'),'Tax preparation, bookkeeping, and payroll for individuals and small businesses. Get clear answers and a quote before we start.');
 assert.equal(txt('#consultHeading'),'Request a free consultation');
 assert.doesNotMatch(d.body.textContent,/plain[- ]english|let[’']s arrange a time/i);
 assert.match(txt('#about'),/the same tax preparer/);
 assert.equal(all('#services .finder__item').length,10);
 assert.equal(all('#how-we-work .steps--row li').length,5);
 assert.equal(txt('#how-title'),'From first call to filed return');
 assert.equal(txt('.yearband .intro__text'),'Explore federal and California deadlines for the next 12 months.');
 assert.doesNotMatch(d.body.textContent,/Every engagement follows the same path|Each guide lists its official sources|Browse all guides/i);
 assert.equal(d.querySelector('[aria-labelledby="guides-title"] .intro__text'),null);
 assert.equal(all('#about .why__item').length,6);
 assert.equal(all('#faq details.faq').length,7);
 assert.equal(txt('#faq-title'),'Frequently asked questions');
 assert.deepEqual(all('.guide-card__title a').map(a=>a.getAttribute('href')),['/blogs/rsus-stock-sales-explained.html','/blogs/2026-tax-documents-to-gather-before-filing-in-2027.html','/blogs/w4-de4-withholding-guide-california.html']);
 const reviews=JSON.parse(read('src/data/imported/home.json')).reviews;
 const names=all('#testimonials .review__name').map(el=>el.textContent);
 assert.deepEqual(names,['Mahmoud T.','Sahara T.','Evan S.']);
 assert.deepEqual(all('#testimonials blockquote p').map(p=>p.textContent),names.map(n=>'“'+reviews.find(r=>r.name===n).quote+'”'));
 assert.match(txt('style'),/\.header \.brand\{font-weight:600;/);
 dom.window.close();
});
