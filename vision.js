/* Reads a garment photo: background, colour, and (with an in-browser CLIP model) type and pattern.
   Photos never leave the browser; only the model files are downloaded. */
(function () {
  'use strict';
  const { rgbToLab } = Engine;
  const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1';
  const MODEL = 'Xenova/clip-vit-base-patch32';

  const toBlob = (cv, type, q) => new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('encode'))), type, q));
  const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

  async function decode(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }

  /* Flood-fill in from the edges when the backdrop is one even colour. Returns null when it isn't. */
  function cutMask(px, w, h) {
    const n = w * h, lab = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) lab.set(rgbToLab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]), i * 3);
    const edge = [];
    for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
    for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1);
    const med = [0, 1, 2].map((c) => edge.map((i) => lab[i * 3 + c]).sort((a, b) => a - b)[edge.length >> 1]);
    const far = (i) => Math.hypot((lab[i * 3] - med[0]) * 0.8, lab[i * 3 + 1] - med[1], lab[i * 3 + 2] - med[2]);
    if (edge.filter((i) => far(i) < 14).length / edge.length < 0.8) return null;
    const bg = new Uint8Array(n), stack = edge.filter((i) => far(i) < 14);
    for (const i of stack) bg[i] = 1;
    const go = (from, i) => {
      if (bg[i]) return;
      const step = Math.hypot(lab[i * 3] - lab[from * 3], lab[i * 3 + 1] - lab[from * 3 + 1], lab[i * 3 + 2] - lab[from * 3 + 2]);
      if (far(i) < 13 && step < 5) { bg[i] = 1; stack.push(i); }
    };
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      if (x) go(i, i - 1);
      if (x < w - 1) go(i, i + 1);
      if (i >= w) go(i, i - w);
      if (i < n - w) go(i, i + w);
    }
    let gone = 0, mid = 0, midAll = 0;
    for (let i = 0; i < n; i++) {
      gone += bg[i];
      const x = i % w, y = (i / w) | 0;
      if (x > w * 0.35 && x < w * 0.65 && y > h * 0.35 && y < h * 0.65) { midAll++; mid += bg[i]; }
    }
    // If most of the middle vanished, the garment matched its backdrop: keep the whole photo.
    if (gone / n < 0.1 || gone / n > 0.93 || mid / midAll > 0.6) return null;
    return bg;
  }

  function mainColour(px, w, h, bg) {
    const pts = [];
    const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 6000)));
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
      const i = y * w + x, dx = (x / w - 0.5) / 0.3, dy = (y / h - 0.5) / 0.32;
      if (bg ? bg[i] || px[i * 4 + 3] < 200 : dx * dx + dy * dy > 1) continue;
      const rgb = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
      pts.push({ rgb, lab: rgbToLab(...rgb) });
    }
    if (!pts.length) return '#85888c';
    const dist = (a, b) => Math.hypot((a[0] - b[0]) * 0.6, a[1] - b[1], a[2] - b[2]);
    // k-means from spread-out seeds
    let cs = [pts[0].lab];
    while (cs.length < 5) {
      let far = pts[0], fd = -1;
      for (const p of pts) { const d = Math.min(...cs.map((c) => dist(c, p.lab))); if (d > fd) { fd = d; far = p; } }
      if (fd < 8) break;
      cs.push(far.lab);
    }
    let groups;
    for (let r = 0; r < 10; r++) {
      groups = cs.map(() => []);
      for (const p of pts) { let b = 0, bd = 1e9; cs.forEach((c, k) => { const d = dist(c, p.lab); if (d < bd) { bd = d; b = k; } }); groups[b].push(p); }
      cs = groups.map((g, k) => (g.length ? [0, 1, 2].map((c) => g.reduce((s, p) => s + p.lab[c], 0) / g.length) : cs[k]));
    }
    const big = groups.sort((a, b) => b.length - a.length)[0];
    const med = [0, 1, 2].map((c) => big.map((p) => p.rgb[c]).sort((a, b) => a - b)[big.length >> 1]);
    return '#' + med.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /* file -> {photo, cut|null, color} */
  async function prepare(file) {
    const img = await decode(file);
    const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const cv = makeCanvas(w, h), cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h);
    cx.drawImage(img, 0, 0, w, h);
    const photo = await toBlob(cv, 'image/jpeg', 0.88);
    const data = cx.getImageData(0, 0, w, h), px = data.data;
    const bg = cutMask(px, w, h);
    const color = mainColour(px, w, h, bg);
    let cut = null;
    if (bg) {
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      const solid = (i) => !bg[i];
      for (let i = 0; i < w * h; i++) {
        const x = i % w, y = (i / w) | 0;
        if (bg[i]) { px[i * 4 + 3] = 0; continue; }
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        // soften the outline by how many neighbours are garment
        let c = 0, t = 0;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) { t++; if (solid(yy * w + xx)) c++; }
        if (c < t) px[i * 4 + 3] = Math.round((255 * c) / t * 0.9);
      }
      cx.putImageData(data, 0, 0);
      const cw = x1 - x0 + 1, ch = y1 - y0 + 1, out = makeCanvas(cw, ch);
      out.getContext('2d').drawImage(cv, x0, y0, cw, ch, 0, 0, cw, ch);
      cut = await toBlob(out, 'image/png');
    }
    return { photo, cut, color };
  }

  /* ---------- recogniser ----------
     CLIP compares the photo with a sentence per garment type. The sentences never change, so their
     vectors ship in labels.js (made by tools/labels.html) and only the image half is downloaded. */
  let loading = null;
  function load(onProgress) {
    if (!loading) {
      loading = (async () => {
        const { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } = await import(LIB);
        env.allowLocalModels = false;
        const files = {};
        const progress_callback = (p) => {
          if (p.status !== 'progress' || !p.total) return;
          files[p.file] = [p.loaded, p.total];
          const v = Object.values(files);
          if (onProgress) onProgress(v.reduce((s, f) => s + f[0], 0), v.reduce((s, f) => s + f[1], 0));
        };
        const [processor, model] = await Promise.all([
          AutoProcessor.from_pretrained(MODEL),
          CLIPVisionModelWithProjection.from_pretrained(MODEL, { dtype: 'q8', progress_callback }),
        ]);
        return { processor, model, RawImage };
      })();
      loading.catch(() => { loading = null; });
    }
    return loading;
  }
  function closest(vec, set) {
    const keys = Object.keys(set), raw = keys.map((k) => 100 * set[k].reduce((s, v, i) => s + v * vec[i], 0));
    const top = Math.max(...raw), ex = raw.map((r) => Math.exp(r - top)), sum = ex.reduce((x, y) => x + y, 0);
    return keys.map((key, i) => ({ key, sure: ex[i] / sum })).sort((x, y) => y.sure - x.sure);
  }
  async function recognise(blob, onProgress) {
    const { processor, model, RawImage } = await load(onProgress);
    // .rgb(): a leftover alpha channel would scramble the model's input
    const { image_embeds } = await model(await processor((await RawImage.fromBlob(blob)).rgb()));
    const v = Array.from(image_embeds.data), len = Math.hypot(...v), unit = v.map((x) => x / len);
    const types = closest(unit, LABELS.types), pat = closest(unit, LABELS.patterns)[0];
    return { type: types[0].key, sure: types[0].sure, pattern: pat.sure > 0.5 ? pat.key : 'plain', ranked: types.slice(0, 3) };
  }

  window.Vision = { prepare, recognise };
})();
