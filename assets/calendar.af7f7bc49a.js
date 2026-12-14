/*
 * Tax calendar. The list is drawn here from the calendar rules and today's
 * date, so it rolls forward by itself: dates that have passed drop out, the
 * next one is highlighted, and next year's dates appear as they come into
 * range. The page also carries a built-in copy of the list for visitors
 * without scripts.
 */
(function () {
  'use strict';
  var list = document.querySelector('[data-cal]');
  var D = window.BF && window.BF.dates;
  if (!list || !D) return;
  var template = document.querySelector('[data-cal-template]');
  var info = D.calendar || {};
  var weekdays = (window.BFDeadlines && window.BFDeadlines.weekdays) || [];

  if (template && template.content && D.deadlines.length) {
    var fresh = document.createDocumentFragment();
    var last = '';
    D.deadlines.forEach(function (d) {
      var item = template.content.firstElementChild.cloneNode(true);
      var date = D.parseDay(d.date);
      if (d.date !== last) { item.id = 'd-' + d.date; last = d.date; }
      item.setAttribute('data-date', d.date);
      item.setAttribute('data-who', d.who.join(' '));
      item.querySelector('.cal__month').textContent = D.months[date.getMonth()].slice(0, 3);
      item.querySelector('.cal__day').textContent = String(date.getDate());
      item.querySelector('.cal__year').textContent = String(weekdays[date.getDay()] || '').slice(0, 3) + ', ' + date.getFullYear();
      item.querySelector('h3').textContent = d.title;
      item.querySelector('.cal__body p').textContent = d.detail;
      item.querySelector('.cal__scope').textContent = d.scope;
      var meta = item.querySelector('.cal__meta');
      d.who.forEach(function (who) {
        var chip = document.createElement('li');
        chip.textContent = (info.groups && info.groups[who]) || who;
        meta.appendChild(chip);
      });
      var link = item.querySelector('.cal__link');
      var service = info.services && info.services[d.service];
      if (service) {
        link.href = service.url;
        link.insertBefore(document.createTextNode(service.name), link.firstChild);
      } else {
        link.parentNode.removeChild(link);
      }
      fresh.appendChild(item);
    });
    list.textContent = '';
    list.appendChild(fresh);
  }

  var items = Array.prototype.slice.call(list.querySelectorAll('.cal__item'));
  var filterBar = document.querySelector('[data-cal-filters]');
  var buttons = filterBar ? Array.prototype.slice.call(filterBar.querySelectorAll('button')) : [];
  var pastBox = document.querySelector('[data-cal-past]');
  var pastLabel = document.querySelector('[data-cal-past-label]');
  var empty = document.querySelector('[data-cal-empty]');
  var who = 'all';

  var anyPast = false;
  items.forEach(function (item) {
    var date = item.getAttribute('data-date');
    var days = D.daysUntil(D.parseDay(date));
    item.classList.toggle('is-past', days < 0);
    if (days < 0) anyPast = true;
  });
  if (pastLabel) pastLabel.hidden = !anyPast;

  function apply() {
    var showPast = pastBox ? pastBox.checked : false;
    var shown = 0;
    var next = D.upcoming.filter(function (date) { return who === 'all' || date.who.indexOf(who) >= 0; })[0];
    var box = document.querySelector('.cal-next');
    if (box) {
      box.hidden = !next;
      if (next) {
        var due = D.parseDay(next.date);
        var set = function (field, value) {
          var part = box.querySelector('[data-next="' + field + '"]');
          if (part) part.textContent = value;
        };
        set('month', D.months[due.getMonth()].slice(0, 3));
        set('day', due.getDate());
        set('year', due.getFullYear());
        set('title', next.title);
        set('detail', next.detail);
        set('count', D.countdown(D.daysUntil(due)));
      }
    }
    items.forEach(function (item) {
      var groups = (item.getAttribute('data-who') || '').split(' ');
      var match = (who === 'all' || groups.indexOf(who) !== -1) && (showPast || !item.classList.contains('is-past'));
      item.hidden = !match;
      item.classList.toggle('is-next', Boolean(match && next && item.getAttribute('data-date') === next.date));
      if (match) shown++;
    });
    if (empty) empty.hidden = shown !== 0;
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      who = button.getAttribute('data-who');
      buttons.forEach(function (other) {
        var on = other === button;
        other.classList.toggle('is-on', on);
        other.setAttribute('aria-pressed', String(on));
      });
      apply();
    });
  });
  if (pastBox) pastBox.addEventListener('change', apply);
  apply();

  // Calendar reminders are generated locally. Use all-day dates to avoid timezone shifts.
  function dateStamp(day) { return day.replace(/-/g, ''); }
  function esc(value) {
    return String(value).replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
  }
  function fold(line) {
    var out = '', width = 0;
    for (var char of line) {
      var len = new TextEncoder().encode(char).length;
      if (width + len > 74) { out += '\r\n '; width = 1; }
      width += len;
      out += char;
    }
    return out;
  }
  if (window.Blob && window.URL.createObjectURL && window.TextEncoder) {
    items.forEach(function (item, i) {
      var d = D.deadlines[i];
      if (!d || item.classList.contains('is-past')) return;
      var download = document.createElement('button');
      download.type = 'button';
      download.className = 'cal-save';
      download.innerText = 'Add to calendar';
      download.setAttribute('aria-label', 'Add to calendar: ' + d.title + ', ' + d.date);
      download.addEventListener('click', function () {
        var stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
        var end = window.BFDeadlines.iso(window.BFDeadlines.addDays(D.parseDay(d.date), 1));
        var lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Blooming Financial//Calendar//EN',
          'BEGIN:VEVENT','UID:' + d.id + '-' + d.year + '@bloomingfinancials.com','DTSTAMP:' + stamp,
          'DTSTART;VALUE=DATE:' + dateStamp(d.date),'DTEND;VALUE=DATE:' + dateStamp(end),'TRANSP:TRANSPARENT',
          'SUMMARY:' + esc(d.title),'DESCRIPTION:' + esc(d.detail + ' Confirm your own due date.'),
          'URL:https://www.bloomingfinancials.com/tools/tax-calendar/','END:VEVENT','END:VCALENDAR'];
        var file = new Blob([lines.map(fold).join('\r\n') + '\r\n'], {type:'text/calendar;charset=utf-8'});
        var a = document.createElement('a');
        a.download = d.date + '-' + d.id + '.ics';
        a.href = window.URL.createObjectURL(file);
        a.click();
        setTimeout(function () { window.URL.revokeObjectURL(a.href); }, 30000);
      });
      item.querySelector('.cal__body').appendChild(download);
    });
  }

  // A link from the homepage timeline can point at a date that has passed.
  if (location.hash.indexOf('#d-') === 0) {
    var target = document.getElementById(location.hash.slice(1));
    if (target && target.hidden && pastBox) { pastBox.checked = true; apply(); }
    if (target && target.scrollIntoView) target.scrollIntoView({ block: 'start' });
  }
})();
