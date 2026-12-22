/* Almirah styling engine: pure logic, no DOM. Runs in the browser and in Node (tests). */
(function (root) {
  'use strict';

  // slot, formality 1 (gym) to 5 (formal), warmth 0 to 3
  const T = (label, slot, formality, warmth, prompt, extra) => ({ label, slot, formality, warmth, prompt, ...extra });
  const TYPES = {
    tshirt: T('T-shirt', 'top', 2, 1, 'a crew neck t-shirt', { sport: 1 }),
    tank: T('Tank top', 'top', 1, 0, 'a sleeveless tank top', { sport: 1 }),
    polo: T('Polo shirt', 'top', 2.8, 1, 'a collared polo shirt with buttons at the neck'),
    shirt: T('Shirt', 'top', 3.6, 1, 'a button-up shirt with a collar'),
    blouse: T('Blouse', 'top', 3.3, 1, "a women's blouse"),
    sweater: T('Sweater', 'top', 2.8, 3, 'a knitted sweater'),
    hoodie: T('Hoodie', 'top', 1.8, 3, 'a hoodie sweatshirt', { sport: 1 }),
    kurta: T('Kurta', 'top', 3.2, 1, 'an Indian kurta tunic', { festive: 1 }),
    jeans: T('Jeans', 'bottom', 2.4, 2, 'a pair of denim jeans'),
    chinos: T('Chinos', 'bottom', 3, 1.5, 'a pair of cotton chino pants'),
    trousers: T('Formal trousers', 'bottom', 4, 1.5, 'a pair of formal dress trousers'),
    joggers: T('Joggers', 'bottom', 1.4, 2, 'a pair of jogger sweatpants', { sport: 1 }),
    leggings: T('Leggings', 'bottom', 1.5, 1, 'a pair of leggings', { sport: 1 }),
    shorts: T('Shorts', 'bottom', 1.5, 0, 'a pair of shorts', { sport: 1 }),
    skirt: T('Skirt', 'bottom', 3, 0.5, 'a skirt'),
    salwar: T('Salwar / pyjama', 'bottom', 3.2, 1, 'Indian salwar or churidar trousers', { festive: 1 }),
    dress: T('Dress', 'full', 3.3, 2, 'a dress'),
    saree: T('Saree / lehenga', 'full', 4.6, 2.5, 'an Indian saree', { festive: 1 }),
    jacket: T('Jacket', 'layer', 2.6, 2, 'a zip-up or trucker jacket'),
    blazer: T('Blazer', 'layer', 4.2, 1.5, 'a blazer suit jacket'),
    coat: T('Coat', 'layer', 3.4, 3, 'a long winter coat'),
    nehru: T('Nehru jacket', 'layer', 4, 1, 'an Indian Nehru waistcoat', { festive: 1 }),
    sneakers: T('Sneakers', 'shoes', 2.2, 1, 'a pair of sneakers', { sport: 1 }),
    formalshoes: T('Formal shoes', 'shoes', 4.3, 1, 'a pair of leather dress shoes'),
    boots: T('Boots', 'shoes', 3, 2, 'a pair of boots'),
    sandals: T('Sandals', 'shoes', 2.4, 0, 'a pair of sandals or flip flops'),
    heels: T('Heels', 'shoes', 4, 1, 'a pair of high heels'),
    jutti: T('Jutti / mojari', 'shoes', 3.6, 1, 'a pair of embroidered Indian jutti shoes', { festive: 1 }),
    cap: T('Cap', 'extra', 1.8, 0, 'a baseball cap', { sport: 1 }),
    scarf: T('Scarf', 'extra', 3, 1, 'a scarf'),
    bag: T('Bag', 'extra', 2.8, 0, 'a bag'),
  };
  const SLOTS = ['layer', 'top', 'full', 'bottom', 'shoes', 'extra'];
  const PATTERNS = {
    plain: { label: 'Plain', prompt: 'plain solid colour clothing' },
    stripes: { label: 'Stripes', prompt: 'striped clothing' },
    checks: { label: 'Checks', prompt: 'checked plaid clothing' },
    graphic: { label: 'Graphic or logo', prompt: 'clothing with a printed graphic or text' },
    print: { label: 'All-over print', prompt: 'clothing with a floral or all-over print' },
  };
  const OCCASIONS = {
    college: { label: 'College', target: 2.4 },
    casual: { label: 'Casual', target: 2.2 },
    office: { label: 'Office', target: 3.8 },
    party: { label: 'Party', target: 3.3 },
    festive: { label: 'Festive', target: 3.7 },
    gym: { label: 'Gym', target: 1.5 },
  };
  const WEATHER = {
    hot: { label: 'Hot', hint: '30° and up', target: 1.5 },
    mild: { label: 'Mild', hint: '20 to 30°', target: 3 },
    cool: { label: 'Cool', hint: '12 to 20°', target: 5 },
    cold: { label: 'Cold', hint: 'under 12°', target: 7 },
  };

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

  /* ---------- colour ---------- */
  function rgbToLab(r, g, b) {
    const f = (v) => ((v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
    const R = f(r), G = f(g), B = f(b);
    const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = h((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
    const y = h(R * 0.2126 + G * 0.7152 + B * 0.0722);
    const z = h((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  const cache = new Map();
  function colour(hex) {
    let c = cache.get(hex);
    if (c) return c;
    const n = parseInt(hex.slice(1), 16);
    const [L, a, b] = rgbToLab(n >> 16, (n >> 8) & 255, n & 255);
    const C = Math.hypot(a, b);
    const H = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    const navy = H > 235 && H < 312 && L < 32;
    const earth = H > 45 && H < 100 && C < 34;
    c = { L, a, b, C, H, navy, earth, neutral: C < 12 || (L < 20 && C < 18) || navy || earth };
    cache.set(hex, c);
    return c;
  }
  const NAMES = Object.entries({
    black: '#17171a', charcoal: '#3d4045', grey: '#85888c', 'light grey': '#c4c7ca', white: '#f7f7f5',
    cream: '#efe6d0', beige: '#d3bf9c', khaki: '#a3936a', brown: '#6b4630', tan: '#b1824f',
    navy: '#1d2747', blue: '#2c55b5', denim: '#4d6a92', 'light blue': '#a3c3e3', teal: '#1d7373',
    green: '#2f7d43', olive: '#5d6238', mint: '#a9dcc0', yellow: '#eecb3f', mustard: '#c8922a',
    orange: '#dd6d25', red: '#c42a2e', maroon: '#6a1b2c', pink: '#eba3b8', magenta: '#c13a83',
    purple: '#63408f', lavender: '#b9a8da',
  });
  function colourName(hex) {
    const c = colour(hex);
    let best = '', bd = 1e9;
    for (const [name, h] of NAMES) {
      const d = colour(h), e = Math.hypot(c.L - d.L, c.a - d.a, c.b - d.b);
      if (e < bd) { bd = e; best = name; }
    }
    return best;
  }
  const hueGap = (p, q) => { const d = Math.abs(p.H - q.H); return d > 180 ? 360 - d : d; };

  // How well two garments' colours sit together, 0..1
  function pairColour(i, j) {
    const p = colour(i.color), q = colour(j.color), dL = Math.abs(p.L - q.L);
    if (i.type === 'jeans' && j.type === 'jacket' || j.type === 'jeans' && i.type === 'jacket') {
      if (hueGap(p, q) < 30 && dL < 14 && p.C > 8 && q.C > 8) return 0.45; // near-match denim on denim
    }
    if (p.neutral && q.neutral) {
      if ((p.navy && q.L < 20) || (q.navy && p.L < 20)) return 0.68;
      if (dL > 30) return 0.94;
      return dL < 8 ? 0.78 : 0.84;
    }
    if (p.neutral || q.neutral) return dL > 18 ? 0.93 : 0.82;
    const d = hueGap(p, q);
    let s = d < 25 ? (dL > 15 ? 0.84 : 0.66) : d < 60 ? 0.74 : d < 100 ? 0.5 : d < 150 ? 0.55 : 0.72;
    if (p.C > 50 && q.C > 50) s -= 0.18;
    return s;
  }
  const PAIRS = [['top', 'bottom', 1], ['layer', 'top', 0.8], ['layer', 'bottom', 0.6], ['layer', 'full', 1],
    ['shoes', 'bottom', 0.5], ['shoes', 'full', 0.6], ['shoes', 'top', 0.3], ['extra', 'top', 0.25], ['extra', 'full', 0.25], ['extra', 'layer', 0.2]];

  /* ---------- scoring ---------- */
  const wearable = (it) => TYPES[it.type];
  const formal = (it) => it.formality ?? TYPES[it.type].formality;
  const warm = (it) => it.warmth ?? TYPES[it.type].warmth;
  const list = (parts) => SLOTS.map((s) => parts[s]).filter(Boolean);

  function scoreOutfit(parts, occ, wx, ignoreCold) {
    const items = list(parts), O = OCCASIONS[occ];
    // colour
    let sum = 0, w = 0;
    for (const [a, b, k] of PAIRS) if (parts[a] && parts[b]) { sum += k * pairColour(parts[a], parts[b]); w += k; }
    let colourScore = w ? sum / w : 0.85;
    const hues = [];
    for (const it of items) { const c = colour(it.color); if (!c.neutral && !hues.some((h) => hueGap(h, c) < 30)) hues.push(c); }
    if (hues.length > 2) colourScore -= 0.12 * (hues.length - 2);
    // occasion
    let total = 0, min = 1, festive = false, wrong = 0;
    for (const it of items) {
      const t = wearable(it);
      let f = clamp(1 - Math.max(0, Math.abs(formal(it) - O.target) - 0.5) * 0.35);
      if (occ === 'gym') f = t.sport ? 1 : 0.1;
      if (t.festive) festive = true;
      if (occ === 'gym' ? !t.sport : Math.abs(formal(it) - O.target) > 1.7) wrong++; // joggers at the office
      total += f; min = Math.min(min, f);
    }
    let occasionScore = 0.6 * (total / items.length) + 0.4 * min;
    if (occ === 'festive') occasionScore *= festive ? 1 : 0.7;
    // weather
    let warmth = 0;
    for (const s of ['layer', 'top', 'bottom', 'full']) if (parts[s]) warmth += warm(parts[s]);
    const diff = warmth - WEATHER[wx].target;
    let weatherScore = clamp(1 - Math.max(0, Math.abs(diff) - 0.5) * 0.3);
    if (ignoreCold && diff < 0) weatherScore = 1;
    if (wx === 'hot' && parts.layer) weatherScore = Math.min(weatherScore, 0.2);
    if (parts.shoes && (wx === 'cold' || wx === 'cool') && warm(parts.shoes) === 0) weatherScore -= 0.3;
    if (parts.shoes && wx === 'hot' && parts.shoes.type === 'boots') weatherScore -= 0.25;
    if (parts.extra && parts.extra.type === 'scarf') weatherScore += wx === 'cold' || wx === 'cool' ? 0.05 : -0.4;
    weatherScore = clamp(weatherScore);
    // pattern
    const loud = items.filter((i) => i.pattern && i.pattern !== 'plain').length;
    const patternScore = loud <= 1 ? 1 : loud === 2 ? 0.5 : 0.15;
    const score = Math.max(0, 100 * (0.4 * clamp(colourScore) + 0.3 * occasionScore + 0.2 * weatherScore + 0.1 * patternScore) - 18 * Math.min(2, wrong));
    return { score, colour: clamp(colourScore), occasion: occasionScore, weather: weatherScore, pattern: patternScore, warmDiff: diff };
  }

  // One or two plain sentences, taken from what actually drove the score.
  function explain(parts, occ, wx) {
    const s = scoreOutfit(parts, occ, wx), out = [];
    const a = parts.full || parts.top, b = parts.full ? parts.layer || parts.shoes : parts.bottom;
    if (a && b) {
      const p = colour(a.color), q = colour(b.color), na = colourName(a.color), nb = colourName(b.color);
      const names = na === nb ? `${na} on ${na}` : `${na} with ${nb}`;
      let why;
      if (p.neutral && q.neutral) why = Math.abs(p.L - q.L) > 30 ? 'light against dark' : 'a quiet neutral pair';
      else if (p.neutral || q.neutral) why = 'one colour, one neutral';
      else { const d = hueGap(p, q); why = d < 25 ? 'tones of one colour' : d < 60 ? 'neighbouring colours' : d >= 150 ? 'opposite colours' : 'a bold mix'; }
      out.push(`${names}: ${why}.`);
    }
    if (s.weather < 0.7) out.push(s.warmDiff < 0 ? `Light for ${WEATHER[wx].label.toLowerCase()} weather.` : `Warm for ${WEATHER[wx].label.toLowerCase()} weather.`);
    if (s.occasion < 0.65) out.push(`Not an ideal match for ${OCCASIONS[occ].label.toLowerCase()}.`);
    if (s.pattern < 1) out.push('More than one pattern.');
    const t = out.join(' ');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /* ---------- candidates for one day ---------- */
  function bySlot(items) {
    const g = { layer: [], top: [], full: [], bottom: [], shoes: [], extra: [] };
    for (const it of items) if (TYPES[it.type]) g[TYPES[it.type].slot].push(it);
    return g;
  }
  // must: pieces every outfit has to include, at most one per slot
  function candidates(items, occ, wx, limit = 160, must = []) {
    const g = bySlot(items), bases = [];
    for (const m of must) {
      const slot = TYPES[m.type].slot;
      g[slot] = [m];
      if (slot === 'full') g.top = g.bottom = [];
      if (slot === 'top' || slot === 'bottom') g.full = [];
    }
    const needs = (slot) => must.some((m) => TYPES[m.type].slot === slot);
    for (const top of g.top) for (const bottom of g.bottom) bases.push({ top, bottom });
    for (const full of g.full) bases.push({ full });
    for (const b of bases) b.rank = scoreOutfit(b, occ, wx, true).score;
    bases.sort((x, y) => y.rank - x.rank);
    const per = new Map(), kept = [];
    for (const b of bases) {
      const id = (b.top || b.full).id, n = per.get(id) || 0;
      if (n < 12 && kept.length < 240) { per.set(id, n + 1); kept.push(b); }
    }
    const out = [], layers = needs('layer') ? g.layer : [null, ...g.layer], shoes = g.shoes.length ? g.shoes : [null];
    for (const { rank, ...b } of kept) {
      const local = [];
      for (const layer of layers) for (const shoe of shoes) {
        const parts = { ...b };
        if (layer) parts.layer = layer;
        if (shoe) parts.shoes = shoe;
        local.push({ parts, score: scoreOutfit(parts, occ, wx).score });
      }
      local.sort((x, y) => y.score - x.score);
      out.push(...local.slice(0, 3));
    }
    out.sort((x, y) => y.score - x.score);
    const res = out.slice(0, limit);
    // make sure every top and dress is represented so the week can rotate
    const seen = new Set(res.map((c) => (c.parts.top || c.parts.full).id));
    for (const c of out) { const id = (c.parts.top || c.parts.full).id; if (!seen.has(id)) { seen.add(id); res.push(c); } }
    for (const c of res) {
      for (const extra of g.extra) {
        const p = { ...c.parts, extra }, s = scoreOutfit(p, occ, wx).score;
        if (s >= c.score || needs('extra')) { c.parts = p; c.score = s; }
      }
      c.key = keyOf(c.parts);
    }
    return res;
  }
  const keyOf = (parts) => SLOTS.map((s) => (parts[s] ? parts[s].id : '-')).join('|');

  // The best outfits overall, best first. Each top and bottom pairing appears once, so the list stays varied.
  function ranking(items, occasions, wx, must = []) {
    const best = new Map();
    for (const occ of occasions) for (const c of candidates(items, occ, wx, 400, must)) {
      const k = c.parts.full ? c.parts.full.id : c.parts.top.id + '|' + c.parts.bottom.id, had = best.get(k);
      if (!had || c.score > had.score) best.set(k, { ...c, occasion: occ });
    }
    const all = [...best.values()].sort((a, b) => b.score - a.score);
    if (must.some((m) => TYPES[m.type].slot === 'top')) return all;
    // no single top may fill the start of the list
    const used = new Map(), first = [], rest = [];
    for (const c of all) {
      const id = (c.parts.top || c.parts.full).id, n = used.get(id) || 0;
      used.set(id, n + 1); (n < 2 ? first : rest).push(c);
    }
    return [...first, ...rest];
  }

  /* ---------- laundry ----------
     L = { pickup, ret, bottoms, history, skip? }.
     skip: [[leave, home]] trips; no laundry goes out while away. pickup null: nothing is ever washed.
     Days are numbered from this week's Monday (0), so last Sunday is -1.
     pickup / ret: weekday 0..6. bottoms: wears before a wash. history: { itemId: [past day numbers] }.
     Clothes leave in the morning, so something worn on pickup day waits for the next pickup. */
  const mod7 = (n) => ((n % 7) + 7) % 7;
  const nextDay = (after, weekday) => after + 1 + mod7(weekday - after - 1);
  function nextPickup(after, L) {
    if (L.pickup === null) return Infinity;
    let p = nextDay(after, L.pickup);
    while ((L.skip || []).some(([leave, home]) => p > leave && p <= home)) p += 7;
    return p;
  }
  function wearLimit(it, L) {
    const slot = TYPES[it.type].slot;
    return slot === 'top' || slot === 'full' ? 1 : slot === 'bottom' ? L.bottoms : Infinity;
  }
  // Follow one garment through its wears: which were impossible, and each trip to the laundry.
  function washLog(it, wears, L) {
    const limit = wearLimit(it, L), clash = [], trips = [], away = it.away;
    let n = 0, free = -Infinity;
    for (const w of [...wears].sort((a, b) => a - b)) {
      if (w < free || (away && w >= away.from && w < away.until)) { clash.push(w); continue; }
      if (++n >= limit) {
        const out = nextPickup(w, L), back = out === Infinity ? Infinity : nextDay(out, L.ret);
        trips.push({ worn: w, out, back }); free = back; n = 0;
      }
    }
    return { clash, trips };
  }
  const wearsOf = (id, days, L, except) => {
    const w = (L.history[id] || []).slice();
    days.forEach((p, k) => { if (p && k !== except && list(p).some((i) => i.id === id)) w.push(k); });
    return w;
  };
  // Would wearing this on day d mean wearing it unwashed (that day, or on a later planned day)?
  function clashes(it, d, days, L) {
    const w = wearsOf(it.id, days, L, d);
    return washLog(it, [...w, d], L).clash.length - washLog(it, w, L).clash.length;
  }
  const isClean = (it, d, days, L) => clashes(it, d, days, L) <= 0;
  // Is it unwashed or away on day d itself, whatever is planned afterwards?
  const isDirty = (it, d, days, L) => washLog(it, [...wearsOf(it.id, days, L, d), d], L).clash.includes(d);
  // Pieces needed so nothing is worn unwashed: a full cycle plus the days at the laundry (exact for tops).
  // Bottoms worn more than once drift out of step, so they need more than span / wears; measured over 8 weeks.
  function needed(L) {
    const span = 7 + (mod7(L.ret - L.pickup) || 7);
    return { tops: span, bottoms: L.bottoms === 1 ? span : span - L.bottoms };
  }

  /* ---------- the week ---------- */
  // Cost of wearing `parts` on day d, given the other days already decided.
  function repeatCost(parts, d, days, prev) {
    let cost = 0;
    const main = parts.top || parts.full;
    for (let k = 0; k < days.length; k++) {
      const o = days[k];
      if (!o || k === d) continue;
      const gap = Math.abs(k - d), m = o.top || o.full;
      if (m && m.id === main.id) cost += 30 + (gap === 1 ? 15 : gap === 2 ? 6 : 0);
      if (parts.bottom && o.bottom && o.bottom.id === parts.bottom.id) cost += gap === 1 ? 14 : 5;
      if (parts.top && o.top && o.top.id === parts.top.id && o.bottom.id === parts.bottom.id) cost += 20;
      if (parts.layer && o.layer && o.layer.id === parts.layer.id) cost += gap === 1 ? 4 : 1.5;
      if (parts.shoes && o.shoes && o.shoes.id === parts.shoes.id) cost += gap === 1 ? 2 : 0.7;
    }
    for (const o of prev || []) {
      if (!o) continue;
      const m = o.top || o.full;
      if (m && m.id === main.id) cost += parts.full || (o.bottom && parts.bottom && o.bottom.id === parts.bottom.id) ? 24 : 5;
    }
    return cost;
  }
  /* days: [{occasion, weather, fixed?: parts, blank?: leave empty, skip?: Set of keys}], prev: recent weeks' parts, L: laundry */
  // Works for any number of days. light: a trip, where every extra piece carried costs points.
  const CARRY = { shoes: 18, layer: 14, bottom: 11, extra: 6, top: 0, full: 0 };
  function planWeek(items, days, prev, L, light) {
    const carry = (parts, d, picks) => {
      if (!light) return 0;
      let c = 0;
      for (const s of SLOTS) if (parts[s] && CARRY[s] && !picks.some((o, k) => o && k !== d && o[s] && o[s].id === parts[s].id)) c += CARRY[s];
      return c;
    };
    const dirty = (parts, d, picks, memo) => {
      if (!L) return 0;
      let c = 0;
      for (const it of list(parts)) {
        if (!memo.has(it.id)) memo.set(it.id, 70 * clashes(it, d, picks, L));
        c += memo.get(it.id);
      }
      return c;
    };
    const starting = days.map((d) => d.fixed || null);
    const cleanFor = (d, picks) => (L ? items.filter((i) => isClean(i, d, picks, L)) : items);
    const memo = new Map();
    const pool = days.map((d, i) => {
      if (d.blank) return [];
      if (d.fixed) return [{ parts: d.fixed, score: 0 }];
      const clean = cleanFor(i, starting), k = d.occasion + d.weather + (clean.length === items.length ? '' : clean.map((c) => c.id).join());
      if (!memo.has(k)) { const c = candidates(clean, d.occasion, d.weather); memo.set(k, c.length ? c : candidates(items, d.occasion, d.weather)); }
      const all = memo.get(k), left = d.skip ? all.filter((c) => !d.skip.has(c.key)) : all;
      return left.length ? left : all;
    });
    const fixed = starting;
    let beam = [{ value: 0, picks: fixed }];
    for (let d = 0; d < days.length; d++) {
      if (fixed[d] || !pool[d].length) continue;
      const next = [];
      for (const b of beam) {
        const m = new Map();
        for (const c of pool[d]) next.push({ b, c, value: b.value + c.score - repeatCost(c.parts, d, b.picks, prev) - dirty(c.parts, d, b.picks, m) - carry(c.parts, d, b.picks) });
      }
      next.sort((x, y) => y.value - x.value);
      beam = next.slice(0, 60).map(({ b, c, value }) => { const picks = b.picks.slice(); picks[d] = c.parts; return { value, picks }; });
    }
    // polish: revisit each day with the rest of the week known
    const picks = beam[0].picks.slice();
    for (let round = 0; round < 3; round++) {
      let changed = false;
      for (let d = 0; d < days.length; d++) {
        if (fixed[d] || !picks[d]) continue;
        const m = new Map(), val = (p, s) => s - repeatCost(p, d, picks, prev) - dirty(p, d, picks, m) - carry(p, d, picks);
        // stuck with something unwashed: look again using only what is clean
        if (dirty(picks[d], d, picks, m) > 0) pool[d] = pool[d].concat(candidates(cleanFor(d, picks), days[d].occasion, days[d].weather));
        let best = picks[d], bv = val(best, scoreOutfit(best, days[d].occasion, days[d].weather).score);
        for (const c of pool[d]) { const v = val(c.parts, c.score); if (v > bv + 1e-9) { bv = v; best = c.parts; } }
        if (best !== picks[d]) { picks[d] = best; changed = true; }
      }
      if (!changed) break;
    }
    return picks;
  }

  function alternatives(items, parts, slot, occ, wx) {
    return items.filter((i) => TYPES[i.type] && TYPES[i.type].slot === slot)
      .map((i) => ({ item: i, score: scoreOutfit({ ...parts, [slot]: i }, occ, wx).score }))
      .sort((a, b) => b.score - a.score);
  }

  /* ---------- gaps ---------- */
  const WISHES = [
    ['tshirt', '#f4f4f2'], ['tshirt', '#17171a'], ['shirt', '#a3c3e3'], ['shirt', '#f7f7f5'], ['sweater', '#85888c'], ['kurta', '#efe6d0'],
    ['jeans', '#2f4668'], ['chinos', '#d3bf9c'], ['trousers', '#3d4045'], ['joggers', '#17171a'], ['shorts', '#1d2747'], ['salwar', '#f7f7f5'],
    ['jacket', '#1d2747'], ['blazer', '#1d2747'], ['coat', '#b1824f'], ['nehru', '#6a1b2c'],
    ['sneakers', '#f4f4f2'], ['formalshoes', '#6b4630'], ['boots', '#6b4630'], ['jutti', '#b1824f'],
  ];
  // Which single purchase raises this week's best possible outfits the most?
  function gaps(items, days, max = 3) {
    const kinds = [...new Map(days.map((d) => [d.occasion + d.weather, d])).values()];
    const count = (d) => days.filter((x) => x.occasion === d.occasion && x.weather === d.weather).length;
    const best = (list, d) => {
      const c = candidates(list, d.occasion, d.weather, 40);
      return c.length ? c.slice(0, 5).reduce((s, x) => s + x.score, 0) / 5 : 0;
    };
    const base = kinds.map((d) => best(items, d));
    const hasShoes = items.some((i) => TYPES[i.type] && TYPES[i.type].slot === 'shoes');
    const res = [];
    for (const [type, color] of WISHES) {
      const it = { id: 'wish', type, color, pattern: 'plain' };
      if (items.some((o) => o.type === type && colourName(o.color) === colourName(color))) continue;
      let gain = 0, top = null, tg = 0;
      kinds.forEach((d, k) => {
        const g = (best([...items, it], d) - base[k]) * count(d);
        gain += g; if (g > tg) { tg = g; top = d; }
      });
      if (!hasShoes && TYPES[type].slot === 'shoes') { gain += 15; top = top || kinds[0]; }
      if (gain > 4 && top) res.push({ type, color, gain, day: top });
    }
    res.sort((a, b) => b.gain - a.gain);
    const used = new Set();
    return res.filter((r) => { const s = TYPES[r.type].slot; if (used.has(s)) return false; used.add(s); return true; }).slice(0, max);
  }

  const api = { TYPES, SLOTS, PATTERNS, OCCASIONS, WEATHER, rgbToLab, colour, colourName, pairColour, scoreOutfit, explain, candidates, ranking, planWeek, repeatCost, washLog, wearsOf, isClean, isDirty, needed, alternatives, gaps, keyOf, bySlot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
