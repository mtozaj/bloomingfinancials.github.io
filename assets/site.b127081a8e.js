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

/*
 * Privacy choices and consent-aware tracking, shared by every page.
 *
 * Google Analytics and the OpenAI (ChatGPT) Ads pixel load only when
 * the visitor has opted into the corresponding category in the
 * Privacy & Cookie Preferences dialog. A Global Privacy Control signal from
 * the browser turns advertising off automatically. The choice is stored in
 * localStorage under bf_consent_v1, the same key as before, so choices made
 * on the current site carry over.
 *
 * New in this version: trackers load only on the live domain, so previews,
 * staging copies and local builds never send traffic to Analytics.
 *
 * The dialog opens from any element with [data-privacy-choices]; the value
 * "dns" jumps to the Do Not Sell or Share section. A #do-not-sell URL hash
 * opens it too, and [data-privacy-reset] clears the saved choice.
 *
 * Pages report conversions through BF.trackLead(source) and other events
 * through BF.trackEvent(name), which only reach the services the visitor
 * allows. Never paste Google Analytics or pixel snippets into a page.
 */
(function () {
  'use strict';

  var GA_ID = 'G-RVPQPZB973';
  var OPENAI_PIXEL_ID = '2Hz8qV4vcyHVdviX5VJhAH';
  var STORAGE_KEY = 'bf_consent_v1';
  var LIVE = location.protocol === 'https:' &&
    ['www.bloomingfinancials.com', 'bloomingfinancials.com'].indexOf(location.hostname) !== -1 &&
    !!document.querySelector('.page[data-env="live"]') &&
    !!document.querySelector('link[rel="canonical"]') &&
    !document.querySelector('meta[name="robots"][content*="noindex"]');
  var gpc = navigator.globalPrivacyControl === true;
  var chosenThisPage = null; // used when localStorage is unavailable

  function readSaved() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return saved && typeof saved === 'object' ? saved : null;
    } catch (e) {
      return null;
    }
  }

  // No default permission. Require a separate affirmative choice for each switch.
  function prefs() {
    var saved = chosenThisPage || readSaved() || {};
    var analytics = saved.analytics === true;
    var advertising = saved.advertising === true;
    return { analytics: analytics, advertising: advertising && !gpc };
  }

  function save(choice) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        analytics: choice.analytics,
        advertising: choice.advertising,
        ts: new Date().toISOString()
      }));
      chosenThisPage = null;
    } catch (e) {
      chosenThisPage = choice; // storage blocked: the choice still applies to this page
    }
  }

  function loadScript(src) {
    var s = document.createElement('script');
    s.async = true;
    s.src = src;
    document.head.appendChild(s);
  }

  // Opting out also removes the Analytics cookies already set on this domain.
  function clearAnalyticsCookies() {
    try {
      document.cookie.split(';').forEach(function (pair) {
        var name = pair.split('=')[0].trim();
        if (name !== '_ga' && name.indexOf('_ga_') !== 0) return;
        var host = location.hostname.replace(/^www\./, '');
        ['', '; domain=' + host, '; domain=.' + host].forEach(function (domain) {
          document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + domain;
        });
      });
    } catch (e) { /* cookies unavailable in this context */ }
  }

  // The tag is only injected after a positive analytics choice. No backfill.
  var analyticsLoaded = false;
  var analyticsAllowed = false;

  function canonical() {
    var link = document.querySelector('link[rel="canonical"]');
    return link ? link.href : '';
  }
  function pageGroup() {
    var path = new URL(canonical()).pathname;
    if (path === '/') return 'home';
    if (/^\/blogs\/.+\.html$/.test(path)) return 'article';
    var key = path.split('/')[1];
    return ['services','who-we-help','pricing','blogs','tools','contact','consultation','about','reviews'].indexOf(key) >= 0 ? key : 'other';
  }
  function validForm(v) { return v === 'consultation_form' || v === 'contact_form'; }
  function measurementConfig() {
    var settings = {
      page_location:canonical(),page_referrer:'',page_group:pageGroup(),
      allow_google_signals:false,allow_ad_personalization_signals:false
    };
    // Retain referral hosts only, never the referring path, query or fragment.
    try {
      var ref = new URL(document.referrer);
      if (/^https?:$/.test(ref.protocol)) settings.page_referrer=ref.origin+'/';
    } catch (_) {}
    // Campaign codes must match this list. Never pass arbitrary text or click IDs.
    var query = new URLSearchParams(location.search);
    var campaigns = [
      ['google','organic','business_profile'],['yelp','referral','business_profile'],
      ['instagram','social','profile'],['newsletter','email','filing_2027'],
      ['google','cpc','filing_2027'],['bing','cpc','filing_2027']
    ];
    var fields = ['utm_source','utm_medium','utm_campaign'];
    var row = campaigns.find(function(tuple) {
      return fields.every(function(field,i) {return query.getAll(field).length===1 && query.get(field)===tuple[i];});
    });
    if (row) {
      settings.campaign_source=row[0]; settings.campaign_medium=row[1]; settings.campaign_name=row[2];
    }
    return settings;
  }
  function setAnalytics(on) {
    window['ga-disable-' + GA_ID] = !on;
    if (!LIVE) return;
    if (!on) {
      if (analyticsLoaded && analyticsAllowed) window.gtag('consent','update',{analytics_storage:'denied'});
      analyticsAllowed = false;
      clearAnalyticsCookies();
      return;
    }
    if (analyticsLoaded) {
      if (!analyticsAllowed) window.gtag('consent','update',{analytics_storage:'granted'});
      analyticsAllowed = true;
      return;
    }
    analyticsLoaded = analyticsAllowed = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
    window.gtag('js', new Date());
    window.gtag('config', GA_ID, measurementConfig());
    loadScript('https://www.googletagmanager.com/gtag/js?id=' + GA_ID);
  }

  // The SDK can't be unloaded once it runs, so opting out mid-visit stops
  // further conversions from this page; later pages don't load it at all.
  function setAdvertising(on) {
    if (!on || window.oaiq || !LIVE) return;
    // Do not start the ad SDK on unrecognized locations or free-form URL input.
    if (location.pathname !== new URL(canonical()).pathname || location.hash) return;
    if (location.search) {
      var measurement=measurementConfig();
      var keys=Array.from(new URLSearchParams(location.search).keys());
      if (!measurement.campaign_name || keys.length!==3) return;
    }
    // OpenAI Ads (ChatGPT) pixel, per OpenAI's install snippet.
    var q = function () { q.q.push(arguments); };
    q.q = [];
    window.oaiq = q;
    loadScript('https://bzrcdn.openai.com/sdk/oaiq.min.js');
    window.oaiq('init', { pixelId: OPENAI_PIXEL_ID, debug: false });
  }

  function applyPrefs() {
    var p = prefs();
    setAnalytics(p.analytics);
    setAdvertising(p.advertising);
  }
  applyPrefs();

  // A choice saved (or reset) in another tab applies to this open page too.
  window.addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY || e.key === null) applyPrefs();
  });

  window.BF = window.BF || {};

  // A completed lead form: GA4 key event plus the ChatGPT Ads conversion.
  // Never forward intake responses, names, service choices or free text.
  window.BF.trackLead = function (source) {
    if (!LIVE || !validForm(source)) return;
    var p = prefs();
    if (p.analytics && analyticsLoaded && analyticsAllowed && window.gtag) {
      window.gtag('event', 'generate_lead', {lead_source:source, page_group:pageGroup()});
    }
    if (p.advertising && window.oaiq) window.oaiq('measure', 'lead_created', { type: 'customer_action' });
  };

  // Explicit event contracts prevent arbitrary attributes from reaching GA.
  // Only the two successful form callbacks above can send generate_lead.
  function canMeasure() { return LIVE && analyticsLoaded && analyticsAllowed && prefs().analytics && !!window.gtag; }
  function report(name, values) {
    if (!canMeasure()) return;
    var p = values || {}, data={page_group:pageGroup()};
    switch (name) {
      case 'consultation_step':
        if (p.step!==2 && p.step!==3) return;
        data.step=p.step;
        break;
      case 'inquiry_start':
      case 'inquiry_error':
        if (!validForm(p.lead_source)) return;
        data.lead_source=p.lead_source;
        if (name==='inquiry_error') {
          if (['validation','busy','provider','timeout','network'].indexOf(p.error_type)<0) return;
          data.error_type=p.error_type;
        }
        break;
      case 'consultation_click':
        if (['header','mobile','hero','quote','footer','body'].indexOf(p.placement)<0) return;
        data.placement=p.placement;
        break;
      case 'guide_progress':
        if (p.percent_read!==50 && p.percent_read!==90) return;
        data.percent_read=p.percent_read;
        break;
      case 'guide_search':
        if (p.result_group!=='empty' && p.result_group!=='found') return;
        data.result_group=p.result_group;
        break;
      case 'consultation_open':case 'click_to_call':case 'click_to_email':
      case 'checklist_print_click':case 'checklist_copy_click':case 'calendar_download_click':
      case 'faq_open':case 'pricing_click':case 'portal_click':break;
      default:return;
    }
    window.gtag('event', name, data);
  }
  window.BF.trackEvent = function(name, values) {
    try { report(name, values); } catch (_) { /* Analytics never blocks an interaction. */ }
  };
  var sent=window.BF.trackEvent;
  function place(a) {
    if (a.closest('[data-actionbar],.actionbar,.sheet')) return 'mobile';
    if (a.closest('.header')) return 'header';
    if (a.closest('.hero,.phero')) return 'hero';
    if (a.closest('[data-intake-preset]')) return 'quote';
    if (a.closest('footer')) return 'footer';
    return 'body';
  }
  function firstInteraction(e) {
    if (!canMeasure() || !e.target.closest) return;
    var f = e.target.closest('#consultationForm,#contactForm');
    if (!f || f.dataset.measuredStart || !e.target.closest('.intake-choice, input:not([type=hidden]),textarea,select')) return;
    f.dataset.measuredStart='yes';
    sent('inquiry_start',{lead_source:f.id==='contactForm'?'contact_form':'consultation_form'});
  }
  document.addEventListener('input',firstInteraction,true);
  document.addEventListener('change',firstInteraction,true);
  document.addEventListener('click',function(e){
    if(!canMeasure() || !e.target.closest) return;
    var t=e.target;
    if (t.closest('.intake-choice')) firstInteraction(e);
    if (t.closest('#contactReset,#intakeReset')) {
      var form=document.querySelector('#contactForm,#consultationForm');
      if (form) delete form.dataset.measuredStart;
    }
    var a=t.closest('a[href]');
    if (a) {
      if (a.getAttribute('href')==='#consultation' || a.getAttribute('href')==='/consultation/') sent('consultation_click',{placement:place(a)});
      else if (a.getAttribute('href')==='/pricing/') sent('pricing_click');
      else if (a.hostname==='portal.bloomingfinancials.com') sent('portal_click');
    }
    if(t.closest('.cal-save')) sent('calendar_download_click');
    if(t.closest('[data-checklist-copy]')) sent('checklist_copy_click');
    if(t.closest('[data-checklist-print]')) sent('checklist_print_click');
  },true);
  document.addEventListener('toggle',function(e) {
    if(e.target.matches && e.target.matches('details.faq[open]')) sent('faq_open');
  },true);
  var search=document.querySelector('#blogSearch'),timer;
  if (search) search.addEventListener('input',function(){
    clearTimeout(timer);
    if (!canMeasure()) return;
    timer=setTimeout(function(){
      var count=document.querySelector('#blogSearchCount'),empty=document.querySelector('#noResults');
      if(count && !count.hidden && empty) sent('guide_search',{result_group:empty.hidden?'found':'empty'});
    },850);
  });
  var article=document.querySelector('.guide__main');
  if (article) {
    var milestones=[50,90], waiting=false;
    window.addEventListener('scroll',function() {
      if (waiting || !canMeasure() || !milestones.length) return;
      waiting=true;
      window.requestAnimationFrame(function() {
        waiting=false;
        var rect=article.getBoundingClientRect();
        if (rect.height<=0 || !canMeasure()) return;
        var depth=100*(window.innerHeight-rect.top)/rect.height;
        while(milestones.length && depth>=milestones[0]) sent('guide_progress',{percent_read:milestones.shift()});
      });
    },{passive:true});
  }

  /* ---------- Privacy & Cookie Preferences dialog ---------- */

  var root, panel, analyticsBox, advertisingBox, lastFocus, liveRegion;

  function switchRow(key, title, desc, locked) {
    return '' +
      '<div class="privacy__row">' +
        '<div>' +
          '<h3>' + title + '</h3>' +
          '<p id="privacy-' + key + '-desc">' + desc + '</p>' +
        '</div>' +
        '<label class="switch">' +
          '<input type="checkbox" id="privacy-pref-' + key + '" data-privacy-pref="' + key + '" aria-describedby="privacy-' + key + '-desc"' + (locked ? ' checked disabled' : '') + '>' +
          '<span class="switch__track" aria-hidden="true"></span>' +
          '<span class="sr-only">' + title + '</span>' +
        '</label>' +
      '</div>';
  }

  function build() {
    var gpcNote = gpc
      ? ' <span class="privacy__gpc">Your browser is sending a Global Privacy Control signal, so this stays off.</span>'
      : '';
    root = document.createElement('div');
    root.id = 'privacyChoices';
    root.className = 'privacy';
    root.hidden = true;
    root.innerHTML = '' +
      '<div class="privacy__backdrop" data-privacy-close></div>' +
      '<div class="privacy__panel" role="dialog" aria-modal="true" aria-labelledby="privacyChoicesTitle" aria-describedby="privacyChoicesIntro" tabindex="-1" data-privacy-panel>' +
        '<div class="privacy__head">' +
          '<h2 id="privacyChoicesTitle">Privacy &amp; Cookie Preferences</h2>' +
          '<button type="button" class="privacy__x" data-privacy-close aria-label="Close">' +
            '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
          '</button>' +
        '</div>' +
        '<p id="privacyChoicesIntro">Control how we use cookies and similar technologies. Essential cookies are always on because they’re required for basic site functionality.</p>' +
        '<div class="privacy__rows">' +
          switchRow('essential', 'Essential', 'Required for site operation and security. Cannot be disabled.', true) +
          switchRow('analytics', 'Analytics', 'Helps us understand site traffic using Google Analytics. Off by default.') +
          switchRow('advertising', 'Advertising', 'Lets us measure whether our ads on ChatGPT (by OpenAI) lead to consultation requests. Off by default.' + gpcNote) +
        '</div>' +
        '<div id="privacy-dns" tabindex="-1" class="privacy__dns">' +
          '<h3>Do Not Sell or Share My Personal Information</h3>' +
          '<p>To opt out of the sale or sharing of your personal information, turn off <em>Advertising</em> and click <strong>Save Preferences</strong>. We also treat a Global Privacy Control signal from your browser as an opt-out. Your choice applies across this site.</p>' +
        '</div>' +
        '<div class="privacy__actions">' +
          '<button type="button" class="btn btn--outline" data-privacy-decline>Decline All</button>' +
          '<button type="button" class="btn btn--primary" data-privacy-save>Save Preferences</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);

    panel = root.querySelector('[data-privacy-panel]');
    analyticsBox = root.querySelector('[data-privacy-pref="analytics"]');
    advertisingBox = root.querySelector('[data-privacy-pref="advertising"]');
    advertisingBox.disabled = gpc;

    root.addEventListener('click', function (e) {
      if (e.target.closest('[data-privacy-close]')) close();
      else if (e.target.closest('[data-privacy-decline]')) commit({ analytics: false, advertising: false });
      else if (e.target.closest('[data-privacy-save]')) commit({ analytics: analyticsBox.checked, advertising: advertisingBox.checked && !gpc });
    });
    root.addEventListener('keydown', onKeydown);
  }

  function focusable() {
    return Array.prototype.filter.call(panel.querySelectorAll('button, input, a[href]'), function (el) {
      return !el.disabled && el.offsetParent !== null;
    });
  }

  function onKeydown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      var items = focusable();
      var first = items[0];
      var last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  function open(doNotSell) {
    if (!root) build();
    var p = prefs();
    analyticsBox.checked = p.analytics;
    // The Do Not Sell or Share link pre-selects the opt-out; saving confirms it.
    advertisingBox.checked = doNotSell ? false : p.advertising;
    lastFocus = document.activeElement;
    var background = document.querySelector('.page');
    if (background) background.inert = true;
    root.hidden = false;
    document.documentElement.classList.add('is-locked');
    var target = doNotSell ? root.querySelector('#privacy-dns') : panel;
    target.focus();
    if (doNotSell && target.scrollIntoView) target.scrollIntoView({ block: 'nearest' });
  }

  function close() {
    root.hidden = true;
    var background = document.querySelector('.page');
    if (background) background.inert = false;
    if (lastFocus && lastFocus.closest('[hidden]')) lastFocus = document.getElementById('main');
    document.documentElement.classList.remove('is-locked');
    if (location.hash === '#do-not-sell' && window.history.replaceState) {
      history.replaceState(null, '', location.pathname + location.search);
    }
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({preventScroll:true});
  }

  function announce(message) {
    if (!liveRegion) {
      liveRegion = document.createElement('div');
      liveRegion.className = 'sr-only';
      liveRegion.setAttribute('role', 'status');
      document.body.appendChild(liveRegion);
    }
    liveRegion.textContent = '';
    setTimeout(function () { liveRegion.textContent = message; }, 50);
  }

  function commit(choice) {
    save(choice);
    applyPrefs();
    close();
    announce('Your privacy preferences have been saved.');
  }

  function initUi() {
    document.addEventListener('click', function (e) {
      if (!e.target.closest) return;
      var opener = e.target.closest('[data-privacy-choices]');
      if (opener) {
        e.preventDefault();
        open(opener.getAttribute('data-privacy-choices') === 'dns');
      } else if (e.target.closest('[data-privacy-reset]')) {
        e.preventDefault();
        try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* nothing saved */ }
        location.reload();
      }
    });
    var fromHash = function () { if (location.hash === '#do-not-sell') open(true); };
    window.addEventListener('hashchange', fromHash);
    fromHash();
  }

  window.BF.openPrivacyChoices = function (doNotSell) { open(!!doNotSell); };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUi);
  else initUi();
})();
