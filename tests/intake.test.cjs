const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

// These are the consultation-form checks from the current site, run against
// the pages this project builds, plus checks for what is new here: page
// presets, preset links, and builds whose forms only simulate a submission.
// Run `python3 build.py && python3 build.py --staging` first (npm test does).
const root = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('dist/index.html');
const script = read('src/assets/js/intake.js');
const settle = () => new Promise(resolve => setImmediate(resolve));

function setup(t, options = {}) {
  // No external resources or real requests are loaded by this harness.
  const dom = new JSDOM(options.html || html, { runScripts: 'outside-only', url: 'https://www.bloomingfinancials.com/' });
  t.after(() => dom.window.close());
  const w = dom.window;
  const d = w.document;
  const requests = [];
  const events = [];
  const scrolls = [];
  const NativeDate = w.Date;
  w.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [options.date || '2026-10-08T12:00:00Z'])); }
  };
  w.matchMedia = () => ({ matches: Boolean(options.reduced) });
  w.HTMLElement.prototype.scrollIntoView = function (value) { scrolls.push(value); };
  w.BF = {
    trackEvent: (name, params) => events.push({ type: 'event', name, params }),
    trackLead: (name, params) => {
      if (options.trackingThrows) throw new Error('Tracking unavailable');
      events.push({ type: 'lead', name, params });
    }
  };
  w.fetch = (url, init) => {
    requests.push({ url, init, fields: Object.fromEntries(init.body.entries()) });
    return options.fetch ? options.fetch(url, init) : Promise.resolve({ ok: true, status: 200 });
  };
  const form = d.getElementById('consultationForm');
  const active = () => form.querySelector('[data-intake-question]');
  const choose = value => {
    const button = active().querySelector('[data-intake-value="' + value + '"]');
    assert.ok(button, 'Choice is available: ' + value);
    button.click();
  };
  const check = value => {
    const input = active().querySelector('input[value="' + value + '"]');
    assert.ok(input, 'Checkbox is available: ' + value);
    input.click();
  };
  const years = () => { check('2025'); active().querySelector('button').click(); };
  const change = key => {
    const button = form.querySelector('[data-intake-edit="' + key + '"]');
    assert.ok(button, 'Completed answer can be changed: ' + key);
    button.click();
  };
  const fill = (key, value) => { form.elements.namedItem(key).value = value; };
  const validContact = () => { fill('name', 'Example Visitor'); fill('email', 'example@example.com'); fill('phone', '(408) 555-0100'); };
  const submit = () => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  if (options.enhance !== false) w.eval(script);
  return { w, d, form, active, choose, check, years, change, fill, validContact, submit, requests, events, scrolls };
}

test('initial view has one question, hides contact, and focuses each revealed heading', t => {
  const f = setup(t);
  assert.equal(f.active().querySelectorAll('fieldset').length, 1);
  assert.equal(f.form.querySelector('[data-intake-contact]').hidden, true);
  assert.equal(f.form.querySelector('[data-intake-fallback]').hidden, true);
  f.choose('individual');
  assert.equal(f.d.activeElement.id, 'intakeQuestionTitle');
  assert.doesNotMatch(f.active().textContent, /Bookkeeping|Payroll|Business consulting|Business tax return/);
});

const paths = [
  ['individual', 'tax', ['years']],
  ['individual', 'amend', ['years']],
  ['individual', 'planning', ['stock']],
  ['individual', 'notice', ['irs', '2_weeks']],
  ['individual', 'unsure', []],
  ['business', 'tax', ['years', 'llc']],
  ['business', 'bookkeeping', ['catchup']],
  ['business', 'payroll', ['switching']],
  ['business', 'planning', ['entity']],
  ['business', 'notice', ['edd', 'passed']],
  ['business', 'consulting', ['cash_flow']],
  ['business', 'unsure', []],
  ['both', 'tax', ['years', 's_corp']],
  ['both', 'bookkeeping', ['both']]
];
for (const [client, service, details] of paths) {
  test(client + ' / ' + service + ' reaches contact with only relevant follow-ups', async t => {
    const f = setup(t);
    f.choose(client);
    f.choose(service);
    for (const detail of details) detail === 'years' ? f.years() : f.choose(detail);
    assert.equal(f.form.querySelector('[data-intake-contact]').hidden, false);
    assert.equal(f.active().children.length, 0);
    assert.equal(f.d.activeElement.id, 'intakeContactHeading');
    f.validContact();
    f.submit();
    await settle();
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].url, 'https://formspree.io/f/xjkwzerg');
    assert.equal(f.requests[0].init.method, 'POST');
    assert.equal(f.requests[0].init.headers.Accept, 'application/json');
    assert.equal(f.d.getElementById('thank-you').hidden, false);
    if (service !== 'tax' && service !== 'amend') assert.equal(f.requests[0].fields['Tax years'], undefined);
    if (client === 'individual') assert.equal(f.requests[0].fields['Business structure'], undefined);
    if (service === 'notice') assert.match(f.requests[0].fields._subject, /^URGENT notice:/);
  });
}

