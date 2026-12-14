/* Shared by the screenshot and QA tools: serve a build directory to a
 * Playwright page at http://site.test/ with no web server. */
const fs = require('fs');
const path = require('path');

const FONTS = path.resolve(__dirname, '..', 'src', 'assets', 'fonts');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
// What the page that hosts a preview supplies around a wrapper-less page.
const SKELETON_HEAD = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>';
const FONT_CSS = `
@font-face{font-family:"Cormorant Garamond";font-style:normal;font-weight:300 700;src:url(http://site.test/__fonts/cormorant-garamond-latin-wght-normal.woff2) format("woff2")}
@font-face{font-family:"Cormorant Garamond";font-style:italic;font-weight:300 700;src:url(http://site.test/__fonts/cormorant-garamond-latin-wght-italic.woff2) format("woff2")}
@font-face{font-family:"Public Sans";font-style:normal;font-weight:100 900;src:url(http://site.test/__fonts/public-sans-latin-wght-normal.woff2) format("woff2")}`;

async function serve(page, dir, problems) {
  const ROOT = path.resolve(dir);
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
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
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
}

function htmlFiles(dir) {
  const out = [];
  (function walk(d) {
    for (const name of fs.readdirSync(d)) {
      const full = path.join(d, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.html')) out.push('/' + path.relative(dir, full).split(path.sep).join('/'));
    }
  })(path.resolve(dir));
  return out.sort();
}

module.exports = { serve, htmlFiles };
