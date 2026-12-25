/* The body of the material: a damped spring membrane on a coarse grid.
   It runs on the CPU (about 16k cells) so real DOM text can sample the same
   field the shader draws, and be pushed around by it.

   h   displacement of the skin, px        m   slow creep: what the foam "remembers"
   u   sideways stretch, px                r   how far each spot has become the next shape */
(function () {
  const C = (window.Churnaut = window.Churnaut || {});
  const STEP = 1 / 240;

  class Gel {
    constructor(opts) {
      this.o = Object.assign({ k: 230, c: 6.2, t: 4300, cv: 10, creep: 0.25, tau: 0.42, rim: 170, ku: 250, cu: 13, tu: 2600, kr: 190, cr: 14.5, tr: 900 }, opts);
      this.front = null; this.acc = 0; this.asleep = false; this.still = 0; this.rMean = 0;
    }
    resize(w, h, cell) {
      this.cell = cell; this.w = Math.ceil(w / cell) + 2; this.h = Math.ceil(h / cell) + 2;
      const n = this.w * this.h, f = () => new Float32Array(n);
      this.H = f(); this.HV = f(); this.M = f(); this.X = f(); this.XV = f(); this.Y = f(); this.YV = f(); this.R = f(); this.RV = f();
      this.tex = new Float32Array(n * 4); this.asleep = false;
    }
    wake() { this.asleep = false; this.still = 0; }

    advance(dt, pokes) {
      if (this.asleep && !this.front && !pokes.some((p) => p.moving)) return false;
      this.asleep = false;
      this.acc = Math.min(this.acc + dt, STEP * 9);
      let e = 0;
      while (this.acc >= STEP) { e = this.step(STEP, pokes); this.acc -= STEP; }
      if (e < 0.05 && !this.front && !pokes.some((p) => p.moving)) { if (++this.still > 12) { this.asleep = true; } } else this.still = 0;
      return true;
    }

    step(dt, pokes) {
      const { w, h, H, HV, M, X, XV, Y, YV, R, RV, o, cell } = this;
      const damp = Math.exp(-o.c * dt), dampU = Math.exp(-o.cu * dt), dampR = Math.exp(-o.cr * dt), mk = dt / o.tau;

      for (const p of pokes) this.contact(p, dt);

      const f = this.front;
      if (f) f.t += dt;
      let e = 0, rs = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
          const a = H[i], v = HV[i];
          const lap = H[i - 1] + H[i + 1] + H[i - w] + H[i + w] - 4 * a;
          const lv = HV[i - 1] + HV[i + 1] + HV[i - w] + HV[i + w] - 4 * v;
          HV[i] = (v + (-o.k * (a - M[i]) + o.t * lap + o.cv * lv) * dt) * damp;
          M[i] += (a * o.creep - M[i]) * mk;
          const ax = X[i], ay = Y[i];
          XV[i] = (XV[i] + (-o.ku * ax + o.tu * (X[i - 1] + X[i + 1] + X[i - w] + X[i + w] - 4 * ax)) * dt) * dampU;
          YV[i] = (YV[i] + (-o.ku * ay + o.tu * (Y[i - 1] + Y[i + 1] + Y[i - w] + Y[i + w] - 4 * ay)) * dt) * dampU;
          if (f) {
            // The impression travels outward; each spot springs to the new shape as it passes.
            const dx = x * cell - f.x, dy = y * cell - f.y;
            const q = (f.t - f.delay) * f.speed - Math.sqrt(dx * dx + dy * dy);
            let g = q / f.width; g = g < 0 ? 0 : g > 1 ? 1 : g; g = g * g * (3 - 2 * g);
            const b = R[i];
            RV[i] = (RV[i] + (o.kr * f.rate * (g - b) + o.tr * (R[i - 1] + R[i + 1] + R[i - w] + R[i + w] - 4 * b)) * dt) * dampR;
            const c = q / f.width; if (c > -0.6 && c < 0.6) HV[i] += f.swell * (1 - Math.abs(c) / 0.6) * dt;
            rs += b;
          }
          const n = HV[i], s = n < 0 ? -n : n; if (s > e) e = s; // read after forces balance
        }
      }
      for (let i = 0, n = H.length; i < n; i++) { H[i] += HV[i] * dt; X[i] += XV[i] * dt; Y[i] += YV[i] * dt; }
      if (f) { for (let i = 0, n = R.length; i < n; i++) R[i] += RV[i] * dt; this.rMean = rs / ((w - 2) * (h - 2)); }
      this.edges();
      return e;
    }

    edges() {
      const { w, h, H, X, Y, R } = this;
      for (const A of [H, X, Y, R]) {
        for (let x = 0; x < w; x++) { A[x] = A[x + w]; A[(h - 1) * w + x] = A[(h - 2) * w + x]; }
        for (let y = 0; y < h; y++) { A[y * w] = A[y * w + 1]; A[y * w + w - 1] = A[y * w + w - 2]; }
      }
    }

    /* A fingertip: one-sided (it can push, never pull), it displaces material
       into a rim, and it drags the skin sideways while it is down. */
    contact(p, dt) {
      if (Math.abs(p.depth) < 0.02 && !p.gx && !p.gy) return;
      const { w, h, H, HV, X, XV, Y, YV, cell } = this;
      const rx = p.rx || p.R, ry = p.ry || p.R, reach = 2.7;
      const x0 = Math.max(1, Math.floor((p.x - rx * reach) / cell)), x1 = Math.min(w - 2, Math.ceil((p.x + rx * reach) / cell));
      const y0 = Math.max(1, Math.floor((p.y - ry * reach) / cell)), y1 = Math.min(h - 2, Math.ceil((p.y + ry * reach) / cell));
      const kc = 3600, rim = (p.rim === undefined ? 1 : p.rim) * p.depth * (this.o.rim || 26);
      for (let y = y0; y <= y1; y++) for (let x = x0, i = y * w + x0; x <= x1; x++, i++) {
        const dx = (x * cell - p.x) / rx, dy = (y * cell - p.y) / ry, d2 = dx * dx + dy * dy;
        let a = 1 - d2 * 0.3; if (a > 0) {
          a = a * a * a;
          const t = -p.depth * a;
          if (H[i] > t) { HV[i] += (t - H[i]) * kc * a * dt; HV[i] *= 1 - Math.min(0.9, 34 * a * dt); }
          if (p.gx || p.gy) { XV[i] += (p.gx * a - X[i]) * 900 * a * dt; YV[i] += (p.gy * a - Y[i]) * 900 * a * dt; }
        }
        const d = Math.sqrt(d2) - 1.75; HV[i] += rim * Math.exp(-d * d * 5.5) * dt;
      }
    }

    kick(x, y, R, v) {
      const { w, h, HV, cell } = this; this.wake();
      const r = R * 2.2, x0 = Math.max(1, Math.floor((x - r) / cell)), x1 = Math.min(w - 2, Math.ceil((x + r) / cell));
      const y0 = Math.max(1, Math.floor((y - r) / cell)), y1 = Math.min(h - 2, Math.ceil((y + r) / cell));
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const dx = (i * cell - x) / R, dy = (j * cell - y) / R; HV[j * w + i] += v * Math.exp(-(dx * dx + dy * dy));
      }
    }

    sample(px, py, out) {
      const { w, h, H, X, Y, R, cell } = this;
      let fx = px / cell, fy = py / cell; fx = fx < 1 ? 1 : fx > w - 3 ? w - 3 : fx; fy = fy < 1 ? 1 : fy > h - 3 ? h - 3 : fy;
      const x = fx | 0, y = fy | 0; fx -= x; fy -= y;
      const i = y * w + x, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
      out.h = H[i] * a + H[i + 1] * b + H[i + w] * c + H[i + w + 1] * d;
      out.x = X[i] * a + X[i + 1] * b + X[i + w] * c + X[i + w + 1] * d;
      out.y = Y[i] * a + Y[i + 1] * b + Y[i + w] * c + Y[i + w + 1] * d;
      out.r = R[i] * a + R[i + 1] * b + R[i + w] * c + R[i + w + 1] * d;
      out.gx = (H[i + 1] - H[i - 1]) / (2 * cell); out.gy = (H[i + w] - H[i - w]) / (2 * cell);
      return out;
    }

    pack() {
      const { H, X, Y, R, tex } = this;
      for (let i = 0, j = 0, n = H.length; i < n; i++, j += 4) { tex[j] = H[i]; tex[j + 1] = X[i]; tex[j + 2] = Y[i]; tex[j + 3] = R[i]; }
      return tex;
    }
    settle() { this.R.fill(0); this.RV.fill(0); this.front = null; this.rMean = 0; }
  }
  C.Gel = Gel;
})();