test('not-sure client can request help without knowing a service', async t => {
  const f = setup(t);
  f.choose('unsure');
  f.validContact();
  f.submit();
  await settle();
  assert.equal(f.requests[0].fields.Service, undefined);
  assert.match(f.requests[0].fields._subject, /General inquiry/);
});

test('changing paths clears stale answers but preserves contact and notes', async t => {
  const f = setup(t);
  f.choose('business'); f.choose('tax'); f.years(); f.choose('s_corp');
  f.validContact(); f.fill('phone', '555-0100'); f.fill('notes', 'Please also discuss payroll.');
  f.change('client_type'); f.choose('individual'); f.choose('planning'); f.choose('moved');
  assert.equal(f.form.elements.name.value, 'Example Visitor');
  f.submit(); await settle();
  const sent = f.requests[0].fields;
  assert.equal(sent['Tax years'], undefined);
  assert.equal(sent['Business structure'], undefined);
  assert.equal(sent['Planning topic'], 'Moving between states');
  assert.equal(sent.Notes, 'Please also discuss payroll.');
  assert.equal(sent.phone, '555-0100');
  assert.doesNotMatch(sent.Summary, /S corporation|2025/);
});

test('changing only the service also removes its previous detail answers', async t => {
  const f = setup(t);
  f.choose('business'); f.choose('notice'); f.choose('edd'); f.choose('passed');
  f.change('service'); f.choose('payroll'); f.choose('setup'); f.validContact(); f.submit();
  await settle();
  const sent = f.requests[0].fields;
  assert.equal(sent['Notice agency'], undefined);
  assert.equal(sent['Notice deadline'], undefined);
  assert.doesNotMatch(sent._subject, /URGENT/);
  assert.equal(sent['Payroll needs'], 'Set up payroll');
});

test('tax years allow multiple selections, require Continue, and exclude Not sure', t => {
  const f = setup(t);
  f.choose('individual'); f.choose('tax');
  assert.equal(f.active().querySelector('button').disabled, true);
  f.check('2025'); f.check('2024');
  assert.equal(f.form.querySelector('[data-intake-contact]').hidden, true);
  f.check('unsure');
  assert.deepEqual(Array.from(f.active().querySelectorAll('input:checked'), x => x.value), ['unsure']);
  f.check('2025'); f.check('2024');
  assert.equal(f.active().querySelector('input[value="unsure"]').checked, false);
  f.active().querySelector('button').click();
  f.change('tax_years');
  assert.deepEqual(Array.from(f.active().querySelectorAll('input:checked'), x => x.value), ['2025', '2024']);
});

test('year choices roll forward without mislabeling the current filing season', t => {
  const f = setup(t, { date: '2027-01-15T12:00:00Z' });
  f.choose('individual'); f.choose('tax');
  assert.equal(f.active().querySelector('input').value, '2026');
  assert.equal(f.active().querySelector('input[value="2027"]'), null);
  assert.match(f.active().textContent, /2024 or earlier/);
});

