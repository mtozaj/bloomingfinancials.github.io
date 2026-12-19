#!/usr/bin/env node
/*
 * Time travel for the tax calendar.
 *
 *   node tools/clock.js <build dir>
 *
 * Opens pages of an already built site with the browser's clock set to a
 * series of dates, some of them years ahead, and checks that every "next
 * deadline" readout and the calendar list have rolled forward on their own.
 * Nothing is rebuilt between dates: that is the point of the test.
 */
const { chromium } = require('playwright');
const { serve } = require('./lib');
const dir = process.argv[2] || 'dist';

// [the day the visitor opens the site, the next deadline they should see]
const CASES = [
  ['2026-11-14', 'November 16, 2026'],    // California C corporation extension
  ['2026-11-17', 'December 15, 2026'],
  ['2026-12-15', 'December 15, 2026'],
  ['2026-12-16', 'January 15, 2027'],
  ['2027-01-16', 'February 1, 2027'],     // January 31 is a Sunday
  ['2027-04-15', 'April 15, 2027'],       // due today still counts as next
  ['2027-04-16', 'April 30, 2027'],
  ['2027-12-20', 'January 18, 2028'],     // Saturday, then a Monday holiday
  ['2031-06-01', 'June 16, 2031'],        // June 15 is a Sunday
  ['2038-10-20', 'November 1, 2038']      // October 31 is a Sunday
];
const results = [];
const ok = (name, pass, detail) => results.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);

(async () => {
  const browser = await chromium.launch();
  for (const [day, expected] of CASES) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const at = new Date(day + 'T10:30:00').getTime();
    await context.addInitScript(`{
      const fixed = ${at};
      const Real = Date;
      class Fixed extends Real {
        constructor(...args) { if (args.length) super(...args); else super(fixed); }
        static now() { return fixed; }
      }
      window.Date = Fixed;
    }`);
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', e => problems.push(e.message));
    await serve(page, dir, problems);
    const text = sel => page.locator(sel).first().textContent().then(t => (t || '').trim());

    await page.goto('http://site.test/', { waitUntil: 'load' });
    const strip = await text('.nextup [data-next="date"]');
    const count = await text('.nextup [data-next="count"]');
    const band = (await text('.yearband__month')) + ' ' + (await text('.yearband__day'));
    const marks = await page.locator('.yearline__mark').count();
    const nextTip = await text('.yearline__mark.is-next .yearline__tip');
    ok(`${day} home strip`, strip === expected, `${strip}, ${count}`);
    ok(`${day} home year band`, expected.startsWith(band.split(' ')[0]) && expected.includes(' ' + band.split(' ')[1] + ','), `${band}; ${marks} marks on the line, flag "${nextTip}"`);

    await page.goto('http://site.test/tools/', { waitUntil: 'load' });
    ok(`${day} tools card`, (await text('.tool-card__next [data-next="date"]')) === expected);

    await page.goto('http://site.test/tools/tax-calendar/', { waitUntil: 'load' });
    const first = page.locator('.cal__item:visible').first();
    const firstDate = await first.getAttribute('data-date');
    const firstYear = await first.locator('.cal__year').textContent();
    const shown = await page.locator('.cal__item:visible').count();
    const pastShown = await page.locator('.cal__item.is-past:visible').count();
    const last = await page.locator('.cal__item:visible').last().getAttribute('data-date');
    const heading = (await text('.cal-next [data-next="month"]')) + ' ' + (await text('.cal-next [data-next="day"]'));
    const want = new Date(expected);
    const iso = want.getFullYear() + '-' + String(want.getMonth() + 1).padStart(2, '0') + '-' + String(want.getDate()).padStart(2, '0');
    ok(`${day} calendar list`, firstDate === iso && pastShown === 0 && shown >= 14, `first ${firstDate} (${firstYear.trim()}), ${shown} dates through ${last}, next box "${heading}"`);
    ok(`${day} calendar highlights the next date`, await first.evaluate(el => el.classList.contains('is-next')));

    await page.goto('http://site.test/services/payroll/', { waitUntil: 'load' });
    const payroll = await text('.nextup [data-next="date"]');
    const payrollTitle = await text('.nextup [data-next="title"]');
    ok(`${day} payroll page shows a payroll date on or after today`, new Date(payroll) >= new Date(day + 'T00:00:00') && /payroll|W-2|1099/i.test(payrollTitle), `${payroll}: ${payrollTitle}`);
    ok(`${day} no script errors`, problems.length === 0, problems.join('; '));
    await context.close();
  }
  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
