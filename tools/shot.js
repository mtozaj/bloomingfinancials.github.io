#!/usr/bin/env node
/*
 * Screenshot a built page without a web server.
 *
 *   node tools/shot.js <build dir> <url path> <out.png> [options]
 *     --w 1440 --h 900     viewport
 *     --dsf 1              device scale factor
 *     --full               full-page screenshot
 *     --sel ".hero"        screenshot one element
 *     --eval "js"          run in the page before the shot
 *     --wait 600           extra wait in ms
 *
 * Files are served from the build dir at http://site.test/. A preview page
 * written without a document wrapper is given the same bare skeleton its
 * host supplies. Google Fonts requests are answered with the local font
 * files, so screenshots show the real typefaces offline.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const [dir, urlPath, out] = args;
const opt = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i === -1 ? fallback : args[i + 1];
};
const flag = name => args.includes('--' + name);
const ROOT = path.resolve(dir);
const FONTS = path.resolve(__dirname, '..', 'src', 'assets', 'fonts');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const SKELETON_HEAD = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>';
const FONT_CSS = `
@font-face{font-family:"Cormorant Garamond";font-style:normal;font-weight:300 700;src:url(http://site.test/__fonts/cormorant-garamond-latin-wght-normal.woff2) format("woff2")}
@font-face{font-family:"Cormorant Garamond";font-style:italic;font-weight:300 700;src:url(http://site.test/__fonts/cormorant-garamond-latin-wght-italic.woff2) format("woff2")}
@font-face{font-family:"Public Sans";font-style:normal;font-weight:100 900;src:url(http://site.test/__fonts/public-sans-latin-wght-normal.woff2) format("woff2")}`;

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: Number(opt('w', 1440)), height: Number(opt('h', 900)) },
    deviceScaleFactor: Number(opt('dsf', 1)),
    reducedMotion: flag('motion') ? 'no-preference' : 'reduce',
  });
  const page = await context.newPage();
  const problems = [];
  page.on('console', m => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', e => problems.push('pageerror: ' + e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: FONT_CSS });
    if (url.hostname !== 'site.test') return route.abort();
    if (url.pathname.startsWith('/__fonts/')) {
      return route.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(path.join(FONTS, path.basename(url.pathname))) });
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) {
      problems.push('404: ' + rel);
      return route.fulfill({ status: 404, body: 'not found' });
    }
    const ext = path.extname(file);
    let body = fs.readFileSync(file);
    if (ext === '.html') {
      const text = body.toString('utf8');
      if (!/^\s*<!doctype/i.test(text)) body = SKELETON_HEAD + text + '</body></html>';
    }
    return route.fulfill({ contentType: TYPES[ext] || 'application/octet-stream', body });
  });
  await page.goto('http://site.test' + urlPath, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  // Walk the page once so lazy images load before the picture is taken.
  await page.evaluate(async () => {
    const step = window.innerHeight;
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  const script = opt('eval', '');
  if (script) await page.evaluate(script);
  await page.waitForTimeout(Number(opt('wait', 350)));
  const sel = opt('sel', '');
  if (sel) await page.locator(sel).first().screenshot({ path: out });
  else await page.screenshot({ path: out, fullPage: flag('full') });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (overflow > 0) problems.push('horizontal overflow: ' + overflow + 'px');
  console.log(out + (problems.length ? '\n  ' + problems.join('\n  ') : '  ok'));
  await browser.close();
})();
