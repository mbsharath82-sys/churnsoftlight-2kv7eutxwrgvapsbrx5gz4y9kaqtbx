/* One light for the whole page.
   Everything that shades itself (WebGL slabs, soft buttons, plate edges) reads
   from here, so highlights always agree with each other. Units: viewport px. */
(function () {
  const C = (window.Churnaut = window.Churnaut || {});
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const L = {
    x: 0, y: 0, tx: 0, ty: 0,
    vw: innerWidth, vh: innerHeight,
    source: 'scroll', last: 0, reduced: reduced.matches,
    moved: true, lit: new Set(),
  };

  // Where the lamp rests when nobody is steering it: it swings slowly across
  // the page as you scroll, the way sun moves across a desk through a day.
  function rest() {
    const s = scrollY / Math.max(1, L.vh);
    return [L.vw * (0.36 + 0.3 * Math.sin(s * 1.25 - 0.35)), L.vh * (0.16 + 0.1 * Math.sin(s * 0.9))];
  }
  L.steer = function (x, y, source) {
    if (L.reduced) return;
    L.source = source; L.last = performance.now();
    // Held up and to the left of the hand, so whatever you touch is raked, never flat-lit.
    L.tx = x - Math.min(190, L.vw * 0.16); L.ty = y - Math.min(170, L.vh * 0.2);
  };
  // A stage cue: the lamp swings to where something is about to happen, then hands back.
  L.cue = function (x, y, ms) { if (L.reduced) return; L.cueTo = [x, y]; L.cueEnd = performance.now() + ms; };
  L.release = function () { L.source = 'scroll'; };
  L.jump = function (x, y) { L.x = x; L.y = y; L.moved = true; };

  L.update = function (dt) {
    if (L.source === 'scroll') { const r = L.reduced ? [L.vw * 0.3, L.vh * 0.14] : rest(); L.tx = r[0]; L.ty = r[1]; }
    const cue = L.cueTo && performance.now() < L.cueEnd; let tx = L.tx, ty = L.ty; if (cue) { tx = L.cueTo[0]; ty = L.cueTo[1]; }
    // A lamp on a heavy arm: it lags the hand and never snaps.
    const k = 1 - Math.exp(-dt * (cue ? 4.2 : L.source === 'pointer' ? 5.5 : L.source === 'touch' ? 9 : 3));
    const dx = (tx - L.x) * k, dy = (ty - L.y) * k;
    L.x += dx; L.y += dy;
    L.moved = Math.abs(dx) + Math.abs(dy) > 0.06 || !!cue;
    return L.moved;
  };

  // DOM elements that catch the same light (buttons, plate edges).
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
    for (const e of es) e.target._lit = e.isIntersecting;
    L.moved = true; L.dirty = true;
  }, { rootMargin: '80px' }) : null;
  L.observe = function (el) { L.lit.add(el); el._lit = !io; io && io.observe(el); };
  L.paint = function () {
    for (const el of L.lit) {
      if (!el._lit) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const dx = L.x - cx, dy = L.y - cy, d = Math.hypot(dx, dy) || 1;
      const soft = Math.min(1, d / 90);
      el._l = [(dx / d) * soft, (dy / d) * soft, Math.max(0.3, 1 - d / (L.vw * 1.05))];
    }
    for (const el of L.lit) {
      if (!el._lit || !el._l) continue;
      const s = el.style, l = el._l;
      s.setProperty('--sx', l[0].toFixed(3)); s.setProperty('--sy', l[1].toFixed(3)); s.setProperty('--li', l[2].toFixed(3));
    }
  };

  addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') L.steer(e.clientX, e.clientY, 'pointer'); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => L.release());
  addEventListener('touchmove', (e) => { const t = e.touches[0]; t && L.steer(t.clientX, t.clientY, 'touch'); }, { passive: true });
  addEventListener('touchstart', (e) => { const t = e.touches[0]; t && L.steer(t.clientX, t.clientY, 'touch'); }, { passive: true });
  addEventListener('touchend', () => setTimeout(() => { if (L.source === 'touch' && performance.now() - L.last > 350) L.release(); }, 420), { passive: true });
  addEventListener('resize', () => { L.vw = innerWidth; L.vh = innerHeight; L.moved = L.dirty = true; });
  reduced.addEventListener && reduced.addEventListener('change', (e) => { L.reduced = e.matches; L.release(); });

  const r0 = rest();
  L.x = L.reduced ? L.vw * 0.3 : -L.vw * 0.25; L.y = L.reduced ? L.vh * 0.14 : L.vh * 0.5; L.tx = r0[0]; L.ty = r0[1];
  C.light = L;
})();
