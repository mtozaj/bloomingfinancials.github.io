#!/usr/bin/env node
/* Drives the interactive parts of a build in a real browser and reports what happened. */
const { chromium } = require('playwright');
const { serve } = require('./lib');
const dir = process.argv[2];
const shots = process.argv[3] || '_shots';
const results = [];
const ok = (name, pass, detail) => results.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);

(async () => {
  const browser = await chromium.launch();
  const open = async (path, width = 1440, height = 900) => {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const problems = [];
    page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('pageerror', e => problems.push(e.message));
    await serve(page, dir, problems);
    await page.goto('http://site.test' + path, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    return { page, problems, context };
  };

  // 0. Confirm the approved artwork stays still for reduced motion.
  {
    const calm=await open('/');
    const brand=calm.page.locator('.header .brand');
    ok('brand: single line and exact SVG color', await brand.evaluate(el=>el.textContent.trim()==='Blooming Financial' && getComputedStyle(el).color==='rgb(21, 105, 181)' && getComputedStyle(el).whiteSpace==='nowrap'));
    const hero=calm.page.locator('#home canvas[data-backdrop="hero"]');
    const sample=()=>hero.evaluate(canvas=>canvas.toDataURL());
    ok('art: no visible control', await calm.page.locator('.motion-toggle').count()===0);
    const still=await sample();
    await calm.page.waitForTimeout(240);
    ok('art: reduced motion', still===await sample());
    await calm.page.emulateMedia({reducedMotion:'no-preference'});
    await calm.page.waitForTimeout(350);
    ok('art: animation without a control', still!==await sample());
    await calm.context.close();
  }

  // 1. Homepage: guided request, start to finish
  {
    const { page, problems } = await open('/');
    const form = page.locator('#consultationForm');
    ok('home: fallback selects hidden once enhanced', await form.locator('[data-intake-fallback]').isHidden());
    ok('home: first question shown', (await form.locator('#intakeQuestionTitle').textContent()) === 'Who needs assistance?');
    await form.locator('[data-intake-value="individual"]').click();
    ok('home: service question after client type', (await form.locator('#intakeQuestionTitle').textContent()).startsWith('Which service'));
    const services = await form.locator('.intake-choice').allTextContents();
    ok('home: individual sees no bookkeeping or payroll', !services.join('|').match(/Bookkeeping|Payroll|Business consulting/), services.length + ' services');
    await form.locator('[data-intake-value="tax"]').click();
    await form.locator('input[name="tax_years"]').first().check();
    await page.screenshot({ path: shots + '/flow-years.png' });
    await form.locator('.intake-primary', { hasText: 'Continue' }).click();
    ok('home: contact stage reached', await form.locator('[data-intake-contact]').isVisible());
    await form.locator('#submitBtn').click();
    ok('home: empty contact shows inline errors', await page.locator('#nameError').isVisible() && await page.locator('#emailError').isVisible() && await page.locator('#phoneError').isVisible());
    await page.screenshot({ path: shots + '/flow-errors.png' });
    await form.locator('#name').fill('Example Visitor');
    await form.locator('#email').fill('example@example.com');
    await form.locator('#phone').fill('(408) 555-0100');
    await page.screenshot({ path: shots + '/flow-contact.png' });
    await form.locator('#submitBtn').click();
    await page.locator('#thank-you').waitFor({ state: 'visible', timeout: 5000 });
    ok('home: confirmation greets by first name', (await page.locator('#thankYouHeading').textContent()) === 'Thank you, Example.');
    ok('home: preview build says nothing was sent', await page.locator('[data-intake-preview-note]').isVisible());
    await page.waitForTimeout(400);
    await page.screenshot({ path: shots + '/flow-thanks.png' });
    ok('home: no script errors', problems.length === 0, problems.join('; '));
    await page.close();
  }

  // 2. Homepage: situation explorer presets the request
  {
    const { page, problems } = await open('/');
    await page.locator('#finder-tab-payroll').click();
    ok('finder: payroll panel shown', await page.locator('#finder-payroll').isVisible() && await page.locator('#finder-personal-return').isHidden());
    await page.locator('#finder-payroll .btn').click();
    await page.waitForTimeout(300);
    const summary = await page.locator('.intake-summary-value').allTextContents();
    ok('finder: preset applied to the form', summary.join('|') === 'Business|Payroll', summary.join('|'));
    ok('finder: next question is the payroll follow-up', (await page.locator('#intakeQuestionTitle').textContent()) === 'What do you need help with?');
    ok('finder: modal opens', await page.locator('dialog[open]').isVisible());
    await page.locator('[data-close-dialog]').click();
    await page.locator('#finder-tab-notice').click();
    await page.locator('#finder-notice .btn').click();
    await page.waitForTimeout(200);
    ok('finder: service-only preset waits for client type', (await page.locator('#intakeQuestionTitle').textContent()) === 'Who needs assistance?');
    await page.locator('[data-intake-value="business"]').click();
    ok('finder: pending service used after client type', (await page.locator('.intake-summary-value').allTextContents()).join('|') === 'Business|IRS or state tax notice');
    ok('finder: no script errors', problems.length === 0, problems.join('; '));
    await page.close();
  }

  // 3. Service page preset, desktop menu, privacy dialog
  {
    const { page, problems } = await open('/services/payroll/');
    ok('payroll page: form starts at the payroll question', (await page.locator('#intakeQuestionTitle').textContent()) === 'What do you need help with?');
    await page.locator('.nav__link', { hasText: 'Services' }).hover();
    await page.waitForTimeout(250);
    ok('menu: services panel opens on hover', await page.locator('#menu-services .menu__panel').isVisible());
    await page.screenshot({ path: shots + '/menu-services.png' });
    await page.mouse.move(700, 600);
    await page.locator('.nav__link', { hasText: 'About' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    ok('menu: opens from the keyboard', await page.locator('#menu-about .menu__panel').isVisible());
    await page.keyboard.press('Tab');
    ok('menu: Tab moves into the open menu', await page.evaluate(() => document.activeElement.closest('#menu-about') !== null));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    ok('menu: Escape closes and returns focus to its button', await page.locator('#menu-about .menu__panel').isHidden() && await page.evaluate(() => document.activeElement.getAttribute('aria-controls') === 'menu-about'));
    await page.locator('footer [data-privacy-choices="dns"]').click();
    await page.waitForTimeout(200);
    ok('privacy: dialog opens', await page.locator('#privacyChoices').isVisible());
    ok('privacy: Do Not Sell link pre-selects advertising off', !(await page.locator('#privacy-pref-advertising').isChecked()));
    await page.screenshot({ path: shots + '/privacy.png' });
    await page.locator('[data-privacy-save]').click();
    ok('privacy: closes after saving', await page.locator('#privacyChoices').isHidden());
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bf_consent_v1')));
    ok('privacy: choice stored', saved && saved.advertising === false && saved.analytics === false, JSON.stringify(saved));
    ok('privacy: no trackers requested off the live domain', await page.evaluate(() => !window.gtag && !window.oaiq));
    ok('service page: no script errors', problems.length === 0, problems.join('; '));
    await page.close();
  }

  // 4. Phone: menu sheet and action bar
  {
    const { page, problems } = await open('/services/', 390, 844);
    await page.locator('[data-sheet-toggle]').click();
    ok('phone: menu opens', await page.locator('#sheet').isVisible());
    await page.locator('#sheet summary', { hasText: 'Services' }).click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: shots + '/phone-menu.png' });
    await page.keyboard.press('Escape');
    ok('phone: Escape closes the menu', await page.locator('#sheet').isHidden());
    await page.evaluate(() => window.scrollBy({top:880,behavior:'instant'}));
    await page.locator('[data-actionbar]:not(.is-away)').waitFor();
    ok('phone: action bar visible after scrolling', await page.locator('[data-actionbar]').isVisible());
    await page.locator('#consultation').scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    ok('phone: action bar steps aside at the form', await page.locator('[data-actionbar].is-away').count() === 1);
    ok('phone: no script errors', problems.length === 0, problems.join('; '));
    await page.close();
  }

  // 5. Tools
  {
    const { page, problems } = await open('/tools/tax-calendar/');
    const total = await page.locator('.cal__item').count();
    await page.locator('button[data-who="employers"]').click();
    const shown = await page.locator('.cal__item:visible').count();
    ok('calendar: employer filter narrows the list', shown > 0 && shown < total, shown + ' of ' + total);
    ok('calendar: next deadline marked', await page.locator('.cal__item.is-next').count() >= 1);
    ok('calendar: no script errors', problems.length === 0, problems.join('; '));
    await page.close();
    const c = await open('/tools/document-checklist/');
    await c.page.locator('label.pick', { hasText: 'RSUs' }).click();
    await c.page.locator('label.pick', { hasText: 'rental' }).click();
    ok('checklist: count updates', Number(await c.page.locator('[data-count]').textContent()) === await c.page.locator('.cl-group:visible li').count(), await c.page.locator('[data-count]').textContent());
    ok('checklist: chosen groups appear', await c.page.locator('[data-group="stock"]').isVisible() && await c.page.locator('[data-group="family"]').isHidden());
    await c.page.screenshot({ path: shots + '/checklist-picked.png' });
    ok('checklist: no script errors', c.problems.length === 0, c.problems.join('; '));
    await c.page.close();
  }

  // 6. Guides search, reviews filter, contact form
  {
    const g = await open('/blogs/');
    await g.page.locator('#blogSearch').fill('payroll');
    const found = await g.page.locator('.guide-card:visible').count();
    ok('guides: search filters cards', found >= 1 && found < 7, found + ' shown');
    await g.page.locator('#blogSearch').fill('zzzz');
    ok('guides: empty state shown', await g.page.locator('#noResults').isVisible());
    await g.page.close();
    const r = await open('/reviews/');
    await r.page.locator('button[data-kind="business"]').click();
    ok('reviews: business filter', (await r.page.locator('.reviews-wall .review:visible').count()) === 3);
    await r.page.close();
    const c = await open('/contact/');
    await c.page.locator('#contactSubmit').click();
    ok('contact: required fields flagged inline', await c.page.locator('#contactNameError').isVisible() && await c.page.locator('#contactMessageError').isVisible());
    await c.page.locator('#contactName').fill('Example Visitor');
    await c.page.locator('#contactEmail').fill('example@example.com');
    await c.page.locator('#contactMessage').fill('Hello');
    await c.page.locator('#contactSubmit').click();
    await c.page.locator('#contact-thank-you').waitFor({ state: 'visible', timeout: 5000 });
    ok('contact: confirmation shown, marked as preview', await c.page.locator('[data-contact-preview-note]').isVisible());
    ok('contact: no script errors', c.problems.length === 0, c.problems.join('; '));
    await c.page.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter(r => r.startsWith('FAIL')).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
