/* Homepage only: the situation explorer and the twelve-month deadline line. */
(function () {
  'use strict';

  /* ---------- Service finder ---------- */
  var finder = document.querySelector('[data-finder]');
  if (finder) {
    var tabs = Array.prototype.slice.call(finder.querySelectorAll('.finder__tab'));
    var wide = window.matchMedia('(min-width: 900px)');
    var isOpen = function (tab) { return tab.getAttribute('aria-expanded') === 'true'; };
    var show = function (target, open) {
      tabs.forEach(function (tab) {
        var on = tab === target ? open : false;
        tab.setAttribute('aria-expanded', String(on));
        document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
      });
    };
    if (!wide.matches) show(null, false);
    tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () {
        // Side by side, one answer is always showing. Stacked, a tap also closes.
        show(tab, wide.matches ? true : !isOpen(tab));
        if (!wide.matches && isOpen(tab) && tab.getBoundingClientRect().top < 76) tab.scrollIntoView({block:"start", behavior:"instant"});
      });
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        var next = tabs[(index + (e.key === 'ArrowDown' ? 1 : tabs.length - 1)) % tabs.length];
        next.focus();
        if (wide.matches) show(next, true);
      });
    });
    var onWide = function (e) { if (e.matches && !tabs.some(isOpen)) show(tabs[0], true); };
    if (wide.addEventListener) wide.addEventListener('change', onWide);
    else if (wide.addListener) wide.addListener(onWide);
  }

  /* ---------- The next twelve months of deadlines ---------- */
  var line = document.querySelector('[data-yearline]');
  var D = window.BF && window.BF.dates;
  if (line && D && D.deadlines.length) {
    var monthsEl = line.querySelector('[data-yearline-months]');
    var track = line.querySelector('[data-yearline-track]');
    var calendar = line.getAttribute('data-calendar') || '';
    var now = D.today();
    var start = new Date(now.getFullYear(), now.getMonth(), 1);
    var end = new Date(start.getFullYear(), start.getMonth() + 12, 1);
    var span = end - start;
    var pct = function (date) { return ((date - start) / span * 100).toFixed(2); };

    for (var i = 0; i < 12; i++) {
      var m = new Date(start.getFullYear(), start.getMonth() + i, 1);
      var li = document.createElement('li');
      li.textContent = D.months[m.getMonth()].slice(0, 3);
      if (i === 0) li.className = 'is-now';
      monthsEl.appendChild(li);
    }

    var byDate = {};
    D.deadlines.forEach(function (d) {
      var date = D.parseDay(d.date);
      if (date < start || date >= end) return;
      (byDate[d.date] = byDate[d.date] || []).push(d);
    });
    var dot = '<span class="yearline__dot" aria-hidden="true"></span>';
    var nextFound = false;
    // On narrow screens the marks sit too close together to be separate tap
    // targets, so they are drawn as plain markers and the button below links on.
    var linked = window.matchMedia('(min-width: 700px)').matches;
    Object.keys(byDate).sort().forEach(function (iso) {
      var date = D.parseDay(iso);
      var days = D.daysUntil(date);
      // A date that has passed is shown for context but leads nowhere.
      var link = linked && days >= 0;
      var mark = document.createElement(link ? 'a' : 'span');
      mark.className = 'yearline__mark';
      if (link) mark.href = calendar + '#d-' + iso;
      mark.style.setProperty('--x', pct(date));
      var label = D.months[date.getMonth()].slice(0, 3) + ' ' + date.getDate();
      var titles = byDate[iso].map(function (d) { return d.title; }).join('; ');
      mark.title = label + ': ' + titles;
      var tip = '';
      if (days < 0) mark.className += ' is-past';
      else if (!nextFound) {
        nextFound = true;
        mark.className += ' is-next';
        tip = '<span class="yearline__tip" aria-hidden="true">' + label + '</span>';
      }
      mark.innerHTML = tip + dot + '<span class="sr-only">' + D.longDate(date) + ': ' + titles + '</span>';
      track.appendChild(mark);
    });

    var todayMark = document.createElement('div');
    todayMark.className = 'yearline__today';
    todayMark.style.setProperty('--x', pct(now));
    todayMark.innerHTML = '<span>Today</span>';
    track.appendChild(todayMark);
    line.hidden = false;
  }
})();
