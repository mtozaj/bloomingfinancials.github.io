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
    var note = document.querySelector('[data-option-note]');
    var decided = Boolean(chosenThisPage || readSaved());
    if (note) note.hidden = decided;
    var prompt = document.querySelector('[data-usage-choice]');
    if (prompt) prompt.hidden = !LIVE || decided;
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
      var permission = e.target.closest('[data-usage-choice] [data-measure]');
      if (permission) {
        var allow = permission.getAttribute('data-measure') === 'allow';
        save({analytics:allow,advertising:false});
        applyPrefs();
        var main = document.getElementById('main');
        if (main) main.focus({preventScroll:true});
        announce('Your privacy preferences have been saved.');
        return;
      }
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
