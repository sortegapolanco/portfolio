/* Experiencia como diagrama de Gantt con zoom al hacer scroll.
   - Los datos salen de los <li class="tl-item" data-g-*> de #experience (fechas, carril, color).
   - Las tarjetas reales (<article class="card">) se mueven a la pila y vuelven a su <li> al desactivar,
     así main.js sigue traduciéndolas y el HTML base (SEO, móvil, "reducir movimiento") no cambia.
   - Solo se activa en pantallas anchas y sin prefers-reduced-motion. */
(function () {
  'use strict';
  var section = document.getElementById('experience');
  var gs = document.getElementById('gantt');
  var ol = section && section.querySelector('ol.timeline');
  if (!section || !gs || !ol) return;

  var $ = function (id) { return document.getElementById(id); };
  var stage = $('g-stage'), col = $('g-col'), ruler = $('g-ruler'), rng = $('g-rng'), track = $('g-track'), stack = $('g-stack'), hintEl = $('g-hint');
  var header = document.querySelector('.site-header');
  var MON = {
    es: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  };
  var LANE_H = 52, BAR_OFF = 22, BAR_H = 22, PAD = 18, OV = [2015.25, 2027.45];
  var laneY = function (l) { return l * LANE_H + (l >= 2 ? 28 : 0); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var smooth = function (t) { return t * t * (3 - 2 * t); };
  var colorOf = function (h) { return 'hsl(' + h + ' 72% var(--cl))'; };
  var lang = function () { return document.documentElement.lang === 'en' ? 'en' : 'es'; };

  // ----- datos (cronológico: del más antiguo al más reciente; en el HTML están al revés)
  var items = Array.prototype.slice.call(ol.querySelectorAll('li.tl-item[data-g-s]')).reverse().map(function (li) {
    return {
      li: li,
      card: li.querySelector('article.card'),
      title: li.querySelector('h3'),
      s: parseFloat(li.getAttribute('data-g-s')),
      e: parseFloat(li.getAttribute('data-g-e')),
      lane: parseInt(li.getAttribute('data-g-lane'), 10),
      hue: parseInt(li.getAttribute('data-g-hue'), 10),
      px: li.hasAttribute('data-g-px'),
      open: li.hasAttribute('data-g-open')
    };
  });
  var N = items.length;
  if (!N) return;
  var WIN = [OV].concat(items.map(function (d) { var dur = d.e - d.s, pad = Math.max(dur * 0.1, 0.02); return [d.s - pad, d.e + pad]; }));
  var PX = items.filter(function (d) { return d.px; });
  var pxS = Math.min.apply(null, PX.map(function (d) { return d.s; }));
  var pxE = Math.max.apply(null, PX.map(function (d) { return d.e; }));
  var pxL0 = Math.min.apply(null, PX.map(function (d) { return d.lane; }));
  var pxL1 = Math.max.apply(null, PX.map(function (d) { return d.lane; }));

  // ----- DOM del Gantt (se crea una vez)
  var band = document.createElement('div'); band.className = 'g-band'; band.innerHTML = '<span>Proxify</span>';
  band.style.top = (laneY(pxL0) - 16) + 'px';
  band.style.height = (laneY(pxL1) - laneY(pxL0) + 16 + BAR_OFF + BAR_H + 30) + 'px';
  track.appendChild(band);
  var bandLbl = band.firstChild;
  var jump = null;
  items.forEach(function (d, i) {
    var bar = document.createElement('div'); bar.className = 'g-bar' + (d.open ? ' open' : ''); bar.innerHTML = '<i></i>';
    bar.style.top = (laneY(d.lane) + BAR_OFF) + 'px'; bar.style.setProperty('--c', colorOf(d.hue));
    bar.addEventListener('click', function () { if (jump) jump(i + 1); });
    var lb = document.createElement('div'); lb.className = 'g-lbl'; lb.style.top = laneY(d.lane) + 'px'; lb.style.setProperty('--c', colorOf(d.hue));
    track.appendChild(bar); track.appendChild(lb);
    d.bar = bar; d.lb = lb; d.w = 0; d.h = 0;
    d.card.style.setProperty('--c', colorOf(d.hue));
  });
  var hintWrap = document.createElement('div'); hintWrap.className = 'g-sw';
  stack.insertBefore(hintWrap, hintEl); hintWrap.appendChild(hintEl);
  var hintH = 0;

  // ----- regla de tiempo
  var rpool = [];
  function tick(n) {
    while (rpool.length < n) {
      var e = document.createElement('div'); e.className = 'g-tk'; e.innerHTML = '<b></b><span></span>'; ruler.appendChild(e);
      rpool.push({ e: e, sp: e.lastChild, txt: null, mj: null });
    }
  }
  function drawRuler(w0, w1, sc, act) {
    var w = w1 - w0, tk = [], y, m;
    if (w > 3.2) {
      for (y = Math.ceil(w0); y <= w1; y++) tk.push([y, String(y), true]);
      if (w < 6) for (y = Math.floor(w0); y <= w1; y++) if (y + 0.5 >= w0 && y + 0.5 <= w1) tk.push([y + 0.5, '', false]);
    } else {
      var pxm = sc / 12, every = pxm >= 40 ? 1 : (pxm >= 14 ? 3 : 6), names = MON[lang()];
      for (m = Math.floor(w0 * 12); m <= Math.ceil(w1 * 12); m++) {
        if (m % every) continue;
        y = Math.floor(m / 12); var mo = m - y * 12;
        tk.push([m / 12, mo === 0 ? String(y) : names[mo], mo === 0]);
      }
    }
    tick(tk.length);
    rpool.forEach(function (o, i) {
      var t = tk[i];
      if (!t) { o.e.style.display = 'none'; return; }
      o.e.style.display = ''; o.e.style.transform = 'translate3d(' + ((t[0] - w0) * sc) + 'px,0,0)';
      if (o.txt !== t[1]) { o.sp.textContent = t[1]; o.txt = t[1]; }
      if (o.mj !== t[2]) { o.e.classList.toggle('mj', t[2]); o.mj = t[2]; }
    });
    if (act > 0) {
      var d = items[act - 1];
      rng.style.setProperty('--c', colorOf(d.hue));
      rng.style.transform = 'translate3d(' + ((d.s - w0) * sc) + 'px,0,0)';
      rng.style.width = Math.max((d.e - d.s) * sc, 3) + 'px'; rng.style.opacity = 1;
    } else rng.style.opacity = 0;
  }

  // ----- medidas
  var V = 600, stepPx = 600, extra = 0;
  function measure() {
    items.forEach(function (d) { d.lb.textContent = d.title.textContent; d.w = d.lb.offsetWidth; });
    hintH = hintEl.offsetHeight;
    items.forEach(function (d) { d.h = d.card.offsetHeight + 14; });
    V = stage.clientHeight; stepPx = V;
    var full = stack.offsetTop + hintH * 0 + items.reduce(function (a, d) { return a + d.h; }, 0) + 40;
    extra = Math.max(0, full - V + 24);
    gs.style.height = (V + N * stepPx + extra) + 'px';
  }

  // ----- ventana interpolada (centro lineal, ancho en log)
  function windowAt(f) {
    var k = Math.min(Math.floor(f), N - 1), u = f - k;
    var e = smooth(clamp((u - 0.22) / 0.56, 0, 1)), a = WIN[k], b = WIN[k + 1];
    var ca = (a[0] + a[1]) / 2, cb = (b[0] + b[1]) / 2, la = Math.log(a[1] - a[0]), lb = Math.log(b[1] - b[0]);
    var c = ca + (cb - ca) * e, w = Math.exp(la + (lb - la) * e);
    return [c - w / 2, c + w / 2];
  }

  // ----- render
  var cur = 0, target = 0;
  function render(s) {
    var f = Math.min(s, N), W = track.clientWidth, win = windowAt(f), w0 = win[0], w1 = win[1], sc = W / (w1 - w0);
    var key = Math.round(f), dist = Math.abs(f - key), activeKey = dist < 0.3 ? key : -1;
    track.classList.toggle('g-ov', f < 0.5);
    items.forEach(function (d, i) {
      var x = (d.s - w0) * sc, w = Math.max((d.e - d.s) * sc, 2), on = activeKey === i + 1, lx = 0, op = 1;
      d.bar.style.transform = 'translate3d(' + x + 'px,0,0)'; d.bar.style.width = w + 'px';
      d.bar.classList.toggle('on', on); d.lb.classList.toggle('on', on);
      if (x > W || x + w < 0) op = 0;
      else if (x < 0) { var maxX = x + w - d.w - 10; lx = Math.min(30, maxX); op = clamp((maxX + 30) / 60, 0, 1); }
      else lx = clamp(x + 4, 30, Math.max(30, W - d.w - 30));
      d.lb.style.transform = 'translate3d(' + lx + 'px,0,0)'; d.lb.style.opacity = op;
    });
    drawRuler(w0, w1, sc, activeKey);
    var bx = (pxS - w0) * sc - PAD, bw = (pxE - pxS) * sc + 2 * PAD;
    band.style.transform = 'translate3d(' + bx + 'px,0,0)'; band.style.width = bw + 'px';
    bandLbl.style.transform = 'translate3d(' + Math.max(0, -bx) + 'px,0,0)';
    band.style.opacity = (Math.min(bx + bw, W) - Math.max(bx, 0)) < 40 ? 0 : 1;
    // pila: cada tarjeta aparece arriba y empuja a las anteriores hacia abajo
    var hr = smooth(clamp((f - 0.45) / 0.5, 0, 1));
    hintWrap.style.height = ((1 - hr) * hintH) + 'px'; hintEl.style.opacity = 1 - hr;
    items.forEach(function (d, i) {
      var r = smooth(clamp((f - (i + 1) + 0.55) / 0.5, 0, 1)), act = activeKey === i + 1;
      d.wrap.style.height = (r * d.h) + 'px';
      d.card.style.opacity = r * (act || f >= N - 0.05 ? 1 : 0.82);
      d.card.style.transform = 'translateY(' + ((1 - r) * -16) + 'px)';
      d.card.classList.toggle('act', act);
    });
    col.style.transform = 'translate3d(0,' + (-clamp((s - N) * stepPx, 0, extra)) + 'px,0)';
  }

  // ----- scroll
  var hdr = 62;
  function sTop() { return gs.getBoundingClientRect().top + window.pageYOffset - hdr; }
  function readScroll() { target = clamp((window.pageYOffset - sTop()) / stepPx, 0, N + extra / stepPx); }
  var raf = 0, active = false;
  function loop() {
    if (!active) return;
    cur += (target - cur) * 0.14; if (Math.abs(target - cur) < 0.0005) cur = target;
    render(cur); raf = requestAnimationFrame(loop);
  }
  jump = function (k) { window.scrollTo({ top: sTop() + clamp(k, 0, N) * stepPx, behavior: 'smooth' }); };
  $('g-prev').addEventListener('click', function () { jump(Math.round(Math.min(target, N)) - 1); });
  $('g-next').addEventListener('click', function () { jump(Math.round(Math.min(target, N)) + 1); });

  function relayout() { hdr = header ? header.offsetHeight : 62; gs.style.setProperty('--g-top', hdr + 'px'); measure(); readScroll(); }
  var onScroll = function () { readScroll(); };
  var onResize = function () { relayout(); };
  var mo = new MutationObserver(function () { if (active) { relayout(); } });

  function enable() {
    if (active) return; active = true;
    // mover las tarjetas reales a la pila (más reciente arriba)
    items.slice().reverse().forEach(function (d) {
      var tl = d.li.querySelector('.tl-logo');
      if (tl && !d.card.querySelector('.card-logo')) { var cl = tl.cloneNode(true); cl.className = 'card-logo'; d.card.insertBefore(cl, d.card.firstChild); }
      d.wrap = document.createElement('div'); d.wrap.className = 'g-sw'; d.wrap.appendChild(d.card); stack.appendChild(d.wrap);
    });
    section.classList.add('exp-gantt-on'); gs.hidden = false;
    relayout(); cur = target;
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (active) { relayout(); cur = target; } });
    loop();
  }
  function disable() {
    if (!active) return; active = false; cancelAnimationFrame(raf);
    window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onResize); mo.disconnect();
    items.forEach(function (d) {
      var cl = d.card.querySelector('.card-logo'); if (cl) cl.remove();
      d.li.appendChild(d.card);
      d.card.style.opacity = ''; d.card.style.transform = ''; d.card.classList.remove('act');
      if (d.wrap && d.wrap.parentNode) d.wrap.parentNode.removeChild(d.wrap);
    });
    section.classList.remove('exp-gantt-on'); gs.hidden = true; gs.style.height = '';
  }

  var mq = window.matchMedia('(min-width: 720px) and (prefers-reduced-motion: no-preference)');
  function sync() { if (mq.matches) enable(); else disable(); }
  if (mq.addEventListener) mq.addEventListener('change', sync); else if (mq.addListener) mq.addListener(sync);
  sync();
})();
