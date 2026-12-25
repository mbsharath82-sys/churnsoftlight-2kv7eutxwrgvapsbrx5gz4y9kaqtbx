/* Every person gets a mark: cells on a 4x4 grid, fused and rounded, grown from a
   seed. Churnaut's own C is drawn by the same code, so visitors' marks are its siblings. */
(function () {
  const C = (window.Churnaut = window.Churnaut || {});
  function rng(str) { let h = 2166136261; for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return () => { h += 0x6d2b79f5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function grow(seed, n) {
    const r = rng(seed.trim().toLowerCase());
    for (let tries = 0; tries < 60; tries++) {
      const on = new Set(), size = 8 + Math.floor(r() * 3); let at = [1 + Math.floor(r() * 2), 1 + Math.floor(r() * 2)]; on.add(at[1] * n + at[0]);
      let guard = 0; while (on.size < size && guard++ < 200) { const k = [...on][Math.floor(r() * on.size)], d = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)], x = (k % n) + d[0], y = Math.floor(k / n) + d[1]; if (x < 0 || y < 0 || x >= n || y >= n) continue; on.add(y * n + x); }
      const xs = [...on].map((k) => k % n), ys = [...on].map((k) => Math.floor(k / n));
      let solid = 0; for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) if ([0, 1, n, n + 1].every((o) => on.has(y * n + x + o))) solid++;
      if (Math.max(...xs) - Math.min(...xs) === 3 && Math.max(...ys) - Math.min(...ys) === 3 && solid <= 1) return on;
    }
    return new Set([1, 2, 4, 5, 9, 10, 11, 14]);
  }

  /* SVG path in unit cells. Outer corners round off, inner corners get a fillet. */
  function path(on, n, r = 0.5, f = 0.36) {
    const has = (x, y) => x >= 0 && y >= 0 && x < n && y < n && on.has(y * n + x); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const L = has(x - 1, y), R = has(x + 1, y), T = has(x, y - 1), B = has(x, y + 1);
      if (has(x, y)) {
        const a = !L && !T ? r : 0, b = !R && !T ? r : 0, c = !R && !B ? r : 0, e = !L && !B ? r : 0;
        d += `M${x + a} ${y}H${x + 1 - b}` + (b ? `A${r} ${r} 0 0 1 ${x + 1} ${y + b}` : '') + `V${y + 1 - c}` + (c ? `A${r} ${r} 0 0 1 ${x + 1 - c} ${y + 1}` : '') + `H${x + e}` + (e ? `A${r} ${r} 0 0 1 ${x} ${y + 1 - e}` : '') + `V${y + a}` + (a ? `A${r} ${r} 0 0 1 ${x + a} ${y}` : '') + 'Z';
      } else {
        if (L && T && has(x - 1, y - 1)) d += `M${x} ${y}H${x + f}A${f} ${f} 0 0 0 ${x} ${y + f}Z`;
        if (R && T && has(x + 1, y - 1)) d += `M${x + 1} ${y}V${y + f}A${f} ${f} 0 0 0 ${x + 1 - f} ${y}Z`;
        if (R && B && has(x + 1, y + 1)) d += `M${x + 1} ${y + 1}H${x + 1 - f}A${f} ${f} 0 0 0 ${x + 1} ${y + 1 - f}Z`;
        if (L && B && has(x - 1, y + 1)) d += `M${x} ${y + 1}V${y + 1 - f}A${f} ${f} 0 0 0 ${x + f} ${y + 1}Z`;
      }
    }
    return d.replace(/\d+\.\d{3,}/g, (v) => +(+v).toFixed(2));
  }
  C.mark = {
    of: (seed) => path(grow(seed, 4), 4),
    seed: rng,
    svg: (d, cls) => `<svg class="${cls || 'mark'}" viewBox="0 0 4 4" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`,
    logo: path(new Set([0, 1, 2, 3, 6, 7, 8]), 3),
  };
})();
