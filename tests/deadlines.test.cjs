const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const D = require('../src/assets/js/deadlines.js');

// The rules are read from the same data file the site uses (through Python,
// which the build already needs, because Node has no YAML reader built in).
const { execFileSync } = require('node:child_process');
const yamlFile = path.join(__dirname, '..', 'src', 'data', 'deadlines.yaml');
const config = JSON.parse(execFileSync('python3', ['-c',
  'import json, sys, yaml; d = yaml.safe_load(open(sys.argv[1])); print(json.dumps({"rules": d["rules"], "overrides": d.get("overrides") or []}, default=str))',
  yamlFile], { encoding: 'utf8' }));
const year = y => D.generate(config, D.parse(y + '-01-01'), D.parse(y + '-12-31'));
const dateOf = (y, id) => year(y).find(d => d.id === id).date;

// Dates the IRS actually used, so the weekend and holiday logic is checked
// against history instead of against itself.
const known = [
  ['individual-returns', 2022, '2022-04-18'],   // April 15 was Emancipation Day (observed)
  ['individual-returns', 2023, '2023-04-18'],   // Saturday, then Emancipation Day on Monday
  ['individual-returns', 2024, '2024-04-15'],
  ['individual-returns', 2025, '2025-04-15'],
  ['individual-returns', 2026, '2026-04-15'],
  ['individual-returns', 2027, '2027-04-15'],
  ['estimate-q4', 2023, '2023-01-17'],          // Sunday, then Martin Luther King Jr. Day
  ['estimate-q4', 2024, '2024-01-16'],          // January 15 was Martin Luther King Jr. Day
  ['estimate-q4', 2025, '2025-01-15'],
  ['estimate-q4', 2027, '2027-01-15'],
  ['estimate-q4', 2028, '2028-01-18'],          // Saturday, then the holiday
  ['estimate-q2', 2024, '2024-06-17'],          // Saturday
  ['estimate-q2', 2025, '2025-06-16'],          // Sunday
  ['estimate-q3', 2024, '2024-09-16'],          // Sunday
  ['passthrough-returns', 2025, '2025-03-17'],  // Saturday
  ['individual-extended', 2023, '2023-10-16'],  // Sunday
  ['w2-1099', 2025, '2025-01-31'],
  ['w2-1099', 2026, '2026-02-02'],              // Saturday
  ['w2-1099', 2027, '2027-02-01'],              // Sunday
  ['payroll-q2', 2027, '2027-08-02'],           // Saturday
  ['payroll-q3', 2027, '2027-11-01'],           // Sunday
];
for (const [id, y, expected] of known) {
  test(`${id} in ${y} falls on ${expected}`, () => assert.equal(dateOf(y, id), expected));
}

test('a moved date explains itself, an unmoved one adds nothing', () => {
  const moved = year(2028).find(d => d.id === 'estimate-q4');
  assert.match(moved.detail, /January 15 falls on a Saturday in 2028 and Monday is a holiday, so the date moves to Tuesday, January 18\./);
  const plain = year(2027).find(d => d.id === 'estimate-q4');
  assert.equal(plain.moved, false);
  assert.doesNotMatch(plain.detail, /moves to/);
  const holiday = year(2024).find(d => d.id === 'estimate-q4');
  assert.match(holiday.detail, /January 15 is a holiday in 2024, so the date moves to Tuesday, January 16\./);
});

test('titles name the right tax year', () => {
  const y = year(2030);
  assert.equal(y.find(d => d.id === 'estimate-q4').title, 'Individual estimated tax payment for 2029');
  assert.equal(y.find(d => d.id === 'individual-returns').title, 'Individual tax returns for 2029');
  assert.equal(y.find(d => d.id === 'estimate-q1').title, 'First estimated tax payment for 2030');
});

test('every year has every rule, in date order, never on a weekend or holiday', () => {
  for (let y = 2024; y <= 2045; y++) {
    const items = year(y);
    assert.equal(items.length, config.rules.length, 'year ' + y);
    for (let i = 1; i < items.length; i++) assert.ok(items[i - 1].date <= items[i].date);
    for (const item of items) assert.ok(D.isBusinessDay(D.parse(item.date)), item.id + ' ' + item.date);
  }
});