test('required contact validation uses inline errors and requires a phone number', async t => {
  const f = setup(t);
  f.form.reportValidity = () => { throw new Error('Browser validation pop-ups must not be used'); };
  f.choose('unsure'); f.submit();
  assert.equal(f.requests.length, 0);
  assert.equal(f.d.activeElement.id, 'name');
  for (const key of ['name', 'email', 'phone']) {
    assert.equal(f.form.elements.namedItem(key).getAttribute('aria-invalid'), 'true');
    assert.equal(f.d.getElementById(key + 'Error').hidden, false);
  }
  f.fill('name', '   '); f.fill('email', 'valid@example.com'); f.submit();
  assert.equal(f.requests.length, 0);
  f.fill('name', 'Example Visitor'); f.fill('email', 'invalid'); f.submit();
  assert.equal(f.requests.length, 0);
  assert.match(f.d.getElementById('emailError').textContent, /valid email address/);
  f.fill('email', ' example@example.com ');
  f.form.elements.email.dispatchEvent(new f.w.Event('input'));
  assert.equal(f.d.getElementById('emailError').hidden, true);
  f.fill('phone', '   '); f.submit();
  assert.equal(f.requests.length, 0);
  assert.equal(f.d.activeElement.id, 'phone');
  f.fill('phone', ' (408) 555-0100 ');
  f.form.elements.phone.dispatchEvent(new f.w.Event('input'));
  assert.equal(f.d.getElementById('phoneError').hidden, true);
  assert.equal(f.form.elements.phone.hasAttribute('aria-invalid'), false);
  f.submit(); await settle();
  assert.equal(f.requests[0].fields.email, 'example@example.com');
  assert.equal(f.requests[0].fields.phone, '(408) 555-0100');
});

test('early Enter cannot bypass unanswered questions or submit a partial inquiry', t => {
  const f = setup(t);
  f.submit(); f.choose('individual'); f.submit(); f.choose('tax'); f.submit();
  assert.equal(f.requests.length, 0);
  assert.equal(f.form.querySelector('[data-intake-contact]').hidden, true);
});

for (const mode of ['http', 'rate-limit', 'network', 'timeout']) {
  test(mode + ' failure preserves the request, shows an inline error, and permits retry', async t => {
    let fail = true;
    const f = setup(t, { fetch: () => {
      if (!fail) return Promise.resolve({ ok: true, status: 200 });
      if (mode === 'network') return Promise.reject(new Error('Offline'));
      if (mode === 'timeout') return Promise.reject(Object.assign(new Error('Timed out'), { name: 'AbortError' }));
      return Promise.resolve({ ok: false, status: mode === 'rate-limit' ? 429 : 422 });
    } });
    f.choose('business'); f.choose('bookkeeping'); f.choose('ongoing'); f.validContact();
    f.fill('notes', 'Keep this note.'); f.submit(); await settle();
    assert.equal(f.d.getElementById('intakeError').hidden, false);
    assert.equal(f.d.activeElement.id, 'intakeError');
    assert.equal(f.form.elements.name.value, 'Example Visitor');
    assert.equal(f.form.elements.notes.value, 'Keep this note.');
    assert.equal(f.d.getElementById('submitBtn').disabled, false);
    assert.equal(f.events.filter(e => e.type === 'lead').length, 0);
    fail = false; f.submit(); await settle();
    assert.equal(f.requests.length, 2);
    assert.deepEqual(f.requests[0].fields, f.requests[1].fields);
    assert.equal(f.events.filter(e => e.type === 'lead').length, 1);
  });
}

test('pending request blocks duplicates and edits until the response arrives', async t => {
  let finish;
  const f = setup(t, { fetch: () => new Promise(resolve => { finish = resolve; }) });
  f.choose('unsure'); f.validContact(); f.submit(); f.submit();
  assert.equal(f.requests.length, 1);
  assert.equal(f.form.getAttribute('aria-busy'), 'true');
  assert.equal(f.form.querySelector('[data-intake-edit]').disabled, true);
  assert.equal(f.form.elements.email.disabled, true);
  finish({ ok: true, status: 200 }); await settle();
  assert.equal(f.form.hasAttribute('aria-busy'), false);
});

