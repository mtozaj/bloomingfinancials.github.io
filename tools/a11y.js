#!/usr/bin/env node
/* Runs axe-core (WCAG 2.1 A and AA rules) against every page of a build. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { serve, htmlFiles } = require('./lib');
const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const dir = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  const summary = {};
  let pagesWithIssues = 0;
  const pages = htmlFiles(dir);
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    for (const p of pages) {
      const page = await context.newPage();
      await serve(page, dir, []);
      await page.goto('http://site.test' + p, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(axeSource);
      const result = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] } }));
      if (result.violations.length) pagesWithIssues++;
      for (const v of result.violations) {
        const key = v.id + ' [' + v.impact + ']';
        summary[key] = summary[key] || { help: v.help, count: 0, examples: [] };
        summary[key].count += v.nodes.length;
        if (summary[key].examples.length < 3) summary[key].examples.push(p + ' @' + width + ': ' + v.nodes[0].target.join(' ') + ' :: ' + (v.nodes[0].failureSummary || '').split('\n').slice(1, 2).join(' ').trim().slice(0, 160));
      }
      await page.close();
    }
    await context.close();
  }
  await browser.close();
  console.log(`${pages.length} pages x 2 widths audited`);
  const keys = Object.keys(summary);
  if (!keys.length) { console.log('no accessibility violations found'); return; }
  for (const k of keys) {
    console.log(`\n${k}: ${summary[k].help} (${summary[k].count} nodes)`);
    summary[k].examples.forEach(e => console.log('   ' + e));
  }
  process.exitCode = 1;
})();
