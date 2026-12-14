/* Article pages: reading progress and the highlighted table of contents. */
(function () {
  'use strict';
  var bar = document.querySelector('[data-reading-progress]');
  var article = document.querySelector('.guide__main');
  if (bar && article) {
    var ticking = false;
    var update = function () {
      ticking = false;
      var rect = article.getBoundingClientRect();
      var total = rect.height - window.innerHeight * 0.6;
      var done = Math.min(Math.max(-rect.top / (total > 0 ? total : 1), 0), 1);
      bar.style.transform = 'scaleX(' + done.toFixed(4) + ')';
    };
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  // On phones the contents list starts closed so the article begins sooner.
  var tocBox = document.querySelector('[data-toc]');
  if (tocBox && window.matchMedia('(max-width: 999px)').matches) {
    tocBox.open = false;
    tocBox.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a')) tocBox.open = false;
    });
  }

  var links = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
  var sections = links.map(function (link) {
    return { link: link, el: document.getElementById(link.getAttribute('href').slice(1)) };
  }).filter(function (item) { return item.el; });
  if (sections.length) {
    var active = null;
    var waiting = false;
    var mark = function () {
      waiting = false;
      var line = window.innerHeight * 0.3;
      var found = null;
      sections.forEach(function (item) {
        if (item.el.getBoundingClientRect().top <= line) found = item.link;
      });
      if (found === active) return;
      if (active) active.classList.remove('is-active');
      active = found;
      if (active) active.classList.add('is-active');
    };
    window.addEventListener('scroll', function () {
      if (!waiting) { waiting = true; window.requestAnimationFrame(mark); }
    }, { passive: true });
    mark();
  }
})();