test('successful payload includes honeypot and notes, while analytics excludes personal data', async t => {
  const f = setup(t);
  f.choose('both'); f.choose('tax'); f.years(); f.choose('llc');
  f.validContact(); f.fill('notes', '<script>private detail</script>'); f.fill('_gotcha', 'trap');
  f.change('tax_years'); f.active().querySelector('button').click(); f.submit(); await settle();
  assert.equal(f.requests[0].fields._gotcha, 'trap');
  assert.equal(f.requests[0].fields.Notes, '<script>private detail</script>');
  assert.equal(f.events.filter(e => e.type === 'event' && e.params.step === 2).length, 1);
  assert.equal(f.events.filter(e => e.type === 'event' && e.params.step === 3).length, 1);
  const lead = f.events.find(e => e.type === 'lead');
  assert.equal(Object.keys(lead.params).length, 0, 'never send service or client type to trackers');
  assert.doesNotMatch(JSON.stringify(f.events), /example@example.com|Example Visitor|private detail|trap/);
  f.d.getElementById('intakeReset').click();
  assert.equal(f.form.elements.name.value, '');
  assert.match(f.active().textContent, /Who needs assistance/);
  assert.equal(f.form.querySelector('[data-intake-history]').children.length, 0);
});

test('tracking errors cannot turn a successful request into a form error', async t => {
  const f = setup(t, { trackingThrows: true });
  f.choose('unsure'); f.validContact(); f.submit(); await settle();
  assert.equal(f.d.getElementById('thank-you').hidden, false);
  assert.equal(f.d.getElementById('intakeError').hidden, true);
});

test('reduced-motion preference is honored when revealing questions', t => {
  const f = setup(t, { reduced: true });
  f.choose('individual');
  assert.ok(f.scrolls.length);
  assert.ok(f.scrolls.every(scroll => scroll.behavior === 'auto'));
});

test('native fallback remains a usable short POST form without JavaScript', t => {
  const f = setup(t, { enhance: false });
  assert.equal(f.form.querySelector('[data-intake-fallback]').hidden, false);
  assert.equal(f.form.querySelector('[data-intake-contact]').hidden, false);
  assert.equal(f.form.method, 'post');
  assert.equal(f.form.noValidate, false);
  assert.equal(f.form.elements.name.required, true);
  assert.equal(f.form.elements.email.required, true);
  assert.equal(f.form.elements.phone.required, true);
  assert.equal(f.form.querySelectorAll('select').length, 2);
});

// ---------------------------------------------------------------- new here

test('a service page starts the request at that service', async t => {
  const f = setup(t, { html: read('dist/services/payroll/index.html') });
  const answered = Array.from(f.form.querySelectorAll('.intake-summary-value'), node => node.textContent);
  assert.deepEqual(answered, ['Business', 'Payroll']);
  assert.match(f.active().textContent, /What do you need help with/);
  assert.equal(f.events.length, 0, 'a stage reached by a page preset is not reported as a visitor step');
  f.choose('setup'); f.validContact(); f.submit(); await settle();
  assert.equal(f.requests[0].fields['Payroll needs'], 'Set up payroll');
  assert.equal(f.requests[0].fields['Client type'], 'Business');
});

test('a service-only preset waits for the client type, then applies if it fits', t => {
  const f = setup(t, { html: read('dist/services/irs-ftb-notice-support/index.html') });
  assert.match(f.active().textContent, /Who needs assistance/);
  f.choose('individual');
  assert.match(f.active().textContent, /Who sent the notice/);
  assert.doesNotMatch(f.active().textContent, /California EDD/);
});

test('a preset can always be changed by the visitor', t => {
  const f = setup(t, { html: read('dist/services/bookkeeping/index.html') });
  f.change('client_type'); f.choose('individual');
  assert.match(f.active().textContent, /Which service would you like to discuss/);
  assert.doesNotMatch(f.active().textContent, /Bookkeeping/);
});

test('a link with a preset fills in the request and can be replaced by another', t => {
  const f = setup(t);
  const click = preset => {
    const link = f.d.createElement('a');
    link.setAttribute('data-intake-preset', JSON.stringify(preset));
    f.d.body.appendChild(link);
    link.dispatchEvent(new f.w.MouseEvent('click', { bubbles: true }));
  };
  click({ client_type: 'business', service: 'payroll' });
  assert.match(f.active().textContent, /What do you need help with/);
  click({ client_type: 'individual', service: 'tax' });
  assert.match(f.active().textContent, /Which tax year/);
  click({ client_type: 'individual', service: 'payroll' });
  assert.match(f.active().textContent, /Which service would you like to discuss/, 'a service that does not fit the client type is ignored');
});

