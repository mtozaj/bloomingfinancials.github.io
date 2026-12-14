/* The supplied Growth lines backdrop. Only the homepage hero owns a canvas.
 * Times in the drawing use the source clock. Scale the clock once, so the
 * opening, drift and moving marker all run at the same relative speed. */
(function () {
  'use strict';
  const SPEED = 1.10;
  const INTRO = 2.2;
  const STILL = 40;
  const TAU = Math.PI * 2;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const ease = p => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
  function ink(g, a) { return 'rgba(30,114,184,' + (a * g.strength).toFixed(3) + ')'; }
  function gold(g, a) { return 'rgba(201,138,18,' + (a * g.strength).toFixed(3) + ')'; }
  function line(ctx, x1, y1, x2, y2) { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); }
  function dot(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
  function growth(ctx, g) {
    var w = g.w, h = g.h, t = g.t, p = g.p;
    var x0 = w * (g.narrow ? 0.02 : 0.2);     // where the fan starts
    var x1 = w + 4;
    var base = Math.round(h * 0.9);
    var rise = base - h * 0.08;
    var span = x1 - x0;
    var n = clamp(Math.round(rise / 13), 14, 40);
    var followed = Math.round(n * 0.68);
    var i, j, x;
    // Height of curve i at s, where s runs from 0 (start) to 1 (right edge).
    function height(i, s) {
      var u = i / (n - 1);
      var k = 0.8 + 3.1 * u * u + 0.28 * Math.sin(t * 0.3 + u * 3.7);
      var peak = (0.06 + 0.94 * u) * (1 + 0.05 * Math.sin(t * 0.45 + u * 5.2));
      return base - rise * peak * (Math.exp(k * s) - 1) / (Math.exp(k) - 1) -
        rise * 0.012 * Math.sin(s * 7.5 - t * 0.85 + i * 0.55) * s;
    }
    // The lowest curves arrive first as the drawing opens.
    function reach(i) { return clamp(p * 1.4 - (i / (n - 1)) * 0.4, 0, 1); }
    // The scale: a baseline with ticks, and dotted guides.
    ctx.lineWidth = 1;
    ctx.strokeStyle = ink(g, 0.38);
    ctx.beginPath();
    line(ctx, x0, base + 0.5, x0 + span * p, base + 0.5);
    var ticks = Math.round(span / 22);
    for (i = 0; i <= ticks * p; i++) {
      x = Math.round(x0 + span * i / ticks) + 0.5;
      line(ctx, x, base, x, base + (i % 4 ? 5 : 10));
    }
    ctx.stroke();
    ctx.strokeStyle = ink(g, 0.32);
    ctx.setLineDash([1, 7]);
    ctx.beginPath();
    for (i = 1; i <= 4; i++) {
      var gy = Math.round(base - rise * i / 4) + 0.5;
      line(ctx, x0, gy, x0 + span * p, gy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    var steps = Math.max(24, Math.round(span / 9));
    for (i = 0; i < n; i++) {
      var r = reach(i);
      if (!r) continue;
      ctx.beginPath();
      ctx.moveTo(x0, height(i, 0));
      for (j = 1; j <= steps * r; j++) ctx.lineTo(x0 + span * j / steps, height(i, j / steps));
      ctx.strokeStyle = i === followed ? gold(g, 0.9) : ink(g, 0.16 + 0.2 * i / (n - 1));
      ctx.lineWidth = i === followed ? 1.5 : 1;
      ctx.stroke();
    }
    // One curve is followed: a point for each period, and a marker moving along it.
    ctx.fillStyle = gold(g, 1);
    for (i = 1; i <= 6; i++) {
      if (i / 6 <= reach(followed)) dot(ctx, x0 + span * i / 6, height(followed, i / 6), 2.6);
    }
    if (p >= 1) {
      var m = (t * 0.045) % 1;
      ctx.strokeStyle = gold(g, 0.9 * Math.sin(Math.PI * m));
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x0 + span * m, height(followed, m), 6, 0, TAU);
      ctx.stroke();
    }
  }
  function soften(ctx, g) {
    var w = g.w, h = g.h, grad;
    if (g.narrow) {
      // On a phone the drawing sits at the top of the section and fades out
      // from the top right corner.
      grad = ctx.createRadialGradient(w, 0, 0, w, 0, Math.sqrt(w * w + h * h));
      grad.addColorStop(0, '#000');
      grad.addColorStop(0.3, 'rgba(0,0,0,.85)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      var band = [0.32, 0.62];
      grad = ctx.createLinearGradient(w * band[0], 0, w * band[1], 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, '#000');
    }
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }
  const canvas = document.querySelector('#home canvas[data-backdrop="hero"]');
  const toggle = document.querySelector('#home .motion-toggle');
  if (!canvas || !toggle || !canvas.getContext) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;
  let clock = paused ? STILL : 0;
  let visible = !('IntersectionObserver' in window);
  let frameId = 0, previous = null, width = 0, height = 0, ratio = 1;

  function draw() {
    if (!width || !height) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.lineJoin = 'round';
    const narrow = width < 720;
    const state = { w: width, h: height, t: clock, p: ease(clock / INTRO),
                    narrow, strength: narrow ? 0.5 : 1 };
    growth(ctx, state);
    soften(ctx, state);
    ctx.restore();
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    const budget = Math.sqrt(3200000 / (width * height));
    ratio = Math.min(2, window.devicePixelRatio || 1, Math.max(1, budget));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    draw();
  }
  function tick(now) {
    if (previous === null) previous = now;
    const elapsed = now - previous;
    if (elapsed >= 30) {
      // Count all visible time, even if a device drops frames. We reset the
      // previous timestamp when hidden so time away never skips the opening.
      clock += elapsed / 1000 * SPEED;
      previous = now;
      draw();
    }
    frameId = window.requestAnimationFrame(tick);
  }
  function update() {
    if (paused || document.hidden || !visible) {
      window.cancelAnimationFrame(frameId);
      previous = null;
      frameId = 0;
    } else if (!frameId) {
      frameId = window.requestAnimationFrame(tick);
    }
    const label = paused ? 'Play background motion' : 'Pause background motion';
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
    toggle.classList.toggle('is-paused', paused);
  }
  function preferenceChanged() {
    paused = reduced.matches;
    if (paused) { clock = STILL; draw(); }
    update();
  }
  toggle.addEventListener('click', () => {
    paused = !paused;
    if (paused && clock < INTRO) { clock = INTRO; draw(); }
    update();
  });
  if (reduced.addEventListener) reduced.addEventListener('change', preferenceChanged);
  else reduced.addListener(preferenceChanged);
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize', resize);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    }).observe(canvas);
  }
  document.addEventListener('visibilitychange', update);
  resize();
  toggle.hidden = false;
  update();
})();
