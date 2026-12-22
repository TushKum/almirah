const test = require('node:test'), assert = require('node:assert');
const E = require('../engine.js');
let n = 0;
const it = (type, color, o) => ({ id: 'i' + n++, type, color, pattern: 'plain', ...o });
const closet = () => [it('tshirt', '#f4f4f2'), it('tshirt', '#17171a'), it('shirt', '#a3c3e3'), it('shirt', '#f7f7f5'), it('polo', '#5d6238'),
  it('sweater', '#85888c'), it('sweater', '#c8922a'), it('kurta', '#efe6d0'), it('jeans', '#2f4668'), it('chinos', '#cbb58f'), it('trousers', '#3d4045'),
  it('joggers', '#222226'), it('jacket', '#1d2747'), it('coat', '#b1824f'), it('sneakers', '#eeeeea'), it('formalshoes', '#6b4630')];
const week = (o = 'college', w = 'mild') => Array.from({ length: 7 }, () => ({ occasion: o, weather: w }));

test('colour names', () => {
  assert.equal(E.colourName('#1d2747'), 'navy'); assert.equal(E.colourName('#ffffff'), 'white'); assert.equal(E.colourName('#cc7722'), 'mustard' === E.colourName('#cc7722') ? 'mustard' : 'orange');
});
test('neutral pairing beats clashing brights', () => {
  assert.ok(E.pairColour(it('tshirt', '#f4f4f2'), it('jeans', '#2f4668')) > E.pairColour(it('tshirt', '#dd2222'), it('chinos', '#22aa33')));
});
test('no top repeats when there are seven or more', () => {
  const p = E.planWeek(closet(), week());
  assert.equal(new Set(p.map((x) => x.top.id)).size, 7);
});
test('small closet repeats but never on consecutive days', () => {
  const c = closet().filter((i) => !['kurta', 'sweater', 'polo'].includes(i.type)).filter((i) => i.type !== 'shirt');
  const p = E.planWeek(c, week());
  for (let i = 1; i < 7; i++) assert.notEqual(p[i].top.id, p[i - 1].top.id);
});
test('weather: no layer when hot, a layer when cold', () => {
  for (const p of E.planWeek(closet(), week('casual', 'hot'))) assert.ok(!p.layer);
  const cold = E.planWeek(closet(), week('casual', 'cold'));
  assert.ok(cold.filter((p) => p.layer).length >= 6);
});
test('occasion: gym wears sport pieces, office does not wear joggers, festive uses the kurta', () => {
  const g = E.candidates(closet(), 'gym', 'mild')[0].parts;
  assert.equal(g.bottom.type, 'joggers'); assert.equal(g.shoes.type, 'sneakers');
  for (const p of E.planWeek(closet(), week('office', 'mild'))) assert.notEqual(p.bottom.type, 'joggers');
  assert.equal(E.candidates(closet(), 'festive', 'mild')[0].parts.top.type, 'kurta');
});
test('best single-day candidate equals brute force', () => {
  const c = closet(), g = E.bySlot(c);
  for (const o of Object.keys(E.OCCASIONS)) for (const w of Object.keys(E.WEATHER)) {
    let best = 0;
    for (const top of g.top) for (const bottom of g.bottom) for (const shoes of g.shoes) for (const layer of [null, ...g.layer]) {
      const p = { top, bottom, shoes }; if (layer) p.layer = layer;
      best = Math.max(best, E.scoreOutfit(p, o, w).score);
    }
    assert.ok(Math.abs(best - E.candidates(c, o, w)[0].score) < 1e-9, o + w);
  }
});
test('week plan matches exhaustive search on a small closet', () => {
  const c = closet().filter((i) => ['tshirt', 'shirt', 'jeans', 'chinos', 'sneakers'].includes(i.type));
  const days = week().slice(0, 4), cand = E.candidates(c, 'college', 'mild');
  const val = (ps) => { let v = 0; for (let d = 0; d < 4; d++) v += E.scoreOutfit(ps[d], 'college', 'mild').score - E.repeatCost(ps[d], d, ps.map((p, k) => (k < d ? p : null))); return v; };
  let best = -1e9;
  for (const a of cand) for (const b of cand) for (const x of cand) for (const y of cand) best = Math.max(best, val([a.parts, b.parts, x.parts, y.parts]));
  assert.ok(best - val(E.planWeek(c, days)) < 0.5);
});
test('fixed days stay, skipped outfits change, last week lowers repeats', () => {
  const c = closet(), first = E.planWeek(c, week()), d = week();
  d.forEach((x, i) => { if (i !== 2) x.fixed = first[i]; else x.skip = new Set([E.keyOf(first[2])]); });
  const p = E.planWeek(c, d);
  assert.notEqual(E.keyOf(p[2]), E.keyOf(first[2]));
  p.forEach((x, i) => i !== 2 && assert.equal(x, first[i]));
  const pair = (x) => x.top.id + x.bottom.id, a = new Set(first.map(pair));
  assert.ok(E.planWeek(c, week(), first).filter((x) => a.has(pair(x))).length <= 2);
});
test('incomplete closet and dresses', () => {
  assert.deepEqual(E.planWeek([it('tshirt', '#ffffff')], week()), Array(7).fill(null));
  assert.ok(E.planWeek([it('dress', '#6a1b2c')], week('party'))[0].full);
});
test('gaps suggest warmth for a cold week without layers', () => {
  const c = closet().filter((i) => !['jacket', 'coat', 'sweater'].includes(i.type));
  assert.ok(E.gaps(c, week('college', 'cold')).some((g) => ['coat', 'jacket', 'blazer', 'sweater'].includes(g.type)));
});
test('200-piece closet plans quickly', () => {
  const t = Object.keys(E.TYPES), c = Array.from({ length: 200 }, (_, i) => it(t[i % t.length], '#' + ((i * 7919 * 131) & 0xffffff).toString(16).padStart(6, '0')));
  const s = Date.now(); E.planWeek(c, week().map((d, i) => ({ ...d, occasion: Object.keys(E.OCCASIONS)[i % 6] })));
  assert.ok(Date.now() - s < 3000, `${Date.now() - s}ms`);
});

