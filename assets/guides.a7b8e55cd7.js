/* Guides index: search by keyword and filter by audience. */
(function () {
  'use strict';
  var input = document.getElementById('blogSearch');
  var form = document.getElementById('blogSearchForm');
  var grid = document.getElementById('postGrid');
  var filters = document.getElementById('blogFilters');
  var count = document.getElementById('blogSearchCount');
  var empty = document.getElementById('noResults');
  if (!input || !grid) return;

  // Fold punctuation and form variants such as W4, W-4 and W 4 together.
  function normalize(value) {
    return value.toLowerCase()
      .replace(/['’]/g, '')
      .replace(/\br\s*&\s*d\b/g, 'research and development')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\b(w|i|de) *(\d+)([a-z]?)\b/g, '$1$2$3')
      .replace(/\b(1099|1098|1095) *(nec|vli|da|b|k|t|a)\b/g, '$1$2')
      .replace(/\bschedule *1 *a\b/g, 'schedule1a')
      .replace(/\bschedule *([a-z])\b/g, 'schedule$1')
      .replace(/\b([sc]) *corp(?:oration)?\b/g, '$1corp')
      .replace(/\bstart up\b/g, 'startup')
      .trim();
  }
  var cards = Array.prototype.slice.call(grid.querySelectorAll('.guide-card')).map(function (card) {
    var text = normalize(card.textContent + ' ' + (card.getAttribute('data-topics') || ''));
    return { card: card, text: text, cat: card.getAttribute('data-cat') || 'business' };
  });
  var buttons = filters ? Array.prototype.slice.call(filters.querySelectorAll('button')) : [];
  var category = 'all';

  function apply() {
    var query = normalize(input.value).replace(/^forms? /, '');
    var terms = query ? query.split(' ') : [];
    var shown = 0;
    cards.forEach(function (item) {
      var match = (category === 'all' || item.cat === 'both' || item.cat === category) && terms.every(function (term) {
        if (/^(?:(?:w|i|de)\d+[a-z]?|(?:1099|1098|1095)[a-z]+)$/.test(term)) {
          return (' ' + item.text + ' ').indexOf(' ' + term + ' ') !== -1;
        }
        return item.text.indexOf(term) !== -1;
      });
      item.card.hidden = !match;
      if (match) shown++;
    });
    if (query) {
      count.textContent = shown + (shown === 1 ? ' guide' : ' guides') + ' for “' + input.value.trim() + '”';
      count.hidden = false;
    } else {
      count.textContent = '';
      count.hidden = true;
    }
    empty.hidden = shown !== 0;
    // The lead card layout only makes sense when nothing is filtered out.
    grid.classList.toggle('is-filtered', Boolean(query) || category !== 'all');
  }

  function setCategory(next) {
    category = next;
    buttons.forEach(function (button) {
      var on = button.getAttribute('data-cat') === next;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    });
    apply();
  }

  if (form) form.addEventListener('submit', function (e) { e.preventDefault(); });
  input.addEventListener('input', apply);
  buttons.forEach(function (button) {
    button.addEventListener('click', function () { setCategory(button.getAttribute('data-cat')); });
  });
})();