test('the payload names the page the request came from', async t => {
  const f = setup(t);
  f.choose('unsure'); f.validContact(); f.submit(); await settle();
  assert.match(f.requests[0].fields.Page, /Blooming Financial/);
});

test('a staging build never sends a request or records a lead', async t => {
  const f = setup(t, { html: read('staging/index.html') });
  f.w.setTimeout = fn => { fn(); return 0; };
  f.choose('unsure'); f.validContact(); f.submit(); await settle(); await settle();
  assert.equal(f.requests.length, 0);
  assert.equal(f.d.getElementById('thank-you').hidden, false);
  assert.equal(f.form.closest('[data-intake-shell]').querySelector('[data-intake-preview-note]').hidden, false);
  assert.equal(f.events.filter(e => e.type === 'lead').length, 0);
});

const behindPage = read('dist/who-we-help/behind-on-taxes/index.html');
const behind = t => setup(t, { html: behindPage, date: '2026-12-13T18:00:00Z' });

for (const [client, service, details, urgent] of [
  ['individual', 'tax', ['years'], false],
  ['business', 'notice', ['edd', '2_weeks'], true],
  ['individual', 'notice', ['ftb', 'later'], false],
  ['both', 'both', ['years', 'irs', 'passed'], true],
  ['business', 'both', ['years', 'ftb', '2_weeks'], true],
  ['unsure', 'unsure', [], false],
  ['individual', 'unsure', [], false]
]) {
  test('Behind on taxes, ' + [client, service, details.at(-1)].join(' / '), async t => {
    const f = behind(t);
    f.choose(client);
    assert.equal(f.active().querySelector('legend').textContent, 'What do you need help with?');
    assert.deepEqual([...f.active().querySelectorAll('button')].map(b=>b.dataset.intakeValue), ['tax','notice','both','unsure']);
    f.choose(service);
    for (const detail of details) {
      if (detail === 'years') {
        assert.doesNotMatch(f.active().textContent, /2026|notice/i);
        f.check('2025'); f.check('2024'); f.active().querySelector('button').click();
      } else f.choose(detail);
    }
    assert.equal(f.form.querySelector('[data-intake-contact]').hidden, false);
    f.validContact(); f.submit(); await settle();
    assert.equal(f.requests.length, 1);
    const data = f.requests[0].fields;
    assert.equal(data['Tax years'], details.includes('years') ? '2025, 2024' : undefined);
    const hasNotice = ['notice','both'].includes(service);
    assert.equal(f.d.querySelector('[data-notice-call]').hidden, !hasNotice);
    assert.equal('Notice agency' in data, hasNotice);
    assert.equal('Notice deadline' in data, hasNotice);
    assert.equal(data._subject.startsWith('URGENT notice:'), urgent);
    if (service === 'both') assert.match(data.Service, /missing return and respond to a notice/i);
  });
}

test('Behind on taxes drops old notice details and urgency after a visitor changes their request', async t => {
  const f = behind(t);
  f.choose('individual'); f.choose('both'); f.years(); f.choose('irs'); f.choose('passed');
  assert.equal(f.d.querySelector('[data-notice-call]').hidden, false);
  f.change('service'); f.choose('tax');
  assert.equal(f.d.querySelector('[data-notice-call]').hidden, true);
  f.check('earlier'); f.active().querySelector('button').click();
  f.validContact(); f.submit(); await settle();
  const data = f.requests[0].fields;
  assert.equal(data['Tax years'], '2023 or earlier');
  assert.doesNotMatch(data.Summary, /notice|agency|deadline|2025/i);
  assert.doesNotMatch(data._subject, /URGENT/);
});

test('Behind on taxes drops years on switching to a notice alone and accepts unknown deadline', async t => {
  const f = behind(t);
  f.choose('individual'); f.choose('tax'); f.years();
  f.change('service'); f.choose('notice'); f.choose('unsure'); f.choose('unsure');
  f.validContact(); f.submit(); await settle();
  const data = f.requests[0].fields;
  assert.equal(data['Tax years'], undefined);
  assert.equal(data['Notice deadline'], 'Not sure');
  assert.doesNotMatch(data._subject, /URGENT/);
});
