/* A soft slab. Reads relief straight from the DOM:
     data-raise="12"   this element's box rises 12px out of the material
     data-well="8"     ...or is pressed in
     data-join="28"    fuses with the previous block in the same layer
     data-ink="4"      its text is cast in the surface, raised 4px (the real text stays, selectable)
     data-float        small text that rides on the skin
     data-card         the hard, generic page lying on top
   Layers: anything inside [data-shape] belongs to that shape, the rest is permanent. */
(function () {
  const C = (window.Churnaut = window.Churnaut || {});
  const O = C.optics, L = C.light;
  const lin = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });

  C.palettes = {
    opal: { ground: '#e8ebe7', body: '#8dc2b1', deep: '#17594d', trans: '#ffab4a', pale: '#ffe2a2', ink: '#0b1f1b', card: '#f3f4f1', m: [40, 17, 1.75, 0.018], far: 0.7 },
  };

  class Surface {
    constructor(el, opts) {
      this.el = el; this.o = Object.assign({ palette: C.palettes.opal, material: 'opal', slabRim: 26, slabDepth: 30, tail: 0, lampZ: 380 }, opts);
      this.canvas = document.createElement('canvas'); this.canvas.className = 'soft-canvas'; this.canvas.setAttribute('aria-hidden', 'true');
      this.gel = new C.Gel(this.o.gel); this.pointers = new Map(); this.taps = []; this.floats = []; this.quality = 1; this.slow = 0;
      this.shape = null; this.next = null; this.queue = null; this.stamp = { v: 0, vel: 0, to: 0 }; this.card = null; this.visible = false; this.dirty = true;
      this.s = {}; this.time = 0; this.risen = this.o.rise && !L.reduced ? 0 : 1;
      const gl = (this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' }));
      if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('no-webgl2');
      this.build(); el.prepend(this.canvas); el.classList.add('is-live');
      this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.dead = true; el.classList.remove('is-live'); });
      this.canvas.addEventListener('webglcontextrestored', () => { this.dead = false; this.build(); el.classList.add('is-live'); this.layout(); });
      this.listen();
      new IntersectionObserver((es) => { this.visible = es[0].isIntersecting; if (this.visible) { this.dirty = true; C.wake && C.wake(); } }, { rootMargin: '120px' }).observe(el);
      new ResizeObserver(() => { clearTimeout(this.rt); this.rt = setTimeout(() => this.layout(), this.W ? 90 : 0); }).observe(el);
    }

    /* ---------- GL plumbing ---------- */
    build() {
      const gl = this.gl;
      gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); // must be asked for again after a context loss
      const prog = (fs) => {
        const p = gl.createProgram();
        for (const [t, s] of [[gl.VERTEX_SHADER, O.VERT], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
        gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
        const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, nm); }
        return { p, u };
      };
      this.P = { shape: prog(O.SHAPE), blur: prog(O.BLUR), height: prog(O.HEIGHT), light: prog(O.LIGHT), shade: prog(O.SHADE(O.materials[this.o.material])) };
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      this.blank = this.tex(1, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0])); this.T = null; this.simTex = null;
      for (const s of [this.fixed, this.shape, this.next]) if (s) s.ink = null;
      this.stampTex = null;
    }
    tex(w, h, i, f, t, d) {
      const gl = this.gl, x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, d || null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return x;
    }
    target(w, h, i, f, t) { const gl = this.gl, x = this.tex(w, h, i, f, t), b = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); return { x, b, w, h }; }
    free(t) { if (t) { this.gl.deleteTexture(t.x); this.gl.deleteFramebuffer(t.b); } }
    pass(P, t, set) {
      const gl = this.gl; gl.useProgram(P.p); gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.b : null); gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height);
      this.unit = 0; set(P.u, gl); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    bind(loc, x) { const gl = this.gl; if (loc === undefined) return; gl.activeTexture(gl.TEXTURE0 + this.unit); gl.bindTexture(gl.TEXTURE_2D, x || this.blank); gl.uniform1i(loc, this.unit++); }

    /* ---------- reading the DOM ---------- */
    pos(el) { let x = 0, y = 0, n = el; while (n && n !== this.el) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } return [x, y, el.offsetWidth, el.offsetHeight]; }
    layout() {
      if (this.dead) return;
      const w = this.el.clientWidth, h = this.el.clientHeight + this.o.tail; if (!w || !h) return;
      const dpr = Math.min(devicePixelRatio || 1, 2) * this.quality, gl = this.gl;
      this.canvas.style.height = h + 'px';
      this.W = w; this.Hh = h; this.dpr = dpr; this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      const s = (this.S = Math.min(1.25, Math.max(0.8, dpr * 0.75), Math.sqrt(1.7e6 / (w * h))));
      const tw = Math.round(w * s), th = Math.round(h * s), bw = Math.round(tw / 4), bh = Math.round(th / 4);
      if (this.T) Object.values(this.T).forEach((t) => this.free(t));
      const F = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT];
      this.T = { shape: this.target(tw, th, ...F), glow: this.target(tw, th, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), height: this.target(tw, th, ...F), b0: this.target(bw, bh, ...F), b1: this.target(bw, bh, ...F), light: this.target(tw, th, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE) };
      const cell = w < 700 ? 8 : 9.5;
      if (this.gel.cell !== cell || this.gel.w !== Math.ceil(w / cell) + 2 || this.gel.h !== Math.ceil(h / cell) + 2) {
        const done = this.next; this.gel.resize(w, h, cell); this.gel.settle(); if (done) this.commit();
        if (this.simTex) gl.deleteTexture(this.simTex); this.simTex = null;
      }
      if (!this.simTex) this.simTex = this.tex(this.gel.w, this.gel.h, gl.RGBA16F, gl.RGBA, gl.FLOAT, null);
      const sl = this.el.querySelector('[data-slab]') || this.el, b = sl === this.el ? [0, 0, w, this.el.clientHeight] : this.pos(sl);
      this.slab = [b[0], b[1], b[2], b[3], parseFloat(getComputedStyle(sl).borderTopLeftRadius) || 0];
      this.read(); this.dirty = true; C.wake && C.wake();
    }
    /* Re-measure every layer without touching the simulation. */
    read() {
      this.fixed = this.collect(this.el, null, this.fixed);
      if (this.shape) this.shape = this.collect(this.shape.el, this.shape.el, this.shape);
      if (this.next) this.next = this.collect(this.next.el, this.next.el, this.next);
      this.collectFloats(); this.shapeDirty = true; this.dirty = true;
    }
    collect(root, scope, old) {
      if (old) this.drop(old);
      const mine = (e) => e.closest('[data-shape]') === scope, blocks = [];
      const sel = '[data-raise],[data-well]', els = [...root.querySelectorAll(sel)]; if (scope && root.matches(sel)) els.unshift(root);
      for (const e of els) {
        if (!mine(e)) continue; const [x, y, w, h] = this.pos(e); if (!w) continue; const d = e.dataset, cs = getComputedStyle(e);
        blocks.push({ x: x + w / 2, y: y + h / 2, hw: w / 2, hh: h / 2, r: Math.min(parseFloat(cs.borderTopLeftRadius) || 0, w / 2, h / 2), rot: 0, height: d.well ? -d.well : +d.raise, edge: +(d.edge || 14), join: +(d.join || 0), crown: +(d.crown === undefined ? 0.3 : d.crown), lit: 'lit' in d, el: e });
      }
      const inks = [...root.querySelectorAll('[data-ink]')].filter(mine);
      if (!scope) for (const b of blocks) { const o = old && old.blocks.find((k) => k.el === b.el), set = this.heights && this.heights.get(b.el); if (set !== undefined) b.height = set; b.cur = o ? o.cur : this.o.rise && !L.reduced ? 0 : b.height; b.vel = o ? o.vel : 0; b.wait = o ? o.wait : 0.25 + (b.x + b.y) / 2600; }
      const s = { el: root, blocks, ink: inks.length ? this.cast(inks) : null, inkH: inks.length ? +inks[0].dataset.ink : 0, card: null };
      const c = root.querySelector('[data-card]'); if (c && mine(c)) { const [x, y, w, h] = this.pos(c); s.card = { el: c, x: x + w / 2, y: y + h / 2, hw: w / 2, hh: h / 2, r: parseFloat(getComputedStyle(c).borderTopLeftRadius) || 0, rot: ((+c.dataset.card || 0) * Math.PI) / 180 }; }
      return s;
    }
    /* Raise or sink a permanent block; it travels there on a spring. */
    setHeight(el, h) { (this.heights = this.heights || new Map()).set(el, h); const b = this.fixed && this.fixed.blocks.find((k) => k.el === el); if (b) { b.height = h; b.wait = 0; if (L.reduced) b.cur = h; } this.dirty = this.shapeDirty = true; C.wake(); }
    grow(dt) {
      let on = false; if (this.risen < 1) { this.risen = Math.min(1, this.risen + dt / 1.3); on = true; }
      for (const b of this.fixed ? this.fixed.blocks : []) {
        const d = b.height - b.cur; if (Math.abs(d) < 0.02 && Math.abs(b.vel) < 0.2) { b.cur = b.height; continue; }
        on = this.shapeDirty = true; if ((b.wait -= dt) > 0) continue; b.vel += (d * 200 - b.vel * 13) * dt; b.cur += b.vel * dt;
      }
      return on;
    }
    drop(s) { if (s.ink) { this.gl.deleteTexture(s.ink.x); this.free(s.ink.b); s.ink = null; } }
    collectFloats() {
      this.floats = [];
      for (const e of this.el.querySelectorAll('[data-float]')) { const sh = e.closest('[data-shape]'), [x, y, w, h] = this.pos(e); if (w) this.floats.push({ el: e, x: x + w / 2, y: y + h / 2, shape: sh }); }
    }

    /* Rasterise real DOM text, glyph by glyph where the browser put it. */
    cast(els) {
      const base = this.el.getBoundingClientRect(), glyphs = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const cv = (this.cv = this.cv || document.createElement('canvas')), cx = cv.getContext('2d', { willReadFrequently: false }), rg = document.createRange();
      for (const el of els) {
        const saved = []; for (let n = el; n && n !== this.el; n = n.parentElement) if (n.style.transform) { saved.push([n, n.style.transform]); n.style.transform = 'none'; }
        if (el.dataset.mark) { const [X, Y, W, H] = this.pos(el); glyphs.push({ d: new Path2D(el.dataset.mark), x: X, y: Y, k: W / 4 }); x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X + W); y1 = Math.max(y1, Y + H); continue; }
        const cs = getComputedStyle(el), font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; cx.font = font; const m = cx.measureText('Hg');
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) { const t = n.data; for (let i = 0; i < t.length; i++) { if (/\s/.test(t[i])) continue; const cp = t.codePointAt(i) > 0xffff ? 2 : 1; rg.setStart(n, i); rg.setEnd(n, i + cp); const r = rg.getBoundingClientRect(); if (r.width) { const g = { c: t.substr(i, cp), x: r.left - base.left, y: r.top - base.top + (r.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent, f: font }; glyphs.push(g); x0 = Math.min(x0, r.left - base.left); y0 = Math.min(y0, r.top - base.top); x1 = Math.max(x1, r.right - base.left); y1 = Math.max(y1, r.bottom - base.top); } i += cp - 1; } }
        for (const [a, b] of saved) a.style.transform = b;
      }
      if (!glyphs.length) return null;
      const pad = 16; return this.mask(Math.floor(x0 - pad), Math.floor(y0 - pad), Math.ceil(x1 - x0 + pad * 2), Math.ceil(y1 - y0 + pad * 2), (c) => { for (const g of glyphs) { if (g.d) { c.save(); c.translate(g.x, g.y); c.scale(g.k, g.k); c.fill(g.d); c.restore(); } else { c.font = g.f; c.fillText(g.c, g.x, g.y); } } }, +(els[0].dataset.bevel || 1));
    }
    mask(x, y, w, h, draw, soft) {
      const gl = this.gl, cv = (this.cv = this.cv || document.createElement('canvas')), k = this.dpr; cv.width = Math.ceil(w * k); cv.height = Math.ceil(h * k);
      const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); c.setTransform(k, 0, 0, k, -x * k, -y * k); c.fillStyle = '#fff'; c.textBaseline = 'alphabetic'; draw(c); c.setTransform(1, 0, 0, 1, 0, 0);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, cv);
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
      const bs = Math.max(1, Math.min(k, 1.5)), bw = Math.ceil(w * bs), bh = Math.ceil(h * bs), F = [gl.R16F, gl.RED, gl.HALF_FLOAT], a = this.target(bw, bh, ...F), b = this.target(bw, bh, ...F); // 8 bits would terrace the slopes
      // Several tight passes instead of one sparse one, or the shoulder shows its samples.
      const n = Math.max(1, Math.ceil((soft * bs) ** 2)), st = (soft * bs) / Math.sqrt(n); let src = t;
      for (let i = 0; i < n; i++) {
        this.pass(this.P.blur, a, (u) => { this.bind(u.uT, src); gl.uniform2f(u.uD, st / bw, 0); gl.uniform2f(u.uR, bw, bh); });
        this.pass(this.P.blur, b, (u) => { this.bind(u.uT, a.x); gl.uniform2f(u.uD, 0, st / bh); gl.uniform2f(u.uR, bw, bh); }); src = b.x;
      }
      this.free(a); return { x: t, b, rect: [x, y, cv.width / k, cv.height / k], w: bw, h: bh };
    }
    setStamp(x, y, size, draw) { if (this.stampTex) { this.gl.deleteTexture(this.stampTex.x); this.free(this.stampTex.b); } const p = 30; this.stampTex = this.mask(x - size / 2 - p, y - size / 2 - p, size + p * 2, size + p * 2, draw, 3); }

    /* ---------- changing shape ---------- */
    show(el) { if (this.shape) { this.drop(this.shape); if (this.shape.el !== el) this.shape.el.classList.remove('on'); } el.classList.add('on'); this.shape = this.collect(el, el); this.shapeDirty = this.dirty = true; this.collectFloats(); }
    morph(el, x, y, o) {
      o = Object.assign({ speed: 900, width: 220, delay: 0, rate: 1, swell: 900 }, o);
      if (this.next) {
        if (this.next.el === el) { this.queue = null; return; }
        // Already on the way somewhere else: hurry that along, then go. Latest press wins.
        this.queue = [el, x, y, o]; const f = this.gel.front; f.delay = Math.min(f.delay, f.t); f.speed = Math.max(f.speed, 9000); f.rate = 3.2; this.end = this.time + 0.2; return;
      }
      if (this.shape && this.shape.el === el) return; this.end = 0;
      el.classList.add('on'); this.next = this.collect(el, el); this.collectFloats(); this.shapeDirty = true;
      if (L.reduced) { this.commit(); C.wake(); return; } this.gel.R.fill(0); this.gel.RV.fill(0);
      this.gel.front = { x, y, t: 0, delay: o.delay, speed: o.speed, width: o.width, rate: o.rate, swell: o.swell }; this.gel.wake(); C.wake && C.wake();
      this.far = Math.max(Math.hypot(x, y), Math.hypot(this.W - x, y), Math.hypot(x, this.Hh - y), Math.hypot(this.W - x, this.Hh - y));
    }
    commit() {
      this.swallow = null;
      const old = this.shape; if (this.next) { this.shape = this.next; this.next = null; if (old) { this.drop(old); old.el.classList.remove('on'); } this.collectFloats(); }
      this.gel.settle(); this.shapeDirty = this.dirty = true; this.onsettle && this.onsettle(this.shape);
      if (this.queue) { const q = this.queue; this.queue = null; this.morph(...q); }
    }

    /* ---------- touch ---------- */
    listen() {
      const at = (e) => { const r = this.el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      const el = this.el, P = this.pointers, soft = matchMedia('(pointer:coarse)').matches ? 0.86 : 1;
      const put = (id, x, y, down) => {
        let p = P.get(id); if (!p) { p = { x, y, tx: x, ty: y, depth: 0, dv: 0, to: 0, R: 62, gx: 0, gy: 0, rim: 1 }; P.set(id, p); }
        if (down === true) { p.down = true; p.x = x; p.y = y; p.gx = p.gy = 0; p.born = this.time; }
        if (p.down) { p.gx += x - p.tx; p.gy += y - p.ty; const g = Math.hypot(p.gx, p.gy), lim = 34; if (g > lim) { p.gx *= lim / g; p.gy *= lim / g; } }
        p.tx = x; p.ty = y; p.over = true; if (!L.reduced) this.gel.wake(); C.wake && C.wake(); return p;
      };
      el.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; const [x, y] = at(e); put('m', x, y); }, { passive: true });
      el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') return; const [x, y] = at(e), p = put('m', x, y, true); p.noDrag = !!e.target.closest('[data-ink],p,input,label'); });
      addEventListener('pointerup', () => { const p = P.get('m'); if (p && p.down) { p.down = false; } });
      el.addEventListener('pointerleave', () => { const p = P.get('m'); if (p) { p.over = p.down = false; C.wake(); } });
      const t = (down) => (e) => { for (const c of e.changedTouches) { const [x, y] = at(c); put(c.identifier, x, y, down ? true : undefined).touch = true; } };
      el.addEventListener('touchstart', t(true), { passive: true }); el.addEventListener('touchmove', t(false), { passive: true });
      const up = (e) => { for (const c of e.changedTouches) { const p = P.get(c.identifier); if (p) { p.down = p.over = false; } } C.wake(); }; el.addEventListener('touchend', up, { passive: true }); el.addEventListener('touchcancel', up, { passive: true });
      this.soft = soft;
    }
    /* A press that did not come from a finger: keyboard, typing, choreography. */
    tap(x, y, o) { const p = Object.assign({ x, y, R: 50, D: 20, hold: 0.12, depth: 0, dv: 0, t: 0, rim: 1 }, o); this.taps.push(p); this.gel.wake(); C.wake && C.wake(); return p; }
    tapEl(el, o) { const [x, y, w, h] = this.pos(el); return this.tap(x + w / 2, y + h / 2, Object.assign({ rx: Math.max(34, Math.min(w * 0.5, 110)), ry: Math.max(30, Math.min(h * 0.55, 80)) }, o)); }

    kick(x, y, R, v) { this.gel.kick(x, y, R, v); C.wake(); }

    hands(dt) {
      const out = [];
      for (const [id, p] of this.pointers) {
        const card = this.onCard(p.tx, p.ty);
        p.to = L.reduced ? 0 : p.down ? 36 * this.soft * (1 + Math.min(0.22, (this.time - p.born) * 0.16)) : p.over ? 4.2 : 0;
        if (card) p.to *= 0.55;
        p.R += ((p.down ? 62 : 74) * (card ? 1.9 : 1) - p.R) * Math.min(1, dt * 16);
        const w = p.down ? 34 : p.depth > p.to + 1 ? 62 : 15; p.dv += ((p.to - p.depth) * w * w - 2 * w * p.dv) * dt; p.depth += p.dv * dt; if (p.depth < 0) p.depth = p.dv = 0;
        const k = 1 - Math.exp(-dt * (p.down ? 26 : 13)); const mx = (p.tx - p.x) * k, my = (p.ty - p.y) * k; p.x += mx; p.y += my;
        if (!p.down || p.noDrag) { const z = Math.exp(-dt * 18); p.gx *= z; p.gy *= z; if (Math.abs(p.gx) + Math.abs(p.gy) < 0.2) p.gx = p.gy = 0; }
        p.moving = Math.abs(mx) + Math.abs(my) > 0.05 || Math.abs(p.to - p.depth) > 0.15 || p.down;
        if (!p.over && p.depth < 0.05) { this.pointers.delete(id); continue; }
        out.push(p);
      }
      this.taps = this.taps.filter((p) => { p.t += dt; const to = p.t < p.hold ? p.D : 0; const w = to ? 32 : 60; p.dv += ((to - p.depth) * w * w - 2 * w * p.dv) * dt; p.depth += p.dv * dt; if (p.depth < 0) p.depth = p.dv = 0; p.moving = true; out.push(p); return p.t < p.hold || p.depth > 0.1; });
      return out;
    }
    onCard(x, y) { const c = this.card; if (!c || c.shrink > 1) return false; const dx = x - c.x, dy = y - c.y, a = c.rot, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a); return Math.abs(u) < c.hw && Math.abs(v) < c.hh; }

    /* ---------- one frame ---------- */
    frame(dt) {
      if (!this.W || this.dead || !this.visible || !this.T) return false;
      const grew = this.fixed && this.grow(dt);
      const hands = this.hands(dt), live = grew || hands.some((p) => p.moving) || !this.gel.asleep || this.gel.front || this.dirty || this.stamp.v > 0.02 || this.stamp.to;
      this.time += dt; if (!live && !L.moved && this.scrolled === scrollY) return false;
      this.scrolled = scrollY;
      const st = this.stamp; if (st.to || Math.abs(st.v) > 0.01) { const w = st.to ? 22 : 7.5, z = 1; st.vel += ((st.to - st.v) * w * w - 2 * z * w * st.vel) * dt; st.v += st.vel * dt; }
      this.gel.advance(dt, hands);
      if (this.gel.front && (this.end ? this.time > this.end : this.gel.front.t - this.gel.front.delay > (this.far + this.gel.front.width) / this.gel.front.speed + 0.55)) this.commit();
      this.ride(); this.draw(); this.dirty = false;
      return true;
    }

    /* Real DOM nodes ride on the field the shader draws. */
    ride() {
      const s = this.s, g = this.gel, A = this.shape && this.shape.el, B = this.next && this.next.el;
      const c = this.shape && this.shape.card;
      if (c) {
        const a = Math.cos(c.rot), b = Math.sin(c.rot), e = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([u, v]) => { const X = c.x + (u * c.hw * a - v * c.hh * b) * 0.86, Y = c.y + (u * c.hw * b + v * c.hh * a) * 0.86; const q = g.sample(X, Y, {}); return [X - c.x, Y - c.y, q.h, q.x, q.y, q.r]; });
        let z = 0, zx = 0, zy = 0, xx = 0, yy = 0, ux = 0, uy = 0; for (const q of e) { z += q[2] / 5; zx += q[0] * q[2]; zy += q[1] * q[2]; xx += q[0] * q[0]; yy += q[1] * q[1]; ux += q[3] / 5; uy += q[4] / 5; }
        const r = e[4][5], sw = this.swallow ? Math.min(1, Math.max(0, (this.time - this.swallow.at) / this.swallow.dur)) : 0, sink = Math.max(sw * sw * (3 - 2 * sw), Math.min(1, Math.max(0, r / 0.5))); c.shrink = Math.pow(sink, 1.5) * (Math.min(c.hw, c.hh) + 30);
        this.card = { x: c.x + ux, y: c.y + uy, hw: c.hw, hh: c.hh, r: c.r, rot: c.rot, z: z - sink * 34, gx: zx / xx, gy: zy / yy, shrink: c.shrink };
        c.el.style.transform = `translate3d(${ux.toFixed(2)}px,${uy.toFixed(2)}px,0) rotate(${(c.rot * 180) / Math.PI}deg) scale(${(1 + z * 0.0011).toFixed(4)})`; c.el.style.opacity = Math.max(0, 1 - sink * 2.4).toFixed(3);
      } else this.card = null;
      for (const f of this.floats) {
        const mine = !f.shape || f.shape === A || f.shape === B; if (!mine) continue;
        g.sample(f.x, f.y, s); const o = !f.shape ? 1 : f.shape === B ? Math.min(1, Math.max(0, (s.r - 0.45) / 0.4)) : B ? Math.min(1, Math.max(0, 1 - (s.r - 0.08) / 0.3)) : 1;
        f.el.style.transform = `translate3d(${(s.x - s.gx * 15).toFixed(2)}px,${(s.y - s.gy * 15).toFixed(2)}px,0) scale(${(1 + s.h * 0.0022).toFixed(4)})`;
        if (f.shape) f.el.style.opacity = o.toFixed(3);
      }
    }

    draw() {
      const gl = this.gl, T = this.T, g = this.gel, p = this.o.palette, S = this.S, k = this.slab, z = [0, 0, 0, 0];
      const F = this.fixed || {}, A = this.shape || {}, B = this.next || {}, ink = [F.ink, A.ink, B.ink], rect = (i) => (ink[i] ? ink[i].rect : z);
      if (this.shapeDirty) {
        const all = [[F, 0], [A, 1], [B, 2]].flatMap(([s, l]) => (s.blocks || []).map((b, i, a) => [b, l, !(a[i + 1] && a[i + 1].join)])).slice(0, 36);
        const a = new Float32Array(144), b = new Float32Array(144), c = new Float32Array(144);
        all.forEach(([t, l, end], i) => { a.set([t.x, t.y, t.hw, t.hh], i * 4); b.set([t.r, t.rot, t.cur === undefined ? t.height : t.cur, t.edge], i * 4); c.set([l, t.join, end ? 1 : 0, t.lit ? -Math.max(t.crown, 0.01) : t.crown], i * 4); });
        for (const [t, on] of [[T.shape, 0], [T.glow, 1]]) this.pass(this.P.shape, t, (u) => { gl.uniform1f(u.uGlow, on); gl.uniform4fv(u.uA, a); gl.uniform4fv(u.uB, b); gl.uniform4fv(u.uC, c); gl.uniform1i(u.uN, all.length); gl.uniform1f(u.uS, S); }); this.shapeDirty = false;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.simTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, g.w, g.h, gl.RGBA, gl.FLOAT, g.pack());
      const common = (u) => {
        const c = this.card; gl.uniform2f(u.uRes, this.W, this.Hh); gl.uniform4f(u.uSlab, k[0], k[1], k[2], k[3]); gl.uniform3f(u.uSlabR, k[4], this.o.slabRim, this.o.slabDepth);
        gl.uniform4f(u.uCard, ...(c ? [c.x, c.y, c.hw, c.hh] : z)); gl.uniform4f(u.uCardB, ...(c ? [c.r, c.rot, 7, c.shrink] : z)); gl.uniform4f(u.uCardT, ...(c ? [c.z, c.gx, c.gy, 1] : z)); gl.uniform1f(u.uS, S);
        for (let i = 0; i < 3; i++) if (u['uR' + i]) gl.uniform4f(u['uR' + i], ...rect(i));
      };
      this.pass(this.P.height, T.height, (u) => {
        common(u); this.bind(u.uSim, this.simTex); this.bind(u.uShape, T.shape.x); for (let i = 0; i < 3; i++) this.bind(u['uI' + i], ink[i] && ink[i].b.x);
        this.bind(u.uStampT, this.stampTex && this.stampTex.b.x); gl.uniform4f(u.uStampR, ...(this.stampTex ? this.stampTex.rect : z)); gl.uniform1f(u.uStamp, this.stampTex ? this.stamp.v : 0);
        gl.uniform3f(u.uGrid, g.w, g.h, g.cell); const up = 1 - Math.pow(1 - this.risen, 3); gl.uniform3f(u.uInkH, (F.inkH || 0) * up, A.inkH || 0, B.inkH || 0);
      });
      const bl = (src, dst, x, y) => this.pass(this.P.blur, dst, (u) => { this.bind(u.uT, src.x); gl.uniform2f(u.uD, x / dst.w, y / dst.h); gl.uniform2f(u.uR, dst.w, dst.h); });
      bl(T.height, T.b1, 0.7, 0); bl(T.b1, T.b0, 0, 0.7); bl(T.b0, T.b1, 1.3, 0); bl(T.b1, T.b0, 0, 1.3);
      const r = this.canvas.getBoundingClientRect(), lx = L.x - r.left, ly = L.y - r.top, lz = this.o.lampZ;
      this.pass(this.P.light, T.light, (u) => { this.bind(u.uH, T.height.x); this.bind(u.uBl, T.b0.x); gl.uniform2f(u.uTR, T.height.w, T.height.h); gl.uniform1f(u.uS, S); gl.uniform3f(u.uL, lx, ly, lz); gl.uniform1f(u.uSoft, 3.2); });
      this.pass(this.P.shade, null, (u) => {
        common(u); this.bind(u.uH, T.height.x); this.bind(u.uBl, T.b0.x); this.bind(u.uLi, T.light.x); this.bind(u.uGl, T.glow.x); for (let i = 0; i < 3; i++) this.bind(u['uI' + i], ink[i] && ink[i].x);
        gl.uniform2f(u.uTR, T.height.w, T.height.h); gl.uniform1f(u.uDpr, this.canvas.width / this.W); gl.uniform1f(u.uTime, this.time % 10); gl.uniform3f(u.uL, lx, ly, lz); gl.uniform1f(u.uReach, this.o.reach || Math.max(620, L.vw * 0.62));
        for (const [n, c] of [['uGround', p.ground], ['uBody', p.body], ['uDeep', p.deep], ['uTrans', p.trans], ['uPale', p.pale || p.trans], ['uInk', p.ink], ['uCardC', p.card]]) if (u[n]) gl.uniform3f(u[n], ...lin(c));
        this.bind(u.uStampT, this.stampTex && this.stampTex.b.x); gl.uniform4f(u.uStampR, ...(this.stampTex ? this.stampTex.rect : z)); gl.uniform1f(u.uStampK, Math.min(1, Math.max(0, this.stamp.v / 40)));
        gl.uniform4f(u.uM, ...p.m); if (u.uHot) gl.uniform4f(u.uHot, p.far || 0.75, 0, 0, 0);
      });
    }

    /* If frames run long, give up pixels before giving up smoothness. */
    pace(ms) { if (ms > 21) { if (++this.slow > 40 && this.quality > 0.5) { this.quality = Math.max(0.5, this.quality - 0.2); this.slow = 0; this.layout(); } } else this.slow = Math.max(0, this.slow - 0.5); }
  }
  C.Surface = Surface;

  /* One clock for every slab. Sleeps completely when nothing moves. */
  const all = (C.surfaces = []); let last = 0, on = false, idle = 0;
  function tick(now) {
    const ms = Math.min(80, now - last), dt = Math.min(0.034, ms / 1000); last = now;
    const lm = L.update(dt); let any = lm; for (const s of all) if (s.frame(dt)) { any = true; if (idle === 0) s.pace(ms); }
    if (lm || L.dirty) { L.paint(); L.dirty = false; }
    for (const f of C.springs || []) if (f(dt)) any = true;
    idle = any ? 0 : idle + 1; if (idle > 20) { on = false; return; } requestAnimationFrame(tick);
  }
  C.wake = function () { if (!on) { on = true; idle = 1; last = performance.now(); requestAnimationFrame(tick); } };
  for (const e of ['pointermove', 'pointerdown', 'touchstart', 'touchmove', 'scroll', 'resize', 'keydown']) addEventListener(e, C.wake, { passive: true });
})();
