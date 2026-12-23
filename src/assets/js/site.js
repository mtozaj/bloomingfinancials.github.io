/*
 * Shared behaviour for every page: desktop menus, the phone menu, the phone
 * action bar, the "next deadline" readout, copy buttons, and phone and email
 * click tracking. Page-specific scripts live in their own files.
 */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  function all(sel, scope) { return Array.prototype.slice.call((scope || doc).querySelectorAll(sel)); }

  // Marks the page as scripted. Without it the menus fall back to opening on
  // keyboard focus, so they stay reachable when JavaScript is unavailable.
  var pageEl = doc.querySelector('.page');
  if (pageEl) pageEl.classList.add('js');

  /* ---------- Desktop menus: hover opens them in CSS. A click, Enter or
     Space toggles them, Escape closes them, aria-expanded follows. ---------- */
  var menus = all('[data-menu]');
  function setMenu(item, open) {
    item.classList.toggle('is-open', open);
    var button = item.querySelector('button[aria-controls]');
    if (button) button.setAttribute('aria-expanded', String(open));
  }
  menus.forEach(function (item) {
    var button = item.querySelector('button[aria-controls]');
    if (!button) return;
    var pinned = false;
    button.addEventListener('click', function () {
      var open = !item.classList.contains('is-open') || !pinned;
      pinned = open;
      menus.forEach(function (other) { setMenu(other, false); });
      setMenu(item, open);
    });
    item.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      pinned = false;
      menus.forEach(function (other) { setMenu(other, other === item); });
    });
    item.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'mouse' && !item.contains(doc.activeElement)) setMenu(item, false);
    });
    item.addEventListener('focusout', function (e) {
      if (!item.contains(e.relatedTarget)) setMenu(item, false);
    });
  });
  doc.addEventListener('click', function (e) {
    menus.forEach(function (item) { if (!item.contains(e.target)) setMenu(item, false); });
  });

  /* ---------- Phone menu ---------- */
  var header = doc.querySelector('[data-header]');
  var toggle = doc.querySelector('[data-sheet-toggle]');
  var sheet = doc.getElementById('sheet');
  var pageTop = 0;
  function setSheet(open) {
    if (!toggle || !sheet || open === !sheet.hidden) return;
    // Pin the page even with Safari's address bar collapsed. Save its position
    // before fixing the body, and restore it before a link or dialog takes over.
    if (open) pageTop = Math.max(0, window.scrollY);
    root.classList.toggle('menu-open', open);
    sheet.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    all('.skip, main, .footer, .actionbar').forEach(function (node) { node.inert = open; });
    if (open) {
      sheet.scrollTop = 0;
      sheet.querySelector('summary').focus({preventScroll:true});
    } else {
      all('details[open]', sheet).forEach(function (d) { d.open = false; });
      window.scrollTo({top:pageTop, behavior:'instant'});
    }
  }
  if (header && toggle && sheet) {
    toggle.addEventListener('click', function () { setSheet(sheet.hidden); });
    header.addEventListener('click', function (e) {
      if (!sheet.hidden && e.target.closest && e.target.closest('a')) setSheet(false);
    });
    var wide = window.matchMedia('(min-width: 1024px)');
    var onWide = function (e) { if (e.matches) setSheet(false); };
    if (wide.addEventListener) wide.addEventListener('change', onWide);
    else if (wide.addListener) wide.addListener(onWide);
  }
  doc.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    menus.forEach(function (item) {
      if (!item.classList.contains('is-open')) return;
      var button = item.querySelector('button[aria-controls]');
      if (button && item.contains(doc.activeElement)) button.focus();
      setMenu(item, false);
    });
    if (sheet && !sheet.hidden) { setSheet(false); toggle.focus({preventScroll:true}); }
  });

  // Keep keyboard users within the open menu.
  doc.addEventListener('keydown', function (e) {
    if (!sheet || sheet.hidden || e.key !== 'Tab') return;
    var first = header.querySelector('.brand');
    var last = sheet.querySelector('.sheet__portal');
    if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  /* ---------- Header hairline once the page has scrolled ---------- */
  if (header) {
    var onScroll = function () { header.classList.toggle('is-scrolled', window.scrollY > 8); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ---------- Phone action bar steps aside while the request form is on screen ---------- */
  var bar = doc.querySelector('[data-actionbar]');
  var formShell = doc.querySelector('[data-intake-shell], #contactFormContainer');
  if (bar && formShell && 'IntersectionObserver' in window) {
    var onScreen = new Set();
    var visibility = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) onScreen.add(entry.target);
        else onScreen.delete(entry.target);
      });
      bar.classList.toggle('is-away', onScreen.size > 0);
    });
    visibility.observe(formShell);
    all('[data-start], .phero__actions, #contact-thank-you').forEach(function (node) { visibility.observe(node); });
  }

  // Retain the inline form and its answers. Deep links and visitors without
  // dialog support can still use the ordinary consultation anchor.
  var dialog = doc.querySelector('.request-dialog');
  if (formShell && dialog && dialog.showModal && !doc.querySelector('.chero')) {
    var slot = doc.createElement('div');
    slot.className = 'dialog-placeholder';
    var opener;
    var reopenSpot;
    doc.addEventListener('click', function (e) {
      var action = e.target.closest && e.target.closest('a[href="#consultation"]');
      if (!action || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || dialog.open) return;
      e.preventDefault();
      opener = action.closest('.sheet') ? toggle : action;
      if (action.closest('[data-menu]')) opener = action.closest('[data-menu]').querySelector('button');
      menus.forEach(function (other) { setMenu(other, false); });
      reopenSpot = window.scrollY;
      slot.style.height = formShell.offsetHeight + 'px';
      formShell.replaceWith(slot);
      dialog.querySelector('[data-dialog-content]').appendChild(formShell);
      dialog.showModal();
      dialog.scrollTop = 0;
      dialog.querySelector('[data-close-dialog]').focus({preventScroll:true});
      if (window.BF && window.BF.trackEvent) window.BF.trackEvent('consultation_open');
    });
    dialog.querySelector('[data-close-dialog]').addEventListener('click', function () { dialog.close(); });
    dialog.addEventListener('click', function (e) {
      if (e.target !== dialog) return;
      var box = dialog.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close();
    });
    dialog.addEventListener('close', function () {
      slot.replaceWith(formShell);
      if (opener) opener.focus({preventScroll:true});
      window.scrollTo({top:reopenSpot,behavior:'instant'});
    });
  }

  /* ---------- Deadlines. The page carries the calendar rules; the dates
     are worked out here from today's date on every load, so "next deadline"
     is always current without rebuilding the site. ---------- */
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function parseDay(iso) {
    var p = iso.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function today() {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  function daysUntil(date) { return Math.round((date - today()) / 86400000); }
  function longDate(date) { return MONTHS[date.getMonth()] + ' ' + date.getDate() + ', ' + date.getFullYear(); }
  function countdown(days) {
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    if (days < 14) return 'In ' + days + ' days';
    if (days < 70) return 'In ' + Math.round(days / 7) + ' weeks';
    return 'In about ' + Math.round(days / 30.4) + ' months';
  }
  var dataEl = doc.getElementById('deadline-data');
  var calendar = null;
  var deadlines = [];
  if (dataEl && window.BFDeadlines) {
    try { calendar = JSON.parse(dataEl.textContent); } catch (e) { calendar = null; }
  }
  if (calendar) {
    var now = today();
    // From a few months back (for "show past dates") to thirteen months ahead.
    // The extra month means every yearly deadline always has its next date in
    // view, even when a weekend or holiday pushes it a few days later.
    deadlines = window.BFDeadlines.generate(calendar,
      new Date(now.getFullYear(), now.getMonth() - 4, 1),
      new Date(now.getFullYear(), now.getMonth() + 13, now.getDate()));
  }
  var upcoming = deadlines.filter(function (d) { return daysUntil(parseDay(d.date)) >= 0; });
  // Names such as "1099-NEC" and "S corporation" stay on one line. The pattern
  // comes from build.py, which does the same for the rest of the page.
  var keep = calendar && calendar.keep ? new RegExp('(' + calendar.keep + ')') : null;
  function write(el, text) {
    el.textContent = '';
    (keep ? text.split(keep) : [text]).forEach(function (part, i) {
      var node = doc.createElement('span');
      node.className = 'nowrap';
      node.textContent = part;
      el.appendChild(i % 2 ? node : doc.createTextNode(part));
    });
  }
  all('[data-next-deadline]').forEach(function (box) {
    // A box can follow one service (the Payroll page shows the next payroll date).
    var service = box.getAttribute('data-next-service');
    var next = upcoming.filter(function (d) { return !service || d.service === service; })[0];
    if (!next) return;   // the page keeps the date it was built with
    var nextDate = parseDay(next.date);
    var set = function (name, value) {
      var el = box.querySelector('[data-next="' + name + '"]');
      if (el) write(el, value);
    };
    set('date', longDate(nextDate));
    set('month', MONTHS[nextDate.getMonth()].slice(0, 3));
    set('day', String(nextDate.getDate()));
    set('title', next.title);
    set('detail', next.detail);
    set('count', countdown(daysUntil(nextDate)));
  });
  window.BF = window.BF || {};
  window.BF.dates = { write: write, parseDay: parseDay, today: today, daysUntil: daysUntil, longDate: longDate, countdown: countdown, months: MONTHS, deadlines: deadlines, upcoming: upcoming, calendar: calendar };

  /* ---------- Copy buttons ---------- */
  doc.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest('[data-copy]');
    if (!button) return;
    var text = button.getAttribute('data-copy');
    var done = function () {
      var label = button.querySelector('[data-copy-label]') || button;
      var before = label.textContent;
      label.textContent = 'Copied';
      window.setTimeout(function () { label.textContent = before; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(failed);
    } else failed();
    function failed() {
      var label = button.querySelector('[data-copy-label]') || button;
      label.textContent = 'Select email to copy';
      window.setTimeout(function () { label.textContent = 'Copy'; }, 2000);
    }
  });

  /* ---------- Taps on phone and email links, reported to Analytics when allowed ---------- */
  doc.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a[href^="tel:"], a[href^="mailto:"]');
    if (link && window.BF && window.BF.trackEvent) {
      window.BF.trackEvent(link.protocol === 'tel:' ? 'click_to_call' : 'click_to_email');
    }
  });
})();
