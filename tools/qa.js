#!/usr/bin/env node
/*
 * Automated checks over every page of a build.
 *
 *   node tools/qa.js <build dir> [--shots <dir>]
 *
 * For each page, at desktop and phone widths: console and page errors,
 * missing files, horizontal overflow, exactly one h1, and that every internal
 * link and same-page anchor points at something that exists.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { serve, htmlFiles } = require('./lib');

const dir = process.argv[2];
const shotIdx = process.argv.indexOf('--shots');
const shots = shotIdx === -1 ? null : process.argv[shotIdx + 1];
const ROOT = path.resolve(dir);

(async () => {
  const pages = htmlFiles(dir);
  const browser = await chromium.launch();
  const failures = [];
  let checkedLinks = 0;
  if (shots) fs.mkdirSync(shots, { recursive: true });

  for (const width of [1440, 390, 320, 360, 375, 414, 768, 1024, 1080, 1180, 1201, 1366]) {
    const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 900 : 844 }, reducedMotion: 'reduce' });
    for (const p of pages) {
      const page = await context.newPage();
      const problems = [];
      page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
      page.on('pageerror', e => problems.push('pageerror: ' + e.message));
      await serve(page, dir, problems);
      await page.goto('http://site.test' + p, { waitUntil: 'load' });
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight) {
          window.scrollTo(0, y);
          await new Promise(r => setTimeout(r, 40));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(120);
      const info = await page.evaluate(() => {
        const doc = document.documentElement;
        const wide = [];
        if (doc.scrollWidth > doc.clientWidth) {
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (r.right > doc.clientWidth + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed') {
              wide.push(el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0] + ' right=' + Math.round(r.right));
              if (wide.length > 4) break;
            }
          }
        }
        return {
          overflow: doc.scrollWidth - doc.clientWidth,
          wide,
          h1: document.querySelectorAll('h1').length,
          title: document.title,
          links: Array.from(document.querySelectorAll('a[href]')).map(a => a.getAttribute('href')),
          ids: Array.from(document.querySelectorAll('[id]')).map(e => e.id),
          dupIds: (() => { const seen = {}, d = []; document.querySelectorAll('[id]').forEach(e => { if (seen[e.id]) d.push(e.id); seen[e.id] = 1; }); return d; })(),
          imgs: Array.from(document.images).filter(i => !i.complete || !i.naturalWidth).map(i => i.getAttribute('src')),
        };
      });
      if (info.overflow > 0) problems.push('horizontal overflow ' + info.overflow + 'px: ' + info.wide.join(', '));
      if (info.h1 !== 1) problems.push('h1 count = ' + info.h1);
      if (!info.title) problems.push('missing title');
      if (info.dupIds.length) problems.push('duplicate ids: ' + info.dupIds.join(', '));
      if (info.imgs.length) problems.push('broken images: ' + info.imgs.join(', '));
      if (width === 1440) {
        for (const href of info.links) {
          if (/^(https?:|mailto:|tel:)/.test(href)) continue;
          checkedLinks++;
          const [file, frag] = href.split('#');
          if (!file) {
            if (frag && !info.ids.includes(frag) && !['do-not-sell', 'cookies'].includes(frag)) problems.push('missing anchor #' + frag);
            continue;
          }
          const target = file.startsWith('/') ? path.join(ROOT, file) : path.resolve(ROOT, '.' + path.posix.dirname(p), file);
          const resolved = fs.existsSync(target) && fs.statSync(target).isDirectory() ? path.join(target, 'index.html') : target;
          if (!fs.existsSync(resolved)) { problems.push('broken link ' + href); continue; }
          if (frag && !['do-not-sell'].includes(frag)) {
            const html = fs.readFileSync(resolved, 'utf8');
            if (!new RegExp('id="' + frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"').test(html)) problems.push('missing anchor ' + href);
          }
        }
        if (shots) await page.screenshot({ path: path.join(shots, (p === '/index.html' ? 'home' : p.replace(/^\//, '').replace(/\/index\.html$/, '').replace(/[\/.]/g, '_')) + '.png'), fullPage: true });
      }
      const unique = Array.from(new Set(problems));
      if (unique.length) failures.push({ page: p, width, problems: unique });
      await page.close();
    }
    await context.close();
  }
  await browser.close();
  console.log(`${pages.length} pages checked at 12 widths, ${checkedLinks} internal links followed`);
  if (!failures.length) { console.log('no problems found'); return; }
  for (const f of failures) {
    console.log(`\n${f.page} @${f.width}`);
    f.problems.slice(0, 8).forEach(x => console.log('  - ' + x));
  }
  process.exitCode = 1;
})();
