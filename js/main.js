/* Page behaviour. Everything here is optional: without it the page still reads top to bottom. */
(function () {
  const C = window.Churnaut, L = C.light, $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const MAIL = 'contact@churnaut.com', KEY = 'churnaut.you';
  let hero = null, board = null, last = null, you = null;

  /* ---------- soft buttons in the calm sections ---------- */
  const live = new Set(); C.springs = C.springs || [];
  C.springs.push((dt) => {
    for (const b of live) {
      const s = b._s, w = s.to ? 38 : 25, z = s.to ? 0.9 : 0.4; s.v += ((s.to - s.p) * w * w - 2 * z * w * s.v) * dt; s.p += s.v * dt;
      if (!s.to && Math.abs(s.p) < 0.002 && Math.abs(s.v) < 0.02) { s.p = s.v = 0; live.delete(b); }
      b.style.setProperty('--p', s.p.toFixed(3));
    }
    return live.size > 0;
  });
  for (const b of $$('.btn')) {
    b._s = { p: 0, v: 0, to: 0 }; L.observe(b);
    const go = (to) => { if (L.reduced) return; b._s.to = to; live.add(b); C.wake(); };
    b.addEventListener('pointerdown', (e) => { const r = b.getBoundingClientRect(); b.style.setProperty('--px', e.clientX - r.left + 'px'); b.style.setProperty('--py', e.clientY - r.top + 'px'); go(1); });
    for (const n of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(n, () => b._s.to && go(0));
    b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { b.style.setProperty('--px', '50%'); b.style.setProperty('--py', '50%'); go(1); setTimeout(() => go(0), 130); } });
  }

  const bar = $('#bar'), solid = () => bar.classList.toggle('solid', scrollY > 24); addEventListener('scroll', solid, { passive: true }); solid();

  /* ---------- "Book a demo" carries whoever pressed ---------- */
  function mail() {
    for (const a of $$('[data-book]')) {
      const plan = a.dataset.book, sub = 'Book a demo' + (you ? ' for ' + you.org : '') + (plan ? ` (${plan})` : '');
      const body = you ? `Hi Churnaut,\n\nI'd like to see it on our own site.\n\n${you.who}\n${you.org}` : '';
      a.href = `mailto:${MAIL}?subject=${encodeURIComponent(sub)}` + (body ? `&body=${encodeURIComponent(body)}` : '');
    }
  }

  /* ---------- the hero: a page that takes your shape ---------- */
  const yours = $('#yours'), generic = $('#generic'), stage = $('#stage'), form = $('#press'), who = $('#who'), org = $('#org'), note = $('#note');
  const tidy = (s) => { s = s.trim().replace(/\s+/g, ' '); return s && s === s.toLowerCase() ? s.replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()) : s; };

  function reshape(p) {
    const t0 = performance.now();
    you = p; const seed = p.who + ' ' + p.org, r = C.mark.seed(seed.toLowerCase()), d = C.mark.of(seed);
    let m = $('.y-mark', yours); if (!m) { m = document.createElement('i'); m.className = 'y-mark'; m.dataset.ink = '4'; $('.y-head', yours).prepend(m); }
    m.dataset.mark = d; m.innerHTML = C.mark.svg(d);
    $('#y-org').textContent = p.org; $('#y-h').textContent = `${p.who}, this page has been reshaped for ${p.org}`;
    $('#y-cta span').textContent = `Book ${p.org}${/s$/i.test(p.org) ? '’' : '’s'} demo`;
    $('#end-s').textContent = `${p.who}, your turn to press.`;
    yours.classList.toggle('flip', r() > 0.5);
    if (innerWidth > 860) { const w = 46 + Math.round(r() * 7); $('.y-proof').style.width = w + '%'; $('#y-cta').style.width = $('#again').style.width = 91 - w + '%'; } else for (const e of [$('.y-proof'), $('#y-cta'), $('#again')]) e.style.width = '';
    mail(); fit();
    void yours.offsetHeight; // force layout so the number below is the real cost of the swap
    const ms = Math.max(1, Math.round(performance.now() - t0));
    $('#y-proof').textContent = `On your site, the name comes from your CRM. Here it came from you, took ${ms}ms to swap in, and never left this browser.`;
    return d;
  }
  function fit() {
    const h = $('#y-h'), box = $('.y-head'); h.style.fontSize = ''; let s = parseFloat(getComputedStyle(h).fontSize);
    const top = $('.y-org', box); // keep clear air under the mark
    while ((h.offsetTop - top.offsetTop - top.offsetHeight < 22 || box.scrollHeight > box.clientHeight + 1 || h.scrollWidth > h.clientWidth + 1) && s > 20) h.style.fontSize = (s -= 1.5) + 'px';
  }
  const swap = (a, b) => { a.classList.remove('on'); b.classList.add('on'); };

  function impress(d) {
    if (!hero || L.reduced) { hero ? hero.morph(yours) : swap(generic, yours); return; }
    const [x, y, w, h] = hero.pos(stage), cx = x + w / 2, cy = y + h * 0.47, size = Math.min(w, h) * 0.56;
    hero.setStamp(cx, cy, size, (c) => { c.translate(cx - size / 2, cy - size / 2); c.scale(size / 4, size / 4); c.fill(new Path2D(d)); });
    // 1. the die comes down on the generic page  2. the material closes over it, light floods
    // the hollow it leaves  3. the die lifts and the new shape spreads out from that point
    const r = hero.el.getBoundingClientRect(); L.cue(r.left + x + w * 0.12, r.top + y - h * 0.06, 3400);
    hero.stamp.to = 44; hero.tap(cx, cy, { rx: w * 0.36, ry: h * 0.33, D: 26, hold: 0.62, rim: 0.7 }); if (navigator.vibrate) navigator.vibrate(12);
    hero.swallow = { at: hero.time + 0.36, dur: 0.5 };
    setTimeout(() => { hero.stamp.to = 0; hero.kick(cx, cy, size * 0.45, 130); }, 960);
    if (hero.shape && hero.shape.el === yours) { hero.show(yours); return; }
    hero.morph(yours, cx, cy, { delay: 0.86, speed: 700, width: 240, swell: 1500 });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault(); const p = { who: tidy(who.value), org: tidy(org.value) };
    for (const [el, v] of [[who, p.who], [org, p.org]]) el.setAttribute('aria-invalid', String(!v));
    if (!p.who || !p.org) {
      note.textContent = !p.who && !p.org ? 'Type a first name and a company, then press.' : !p.who ? 'Add a first name, then press.' : 'Add a company, then press.'; note.classList.add('bad');
      const el = p.who ? org : who; el.focus(); hero && !L.reduced && hero.tapEl(el, { D: 14, hold: 0.08 }); return;
    }
    note.classList.remove('bad'); note.textContent = 'Stays in this browser. Nothing is sent.';
    const d = reshape(p); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
    if (document.activeElement) document.activeElement.blur();
    const go = () => { impress(d); setTimeout(() => { $('#live').textContent = `This page has been reshaped for ${p.who} at ${p.org}.`; }, 1500); };
    const r = stage.getBoundingClientRect();
    if (r.bottom > innerHeight || r.top < 0) { const small = innerWidth <= 860; if (small) { scrollTo({ top: scrollY + r.top - 78, behavior: L.reduced ? 'auto' : 'smooth' }); setTimeout(go, L.reduced ? 0 : 520); return; } }
    go();
  });
  $('#again').addEventListener('click', () => {
    try { localStorage.removeItem(KEY); } catch {}
    you = null; mail(); $('#end-s').textContent = 'Your turn to press.'; form.reset();
    if (hero) { const [x, y, w, h] = hero.pos($('#again')); hero.morph(generic, x + w / 2, y + h / 2, { speed: 900, swell: 700 }); } else swap(yours, generic);
    who.focus({ preventScroll: innerWidth > 860 });
  });
  for (const el of [who, org]) {
    el.addEventListener('focus', () => hero && hero.setHeight(el, -27)); el.addEventListener('blur', () => hero && hero.setHeight(el, -21));
    // Each keystroke lands in the material where the letter does.
    el.addEventListener('input', () => { note.classList.remove('bad'); if (!hero || L.reduced) return; const [x, y, w, h] = hero.pos(el), cv = (C._m = C._m || document.createElement('canvas').getContext('2d')); cv.font = getComputedStyle(el).font; hero.tap(x + Math.min(w - 16, 22 + cv.measureText(el.value).width), y + h / 2, { D: 13, R: 24, hold: 0.045, rim: 0.4 }); });
  }

  /* ---------- six channels, six people ---------- */
  const PEOPLE = [
    { ch: 'Email', to: 'Mara Lindqvist, Fernhill Cold Chain', t: 'k7Qm2x', msg: 'Mara, this is what I meant about the Rotterdam run:', h: 'Keep Fernhill’s cold chain cold, dock to door', cs: 'Polar Row: chilled routes on one screen', lg: ['Polar Row', 'Brightwater', 'Icehouse'], cta: 'Plan a chilled route', l: 'a' },
    { ch: 'LinkedIn', to: 'Tomás Rey, Alder & Pike Furniture', t: 'p3Vw8d', msg: 'Tomás, two minutes on staircase deliveries:', h: 'Get Alder & Pike’s sofas upstairs first time', cs: 'Loom House: two-person jobs, booked once', lg: ['Loom House', 'Settle', 'Pinewright'], cta: 'See two-person booking', l: 'b' },
    { ch: 'PDF', to: 'Ines Carvalho, Harbour Pharma', t: 'z9Hc4r', msg: 'Page 4 of the proposal. See your routes live:', h: 'Every Harbour Pharma drop, signed for', cs: 'Corvia Labs: handover records, ready for audit', lg: ['Corvia', 'Medlow', 'Stillpoint'], cta: 'Open your proposal', l: 'c' },
    { ch: 'Newsletter', to: 'Jonah Weiss, Pallet & Vine', t: 'm1Tb6s', msg: 'In this issue: planning for harvest week.', h: 'Harvest week at Pallet & Vine, minus the phone calls', cs: 'Three Rows: a seasonal fleet, planned early', lg: ['Three Rows', 'Cask Nine', 'Low Hill'], cta: 'Plan harvest week', l: 'b' },
    { ch: 'SMS', to: 'Adaeze Okoro, Swiftpost', t: 'r5Ny2k', msg: 'Adaeze, the rider view we talked about:', h: 'Swiftpost’s riders, rerouted before the rain', cs: 'Parcelry: same-day routes on a phone', lg: ['Parcelry', 'Quayside', 'Ninefold'], cta: 'See the rider view', l: 'a' },
    { ch: 'WhatsApp', to: 'Kabir Sethi, Monsoon Grocers', t: 'x8Ld7q', msg: 'Kabir, the 6am slots, as promised:', h: 'Monsoon Grocers’ 6am slots, filled by midnight', cs: 'Daybreak: early slots with fewer gaps', lg: ['Daybreak', 'Tiffin Row', 'Greenlane'], cta: 'Fill the 6am slots', l: 'c' },
  ];
  const keys = $('#keys'), page = $('#page'), msg = $('#msg'), esc = (s) => s.replace(/&/g, '&amp;'), RAISE = 20, SUNK = -20;
  PEOPLE.forEach((p, i) => {
    keys.insertAdjacentHTML('beforeend', `<button class="key" type="button" role="tab" id="k${i}" aria-controls="v${i}" aria-selected="${!i}" tabindex="${i ? -1 : 0}" data-raise="${i ? RAISE : SUNK}" data-edge="32" data-crown=".34"><span data-float>${p.ch}</span></button>`);
    page.insertAdjacentHTML('beforeend', `<div class="shape ${p.l}${i ? '' : ' on'}" data-shape role="tabpanel" id="v${i}" aria-labelledby="k${i}">
      <div class="v-main" data-raise="9" data-edge="36" data-crown="0"><p class="v-brand" data-float><b>Oakline</b></p><p class="v-h" data-ink="4">${esc(p.h)}</p></div>
      <div class="v-case" data-raise="9" data-edge="32" data-join="44" data-crown="0"><div data-float><small>Case study</small><b>${esc(p.cs)}</b></div></div>
      <div class="v-logos" data-raise="9" data-edge="26" data-crown="0"><div data-float><small>Trusted by</small>${p.lg.map((x) => `<b>${x}</b>`).join('')}</div></div>
      <div class="v-cta" data-raise="21" data-edge="32" data-crown=".34" data-lit><span data-float>${p.cta}</span></div></div>`);
  });
  const say = (p) => { msg.innerHTML = `To ${esc(p.to)}<br>${esc(p.msg)}<br><b>oakline.example/?c=${p.t}</b>`; };
  say(PEOPLE[0]); let cur = 0;
  function pick(i, focus) {
    if (i === cur) return; const ks = $$('[role=tab]', keys), old = cur; cur = i;
    ks.forEach((k, j) => { k.setAttribute('aria-selected', String(j === i)); k.tabIndex = j === i ? 0 : -1; if (board && (j === i || j === old)) board.setHeight(k, j === i ? SUNK : RAISE); });
    if (focus) ks[i].focus(); say(PEOPLE[i]);
    if (board) { const [x, y, w, h] = board.pos(ks[i]); board.morph($('#v' + i), x + w / 2, y + h / 2, { speed: 1500, width: 260, rate: 1.7, swell: 1500, delay: 0.05 }); if (!L.reduced) board.kick(x + w / 2, y + h / 2, 60, -160);
      const r = page.getBoundingClientRect(); L.cue(r.left + r.width * 0.3, r.top + r.height * 0.16, 1700); }
    else swap($('#v' + old), $('#v' + i));
  }
  keys.addEventListener('click', (e) => { const k = e.target.closest('[role=tab]'); if (k) pick($$('[role=tab]', keys).indexOf(k)); });
  keys.addEventListener('keydown', (e) => { const n = PEOPLE.length, d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); pick((cur + d + n) % n, true); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(e.key === 'Home' ? 0 : n - 1, true); } });

  /* Keys pressed from the keyboard dent the material too. */
  document.addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat || L.reduced) return; const el = e.target.closest && e.target.closest('.key,.y-cta,a.slab'); if (!el) return;
    const s = C.surfaces.find((s) => s.el.contains(el)); if (s) el.classList.contains('slab') ? s.tap(s.W / 2, s.Hh / 2, { rx: 200, ry: 90, D: 26 }) : s.tapEl(el, { D: 26 });
  });

  $('#url-mark').innerHTML = C.mark.svg(C.mark.of('Mara Lindqvist Fernhill Cold Chain'));
  $('#copy').addEventListener('click', async (e) => { const b = e.currentTarget.firstElementChild; try { await navigator.clipboard.writeText($('#snip').textContent); b.textContent = 'Copied'; $('#live').textContent = 'Script copied.'; } catch { const r = document.createRange(); r.selectNodeContents($('#snip')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Selected'; } setTimeout(() => (b.textContent = 'Copy'), 1800); });

  /* ---------- start ---------- */
  // Someone who pressed before gets their shape straight away, before the first paint.
  try { const p = JSON.parse(localStorage.getItem(KEY)); if (p && p.who && p.org) { p.who = String(p.who).slice(0, 22); p.org = String(p.org).slice(0, 28); reshape(p); swap(generic, yours); who.value = p.who; org.value = p.org; } } catch {}
  mail();

  function make(el, first, opts) {
    try { const s = new C.Surface(el, opts); C.surfaces.push(s); s.layout(); if (first) s.show(first); C.wake(); return s; } catch (err) { const c = $('.soft-canvas', el); c && c.remove(); el.classList.remove('is-live'); if (err.message !== 'no-webgl2') console.warn('Soft surface unavailable:', err.message); return null; }
  }
  const near = (el, fn) => { const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: '700px' }); io.observe(el); };
  const forced = matchMedia('(forced-colors: active)').matches || /[?&]nogl\b/.test(location.search);
  const fonts = Promise.race([Promise.all([document.fonts.load("600 60px 'Gothic Wide'"), document.fonts.load("400 18px 'Gothic'")]), new Promise((r) => setTimeout(r, 1500))]);
  if (!forced) fonts.then(() => {
    hero = make($('#top'), you ? yours : generic, { tail: 34, rise: true });
    if (hero) hero.onsettle = () => { $('#generic .card').style.opacity = ''; };
    near($('#board'), () => { board = make($('#board'), $('#v' + cur), { tail: 34 }); });
    near($('#last'), () => { last = make($('#last'), null, { tail: 34, lampZ: 420 }); });
    document.fonts.addEventListener && document.fonts.addEventListener('loadingdone', () => { if (you) fit(); C.surfaces.forEach((s) => s.W && s.read()); });
  });
  let rw = innerWidth; addEventListener('resize', () => { if (you && innerWidth !== rw) { rw = innerWidth; fit(); } });
  C.press = (a, b) => { who.value = a; org.value = b; form.requestSubmit(); };
})();