/* ---------- laundry: out Tuesday (1), back Saturday (5) ---------- */
const L = (o) => ({ pickup: 1, ret: 5, bottoms: 2, history: {}, ...o });
const bigCloset = (tops, bottoms) => {
  const hues = ['#f4f4f2', '#17171a', '#6a1b2c', '#a3c3e3', '#5d6238', '#c8922a', '#85888c', '#1d2747', '#2f7d43', '#eba3b8', '#efe6d0', '#dd6d25'];
  const legs = ['#2f4668', '#cbb58f', '#3d4045', '#17171a', '#5d6238', '#6b4630', '#85888c', '#1d2747', '#a3936a'];
  return [...Array.from({ length: tops }, (_, i) => it('tshirt', hues[i])), ...Array.from({ length: bottoms }, (_, i) => it(i % 2 ? 'chinos' : 'jeans', legs[i])), it('sneakers', '#eeeeea')];
};
const runWeeks = (c, n, l = L()) => {
  const weeks = [];
  for (let k = 0; k < n; k++) {
    const history = {};
    weeks.forEach((w, j) => w.forEach((p, d) => Object.values(p).forEach((i) => (history[i.id] ||= []).push(d - 7 * (k - j)))));
    weeks.push(E.planWeek(c, week(), weeks.slice(-3).flat(), { ...l, history }));
  }
  return weeks;
};
const clashCount = (weeks, l = L()) => {
  const wears = new Map();
  weeks.flat().forEach((p, d) => Object.values(p).forEach((i) => wears.set(i, [...(wears.get(i) || []), d])));
  return [...wears].reduce((s, [i, w]) => s + E.washLog(i, w, l).clash.length, 0);
};
test('laundry dates: Monday wear returns Saturday, Tuesday wear waits a week', () => {
  const s = it('shirt', '#ffffff');
  assert.deepEqual(E.washLog(s, [0], L()).trips, [{ worn: 0, out: 1, back: 5 }]);
  assert.deepEqual(E.washLog(s, [1], L()).trips, [{ worn: 1, out: 8, back: 12 }]);
  assert.deepEqual(E.washLog(s, [0, 4], L()).clash, [4]);
  assert.deepEqual(E.washLog(s, [0, 5], L()).clash, []);
  assert.deepEqual(E.washLog(it('jeans', '#2f4668'), [0, 3, 4], L()).clash, [4]);
  assert.deepEqual(E.washLog(it('jacket', '#2f4668'), [0, 1, 2, 3], L()).clash, []);
});
test('laundry: 11 tops and 9 bottoms rotate for six weeks with nothing worn unwashed', () => {
  assert.deepEqual(E.needed(L()), { tops: 11, bottoms: 9 });
  assert.equal(clashCount(runWeeks(bigCloset(11, 9), 6)), 0);
});
test('laundry: outfits stay different across three weeks', () => {
  const pairs = runWeeks(bigCloset(12, 7), 3).flat().map((p) => p.top.id + p.bottom.id);
  assert.ok(new Set(pairs).size >= 20, `${new Set(pairs).size} different of 21`);
});
test('laundry: pieces away now are not used, and a small closet still gets a plan', () => {
  const c = bigCloset(11, 6); c[0].away = { from: 0, until: 5 };
  E.planWeek(c, week(), [], L()).slice(0, 5).forEach((p) => assert.notEqual(p.top.id, c[0].id));
  assert.ok(E.planWeek(bigCloset(2, 1), week(), [], L()).every(Boolean));
});
test('laundry: blank days stay empty', () => {
  const d = week(); d[0].blank = true;
  const p = E.planWeek(bigCloset(11, 6), d, [], L());
  assert.equal(p[0], null); assert.ok(p[1]);
});
test('laundry: 200-piece closet still plans quickly', () => {
  const t = Object.keys(E.TYPES), c = Array.from({ length: 200 }, (_, i) => it(t[i % t.length], '#' + ((i * 7919 * 131) & 0xffffff).toString(16).padStart(6, '0')));
  const s = Date.now(); E.planWeek(c, week().map((d, i) => ({ ...d, occasion: Object.keys(E.OCCASIONS)[i % 6] })), [], L());
  assert.ok(Date.now() - s < 4000, `${Date.now() - s}ms`);
});