test('the next deadline rolls forward as days pass, across a year boundary', () => {
  const nextOn = day => D.generate(config, D.parse(day), D.addDays(D.parse(day), 420))[0];
  assert.equal(nextOn('2026-11-14').date, '2026-11-16');
  assert.equal(nextOn('2026-11-17').date, '2026-12-15');
  assert.equal(nextOn('2026-12-15').id, 'corporate-estimate-q4');
  assert.deepEqual(nextOn('2026-12-15').who, ['businesses']);
  assert.equal(nextOn('2026-12-16').date, '2027-01-15');
  assert.equal(nextOn('2026-12-16').title, 'Individual estimated tax payment for 2026');
  assert.equal(nextOn('2027-01-15').date, '2027-01-15', 'still shown on the day itself');
  assert.equal(nextOn('2027-01-16').date, '2027-02-01');
  assert.equal(nextOn('2027-11-02').date, '2027-11-15');
  assert.equal(nextOn('2027-11-16').date, '2027-12-15');
  assert.equal(nextOn('2027-12-16').date, '2028-01-18');
  assert.equal(dateOf(2029, 'corporate-estimate-q4'), '2029-12-17');
  assert.equal(nextOn('2031-12-20').date, '2032-01-15', 'years nobody has typed in still work');
});

test('an override replaces one date in one year and nothing else', () => {
  const withOverride = Object.assign({}, config, { overrides: [{ rule: 'individual-returns', year: 2027, date: '2027-10-15', note: 'Postponed for disaster relief.' }] });
  const items = D.generate(withOverride, D.parse('2027-01-01'), D.parse('2027-12-31'));
  const changed = items.find(d => d.id === 'individual-returns');
  assert.equal(changed.date, '2027-10-15');
  assert.match(changed.detail, /Postponed for disaster relief\./);
  assert.equal(items.find(d => d.id === 'estimate-q1').date, '2027-04-15');
  assert.equal(dateOf(2028, 'individual-returns'), '2028-04-18');
});

test('California partnership extension is separate from the federal one', () => {
  assert.equal(dateOf(2027, 'passthrough-extended'), '2027-09-15');
  assert.equal(dateOf(2027, 'ca-partnership-extended'), '2027-10-15');
  assert.equal(dateOf(2028, 'ca-partnership-extended'), '2028-10-16');
  assert.equal(dateOf(2027, 'ca-llc-fee'), '2027-06-15');
});

test('Corporate installments and the California pass-through entity tax have dates', () => {
  assert.deepEqual([1, 2, 3, 4].map(n => dateOf(2027, 'corporate-estimate-q' + n)), ['2027-04-15', '2027-06-15', '2027-09-15', '2027-12-15']);
  const prepayment = year(2027).find(d => d.id === 'ca-pte-prepayment');
  assert.equal(prepayment.date, '2027-06-15');
  assert.equal(prepayment.scope, 'California');
  assert.match(prepayment.detail, /elective tax paid for 2026/);
  // The tax planning page shows the first of these, which should stay the individual payment.
  for (const date of ['2027-04-15', '2027-06-15', '2027-09-15']) {
    assert.deepEqual(year(2027).find(d => d.date === date && d.service === 'tax-planning').who, ['individuals', 'self-employed']);
  }
});

test('Calendar-year C corporations have their own return and extension dates', () => {
  const items = year(2027).filter(d => d.service === 'business-tax-preparation');
  const cCorps = items.filter(d => d.title.includes('C corporation'));
  assert.deepEqual(cCorps.map(d => [d.date, d.scope]), [
    ['2027-04-15', 'Federal and California'],
    ['2027-10-15', 'Federal'],
    ['2027-11-15', 'California']
  ]);
  assert.ok(cCorps.every(d => d.who.includes('businesses') && d.title.includes('2026')));
  assert.match(cCorps[0].detail, /Form 1120 and California Form 100\b/);
  assert.equal(items[0].date, '2027-03-15');
  assert.equal(items[0].title, 'Partnership and S corporation returns for 2026');
});
