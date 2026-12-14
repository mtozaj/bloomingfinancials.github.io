/* Document checklist builder. Nothing chosen here is stored or sent. */
(function () {
  'use strict';
  var root = document.querySelector('[data-checklist]');
  if (!root) return;
  var picks = Array.prototype.slice.call(root.querySelectorAll('[data-pick]'));
  var groups = Array.prototype.slice.call(root.querySelectorAll('.cl-group'));
  var count = root.querySelector('[data-count]');
  var countLabel = root.querySelector('[data-count-label]');
  var hint = root.querySelector('[data-checklist-hint]');
  var copyButton = root.querySelector('[data-checklist-copy]');
  var printButton = root.querySelector('[data-checklist-print]');

  function visibleGroups() { return groups.filter(function (group) { return !group.hidden; }); }

  function update() {
    var chosen = {};
    picks.forEach(function (pick) {
      chosen[pick.value] = pick.checked;
      pick.closest('.pick').classList.toggle('is-on', pick.checked);
    });
    groups.forEach(function (group) {
      var id = group.getAttribute('data-group');
      group.hidden = id !== 'everyone' && !chosen[id];
    });
    var total = 0, done = 0;
    visibleGroups().forEach(function (group) { total += group.querySelectorAll('li').length; done += group.querySelectorAll('input:checked').length; });
    count.textContent = String(total - done);
    countLabel.textContent = (total - done === 1 ? 'item left' : 'items left') + ' · ' + done + ' of ' + total + ' ready';
    root.querySelector('[data-jump-count]').textContent = '(' + total + ')';
    if (hint) hint.hidden = picks.some(function (pick) { return pick.checked; });
  }

  function asText() {
    var lines = ['Tax document checklist', ''];
    visibleGroups().forEach(function (group) {
      lines.push(group.querySelector('h3').textContent.trim());
      Array.prototype.forEach.call(group.querySelectorAll('li'), function (li) {
        var done = li.querySelector('input').checked;
        lines.push((done ? '[x] ' : '[ ] ') + li.textContent.trim());
      });
      lines.push('');
    });
    lines.push('Blooming Financial, (408) 365-4671');
    return lines.join('\n');
  }

  root.addEventListener('change', update);
  if (copyButton) {
    copyButton.addEventListener('click', function () {
      var label = copyButton.querySelector('[data-copy-label]');
      var flash = function (text) {
        var before = label.textContent;
        label.textContent = text;
        window.setTimeout(function () { label.textContent = before; }, 1800);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(asText()).then(function () { flash('Copied'); }).catch(function () { flash('Copy not available'); });
      } else {
        flash('Copy not available');
      }
    });
  }
  if (printButton) printButton.addEventListener('click', function () { window.print(); });
  update();
})();
