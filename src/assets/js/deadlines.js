/*
 * Works out tax deadlines from rules, so nobody has to type in next year's
 * dates. The same file runs in the visitor's browser, in the build and in the
 * tests.
 *
 * A rule names a month and a day (for example April 15). The deadline for a
 * given year is that day, moved to the next business day when it lands on a
 * weekend or a legal holiday. Legal holidays here are the federal holidays
 * plus Emancipation Day in the District of Columbia, which is what moves the
 * April deadline in some years.
 *
 * What rules cannot know: one-off postponements such as disaster relief.
 * Those go in the "overrides" list in src/data/deadlines.yaml.
 */
(function (root) {
  'use strict';

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function day(y, m, d) { return new Date(y, m - 1, d); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(date) { return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()); }
  function parse(text) {
    var p = String(text).split('-');
    return day(Number(p[0]), Number(p[1]), Number(p[2]));
  }
  function addDays(date, n) { return day(date.getFullYear(), date.getMonth() + 1, date.getDate() + n); }

  // The n-th given weekday of a month (weekday 0 = Sunday), or the last one when n is -1.
  function nthWeekday(y, m, weekday, n) {
    if (n === -1) {
      var last = day(y, m + 1, 0);
      return addDays(last, -((last.getDay() - weekday + 7) % 7));
    }
    var first = day(y, m, 1);
    return addDays(first, ((weekday - first.getDay() + 7) % 7) + (n - 1) * 7);
  }
  // A holiday on a Saturday is observed the Friday before; on a Sunday, the Monday after.
  function observed(date) {
    if (date.getDay() === 6) return addDays(date, -1);
    if (date.getDay() === 0) return addDays(date, 1);
    return date;
  }

  var holidayCache = {};
  function holidays(y) {
    if (holidayCache[y]) return holidayCache[y];
    var list = [
      observed(day(y, 1, 1)),           // New Year's Day
      observed(day(y + 1, 1, 1)),       // next New Year's Day, when observed on December 31
      nthWeekday(y, 1, 1, 3),           // Martin Luther King Jr. Day
      nthWeekday(y, 2, 1, 3),           // Washington's Birthday
      observed(day(y, 4, 16)),          // Emancipation Day (District of Columbia)
      nthWeekday(y, 5, 1, -1),          // Memorial Day
      observed(day(y, 6, 19)),          // Juneteenth
      observed(day(y, 7, 4)),           // Independence Day
      nthWeekday(y, 9, 1, 1),           // Labor Day
      nthWeekday(y, 10, 1, 2),          // Columbus Day
      observed(day(y, 11, 11)),         // Veterans Day
      nthWeekday(y, 11, 4, 4),          // Thanksgiving
      observed(day(y, 12, 25))          // Christmas
    ];
    var map = {};
    list.forEach(function (d) { map[iso(d)] = true; });
    holidayCache[y] = map;
    return map;
  }
  function isHoliday(date) { return holidays(date.getFullYear())[iso(date)] === true; }
  function isBusinessDay(date) { return date.getDay() !== 0 && date.getDay() !== 6 && !isHoliday(date); }

  // The date a deadline actually falls on, and a sentence explaining any move.
  function adjust(nominal) {
    var final = nominal;
    var holidayOnTheWay = '';
    while (!isBusinessDay(final)) {
      if (final !== nominal && final.getDay() !== 0 && final.getDay() !== 6) holidayOnTheWay = WEEKDAYS[final.getDay()];
      final = addDays(final, 1);
    }
    if (final.getTime() === nominal.getTime()) return { date: nominal, moved: false, note: '' };
    var name = MONTHS[nominal.getMonth()] + ' ' + nominal.getDate();
    var weekend = nominal.getDay() === 0 || nominal.getDay() === 6;
    var why = weekend
      ? name + ' falls on a ' + WEEKDAYS[nominal.getDay()] + ' in ' + nominal.getFullYear() + (holidayOnTheWay ? ' and ' + holidayOnTheWay + ' is a holiday' : '')
      : name + ' is a holiday in ' + nominal.getFullYear();
    return {
      date: final,
      moved: true,
      note: why + ', so the date moves to ' + WEEKDAYS[final.getDay()] + ', ' + MONTHS[final.getMonth()] + ' ' + final.getDate() + '.'
    };
  }

  function fill(text, year) {
    return String(text || '').replace(/\{year\}/g, year).replace(/\{prior\}/g, year - 1).replace(/\{next\}/g, year + 1);
  }

  // Every deadline between two dates (inclusive), in date order.
  function generate(config, from, to) {
    var overrides = {};
    (config.overrides || []).forEach(function (o) { overrides[o.rule + ':' + o.year] = o; });
    var items = [];
    for (var y = from.getFullYear() - 1; y <= to.getFullYear() + 1; y++) {
      (config.rules || []).forEach(function (rule, order) {
        var nominal = day(y, rule.month, rule.day);
        var override = overrides[rule.id + ':' + y];
        var result = override
          ? { date: parse(override.date), moved: true, note: override.note || '' }
          : adjust(nominal);
        if (result.date < from || result.date > to) return;
        var detail = fill(rule.detail, y);
        if (result.note) detail += ' ' + result.note;
        items.push({
          id: rule.id, year: y, order: order,
          date: iso(result.date), nominal: iso(nominal), moved: result.moved,
          title: fill(rule.title, y), detail: detail,
          scope: rule.scope, who: rule.who || [], service: rule.service
        });
      });
    }
    items.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order; });
    return items;
  }

  var api = { generate: generate, adjust: adjust, isBusinessDay: isBusinessDay, iso: iso, parse: parse, addDays: addDays, months: MONTHS, weekdays: WEEKDAYS };
  root.BFDeadlines = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
