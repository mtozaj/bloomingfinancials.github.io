/* Reviews page: show all reviews, or only individuals or business owners. */
(function () {
  'use strict';
  var bar = document.querySelector('[data-review-filters]');
  var wall = document.querySelector('[data-review-wall]');
  if (!bar || !wall) return;
  var buttons = Array.prototype.slice.call(bar.querySelectorAll('button'));
  var cards = Array.prototype.slice.call(wall.querySelectorAll('.review'));
  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      var kind = button.getAttribute('data-kind');
      buttons.forEach(function (other) {
        var on = other === button;
        other.classList.toggle('is-on', on);
        other.setAttribute('aria-pressed', String(on));
      });
      cards.forEach(function (card) {
        card.hidden = kind !== 'all' && card.getAttribute('data-kind') !== kind;
      });
    });
  });
})();