/* ---------- trips ---------- */
const carried = (p, s) => new Set(p.map((x) => x[s] && x[s].id).filter(Boolean)).size;
test('trip: packs fewer pieces than a normal week, with different tops', () => {
  const c = [...bigCloset(8, 6), it('boots', '#6b4630'), it('formalshoes', '#17171a'), it('jacket', '#1d2747'), it('jacket', '#5d6238'), it('coat', '#b1824f')];
  const d = week('casual', 'cool').slice(0, 5), l = L({ pickup: null, bottoms: 3 });
  const trip = E.planWeek(c, d, [], l, true), home = E.planWeek(c, d, [], l);
  const n = (p) => ['bottom', 'shoes', 'layer'].reduce((s, x) => s + carried(p, x), 0);
  assert.ok(n(trip) < n(home), `${n(trip)} vs ${n(home)}`);
  assert.equal(carried(trip, 'top'), 5); assert.equal(carried(trip, 'shoes'), 1);
  const wears = {}; trip.forEach((p, i) => (wears[p.bottom.id] ||= []).push(i));
  assert.ok(Object.values(wears).every((w) => w.length <= 3));
});
test('trip: laundry pickups are skipped while away', () => {
  const s = it('shirt', '#ffffff');
  assert.deepEqual(E.washLog(s, [0], L({ skip: [[0, 3]] })).trips, [{ worn: 0, out: 8, back: 12 }]);
  assert.equal(E.washLog(s, [0], L({ skip: [[1, 3]] })).trips[0].out, 1); // leaving that day: morning pickup still happens
});
test('trip: dirty on departure is spotted', () => {
  const s = it('shirt', '#ffffff');
  assert.ok(E.isDirty(s, 3, [], L({ history: { [s.id]: [0] } })));
  assert.ok(!E.isDirty(s, 5, [], L({ history: { [s.id]: [0] } })));
});
test('trip: 21 days from a 200-piece closet plans quickly', () => {
  const t = Object.keys(E.TYPES), c = Array.from({ length: 200 }, (_, i) => it(t[i % t.length], '#' + ((i * 7919 * 131) & 0xffffff).toString(16).padStart(6, '0')));
  const s = Date.now(); E.planWeek(c, [...week(), ...week('party'), ...week('casual')], [], L(), true);
  assert.ok(Date.now() - s < 6000, `${Date.now() - s}ms`);
});

/* ---------- best combinations ---------- */
test('ranking: starts with the true best outfit and never repeats a pairing', () => {
  const c = closet(), r = E.ranking(c, ['office'], 'mild');
  assert.ok(Math.abs(r[0].score - E.candidates(c, 'office', 'mild')[0].score) < 1e-9);
  const pairs = r.map((x) => x.parts.top.id + x.parts.bottom.id);
  assert.equal(new Set(pairs).size, pairs.length);
  const tops = r.slice(0, 8).map((x) => x.parts.top.id);
  assert.ok(tops.every((t) => tops.filter((u) => u === t).length <= 2));
});
test('ranking: every outfit includes the chosen pieces', () => {
  const c = [...closet(), it('dress', '#6a1b2c'), it('scarf', '#c42a2e'), it('cap', '#17171a')];
  for (const types of [['shirt'], ['jeans'], ['jacket'], ['formalshoes'], ['scarf'], ['dress'], ['shirt', 'jeans', 'coat', 'cap'], ['dress', 'jacket']]) {
    const must = types.map((t) => c.find((i) => i.type === t)), r = E.ranking(c, Object.keys(E.OCCASIONS), 'hot', must);
    assert.ok(r.length, types.join());
    for (const x of r) for (const m of must) assert.ok(Object.values(x.parts).includes(m), types.join());
    assert.ok(r.every((x) => E.OCCASIONS[x.occasion]));
  }
});
test('ranking: 200-piece closet across all occasions is quick', () => {
  const t = Object.keys(E.TYPES), c = Array.from({ length: 200 }, (_, i) => it(t[i % t.length], '#' + ((i * 7919 * 131) & 0xffffff).toString(16).padStart(6, '0')));
  const s = Date.now(); E.ranking(c, Object.keys(E.OCCASIONS), 'mild');
  assert.ok(Date.now() - s < 3000, `${Date.now() - s}ms`);
});
