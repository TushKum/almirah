(function () {
  'use strict';
  const E = Engine, { TYPES, SLOTS, OCCASIONS, WEATHER, PATTERNS } = E;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  /* ---------- storage ---------- */
  let db;
  const openDb = () => new Promise((ok, no) => {
    const r = indexedDB.open('almirah', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('items', { keyPath: 'id' }); r.result.createObjectStore('weeks', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const tx = (store, mode, fn) => new Promise((ok, no) => {
    const t = db.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error);
  });
  const put = (store, v) => tx(store, 'readwrite', (s) => s.put(v)).catch((e) => toast(e && e.name === 'QuotaExceededError' ? 'Your browser is out of storage space, so this was not saved.' : 'Could not save to this browser.'));
  const drop = (store, id) => tx(store, 'readwrite', (s) => s.delete(id));

  /* ---------- state ---------- */
  let items = [], weeks = new Map(), view = 'week', monday = startOf(new Date()), busy = 0;
  const known = () => items.filter((i) => !i.check); // unidentified pieces stay out of outfits
  const byId = (id) => items.find((i) => i.id === id);
  function startOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const urls = new Map();
  function src(it) {
    const blob = (it.useCut && it.cut) || it.photo || it.cut;
    const had = urls.get(it.id);
    if (had && had.blob === blob) return had.url;
    if (had) URL.revokeObjectURL(had.url);
    const url = URL.createObjectURL(blob);
    urls.set(it.id, { blob, url });
    return url;
  }
  const img = (it) => `<img class="${it.useCut && it.cut ? '' : 'photo'}" src="${src(it)}" alt="${esc(it.name)}">`;

  function week(start = monday, create = true) {
    const id = iso(start);
    if (!weeks.has(id) && create) {
      const last = weeks.get(iso(plus(start, -7)));
      weeks.set(id, { id, days: Array.from({ length: 7 }, (_, i) => ({ occasion: last ? last.days[i].occasion : i < 5 ? 'college' : 'casual', weather: last ? last.days[i].weather : 'mild', ids: null, locked: false, seen: [] })) });
    }
    return weeks.get(id);
  }
  /* ---------- laundry ---------- */
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  let laundry = { on: true, pickup: 1, ret: 5, bottoms: 2 };
  try { Object.assign(laundry, JSON.parse(localStorage.getItem('almirah-laundry') || '{}')); } catch (e) { /* keep defaults */ }
  const dayNo = (d, base = monday) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(base.getFullYear(), base.getMonth(), base.getDate())) / 864e5);
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  // Everything worn before `base`, plus clothes promised to later trips, as day numbers counted from `base`.
  // settledOnly: ignore ordinary outfits that are planned for after today and can still change.
  function washing(base = monday, span = 7, settledOnly = false) {
    if (!laundry.on) return null;
    const history = {};
    for (const w of weeks.values()) {
      const start = dayNo(parse(w.id), base);
      w.days.forEach((d, i) => { if (d.ids && !(settledOnly && !d.trip && !d.locked && plus(parse(w.id), i) > startToday()) && (start + i < 0 || (d.trip && start + i >= span))) for (const id of Object.values(d.ids)) (history[id] = history[id] || []).push(start + i); });
    }
    for (const it of items) it.away = it.awayUntil ? { from: dayNo(parse(it.awayFrom), base), until: dayNo(parse(it.awayUntil), base) } : null;
    const shift = (n) => (n - ((base.getDay() + 6) % 7) + 7) % 7;
    return { pickup: shift(laundry.pickup), ret: shift(laundry.ret), bottoms: laundry.bottoms, history, skip: trips.map((t) => [dayNo(parse(t.start), base), dayNo(parse(t.end), base)]) };
  }
  function nextReturn() { // from today, for "at the laundry now"
    const t = startToday();
    for (let i = 1; i < 8; i++) if ((plus(t, i).getDay() + 6) % 7 === laundry.ret) return plus(t, i);
  }
  const startToday = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const isPast = (i) => plus(monday, i) < startToday();
  // ids -> garments; null when a needed piece has been removed
  function parts(day) {
    if (!day.ids) return null;
    const p = {};
    for (const s of SLOTS) if (day.ids[s]) { const it = byId(day.ids[s]); if (it && TYPES[it.type].slot === s) p[s] = it; }
    return p.full || (p.top && p.bottom) ? p : null;
  }
  const toIds = (p) => p && Object.fromEntries(SLOTS.filter((s) => p[s]).map((s) => [s, p[s].id]));
  const ready = () => { const g = E.bySlot(known()); return (g.top.length && g.bottom.length) || g.full.length; };
  const recent = () => [-7, -14, -21].flatMap((n) => { const w = week(plus(monday, n), false); return w ? w.days.map(parts) : []; });

  /* Plan the week, or only the given day indexes, holding everything else still. */
  function plan(only) {
    const w = week();
    const spec = w.days.map((d, i) => {
      const p = parts(d);
      // days gone by are a record of what was worn, so planning leaves them alone
      const leave = only ? !only.includes(i) : isPast(i), hold = p && (d.locked || leave);
      return { blank: !p && leave, occasion: d.occasion, weather: d.weather, fixed: hold ? p : null, skip: d.seen.length ? new Set(d.seen) : null };
    });
    const picks = E.planWeek(known(), spec, recent(), washing());
    w.days.forEach((d, i) => { if (!spec[i].fixed && !spec[i].blank) { d.ids = toIds(picks[i]); d.locked = !!d.trip; } });
    put('weeks', w);
  }

  /* ---------- trips ----------
     A trip's outfits live in the ordinary week records (day.trip = id), so laundry and week plans see them. */
  let trips = [], openTrip = null;
  try { trips = JSON.parse(localStorage.getItem('almirah-trips') || '[]'); } catch (e) { /* none saved */ }
  const saveTrips = () => { try { localStorage.setItem('almirah-trips', JSON.stringify(trips)); } catch (e) { toast('Could not save this trip in the browser.'); } };
  const tripDays = (t) => Array.from({ length: dayNo(parse(t.end), parse(t.start)) + 1 }, (_, k) => {
    const date = plus(parse(t.start), k), m = startOf(date), w = week(m);
    return { date, week: w, monday: m, index: dayNo(date, m), day: w.days[dayNo(date, m)] };
  });
  // Laundry as seen from departure day; with laundry off, a trip still shouldn't repeat worn tops.
  const tripWash = (t, n, settledOnly) => washing(parse(t.start), n, settledOnly) || { pickup: null, ret: 0, bottoms: 3, history: {} };
  const saveWeeks = (ds) => new Set(ds.map((x) => x.week)).forEach((w) => put('weeks', w));
  function planTrip(t, only) {
    const ds = tripDays(t), L = tripWash(t, ds.length, !only); // a new trip gets first pick; the days before it are planned again after
    const clean = known().filter((i) => !E.isDirty(i, 0, [], L)), g = E.bySlot(clean);
    const pool = (g.top.length && g.bottom.length) || g.full.length ? clean : known();
    const spec = ds.map(({ day, date }, k) => {
      const p = parts(day), leave = only ? !only.includes(k) : date < startToday() && day.trip === t.id;
      return { occasion: day.occasion, weather: day.weather, fixed: p && leave ? p : null, blank: !p && leave, skip: day.seen.length ? new Set(day.seen) : null };
    });
    const picks = E.planWeek(pool, spec, [], L, true);
    ds.forEach(({ day }, k) => { if (!spec[k].fixed && !spec[k].blank) day.ids = toIds(picks[k]); day.trip = t.id; day.locked = true; });
    saveWeeks(ds);
  }
  function releaseTrip(t) {
    const ds = tripDays(t).filter((x) => x.day.trip === t.id);
    ds.forEach(({ day, date }) => { delete day.trip; day.locked = false; day.seen = []; if (date >= startToday()) day.ids = null; });
    saveWeeks(ds);
  }
  // Refill already planned weeks around a trip that was added, moved or removed.
  function replanAround(from, to) {
    const keep = monday;
    for (monday = startOf(from < startToday() ? from : startToday()); monday <= to; monday = plus(monday, 7)) {
      const w = week();
      if (ready() && !isPast(6) && w.days.some((d) => !d.trip && d.ids)) plan([0, 1, 2, 3, 4, 5, 6].filter((i) => !w.days[i].trip && plus(monday, i) > startToday()));
    }
    monday = keep;
  }
  function essentials(t) {
    const n = dayNo(parse(t.end), parse(t.start)) + 1, old = t.extras || [];
    const base = [['under', `Underwear × ${n + 1}`], ['socks', `Socks × ${n}`], ['night', 'Nightwear'], ['wash', 'Toiletries and toothbrush'], ['charge', 'Phone charger'], ['id', 'ID, tickets and wallet'], ['meds', 'Medicines']];
    if (t.weather === 'hot') base.push(['sun', 'Sunscreen and sunglasses']);
    if (t.weather === 'cold') base.push(['warm', 'Gloves, warm cap and thermals']);
    return [...base.map(([key, text]) => ({ key, text, done: old.some((o) => o.key === key && o.done) })), ...old.filter((o) => o.key.startsWith('own'))];
  }

  /* ---------- messages ---------- */
  let toastTimer;
  function toast(text, action, fn) {
    const t = $('#toast');
    t.innerHTML = esc(text) + (action ? `<button>${esc(action)}</button>` : '');
    t.hidden = false;
    if (action) $('button', t).onclick = () => { t.hidden = true; fn(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
  }
  function status(text, warn, action, fn) {
    const s = $('#status');
    s.hidden = !text; s.className = warn ? 'warn' : '';
    s.innerHTML = text ? esc(text) + (action ? `<button>${esc(action)}</button>` : '') : '';
    if (action) $('button', s).onclick = fn;
  }

  /* ---------- views ---------- */
  function render() {
    $('#count').textContent = items.length || '';
    document.querySelectorAll('nav button').forEach((b) => (b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    $('#main').innerHTML = !items.length && !busy ? emptyView() : view === 'week' ? weekView() : view === 'best' ? bestView() : view === 'trips' ? tripsView() : closetView();
  }
  const emptyView = () => `<div class="empty"><h2>Seven outfits from the clothes you own</h2>
    <p>Photograph each piece on its own, laid flat or on a hanger against a plain wall. Add the photos and Almirah picks the best combination for every day of the week.</p>
    <div class="tools"><label class="btn primary add" for="file">Add photos</label><button class="btn" data-act="samples">Try with example clothes</button></div></div>`;
  const options = (set, val) => Object.entries(set).map(([k, v]) => `<option value="${k}"${k === val ? ' selected' : ''}>${esc(v.label)}</option>`).join('');
  const typeOptions = (val) => [['top', 'Tops'], ['bottom', 'Bottoms'], ['full', 'One-piece'], ['layer', 'Layers'], ['shoes', 'Shoes'], ['extra', 'Accessories']]
    .map(([s, l]) => `<optgroup label="${l}">${options(Object.fromEntries(Object.entries(TYPES).filter(([, t]) => t.slot === s)), val)}</optgroup>`).join('');

  function weekView() {
    const w = week(), end = plus(monday, 6), now = iso(startOf(new Date())), here = iso(monday);
    const f = (d, o) => d.toLocaleDateString('en-GB', o);
    const range = `${f(monday, { day: 'numeric', month: 'short' })} to ${f(end, { day: 'numeric', month: 'short' })}`;
    const title = here === now ? 'This week' : here === iso(plus(startOf(new Date()), 7)) ? 'Next week' : 'Week';
    const L = washing(), picks = w.days.map(parts), gone = isPast(6);
    const some = picks.some(Boolean), sameWx = w.days.every((d) => d.weather === w.days[0].weather) ? w.days[0].weather : '';
    const checks = items.filter((i) => i.check).length;
    let body = '';
    if (!ready()) {
      const g = E.bySlot(known());
      body = `<p class="none">${g.top.length ? 'Add at least one bottom' : g.bottom.length ? 'Add at least one top' : 'Add at least one top and one bottom'} to plan a week.${checks ? ' Some photos still need their type checked in your closet.' : ''}</p>`;
    } else {
      body = `<ol class="week">${w.days.map((d, i) => dayView(d, i, plus(monday, i), picks, L)).join('')}</ol>${laundryView(picks, L)}${gapView(w)}`;
    }
    return `<div class="head"><div class="grow"><h2>${title}</h2><p class="soft">${range}</p></div><div class="tools">
      <button class="btn icon" data-act="prev" aria-label="Previous week">‹</button><button class="btn icon" data-act="next" aria-label="Next week">›</button>
      <select data-act="allweather" aria-label="Weather for the whole week"><option value="" disabled${sameWx ? '' : ' selected'}>Mixed weather</option>${Object.entries(WEATHER).map(([k, v]) => `<option value="${k}"${k === sameWx ? ' selected' : ''}>${v.label} all week (${v.hint})</option>`).join('')}</select>
      <button class="btn" data-act="laundry">${laundry.on ? `Laundry: ${DAYS[laundry.pickup].slice(0, 3)} to ${DAYS[laundry.ret].slice(0, 3)}` : 'Laundry: off'}</button>
      <button class="btn primary" data-act="plan"${ready() && !gone ? '' : ' disabled'}>${some ? 'Plan again' : 'Plan this week'}</button></div></div>${body}`;
  }
  const thumbs = (list) => `<ul class="thumbs">${list.map(({ item, note }) => `<li>${img(item)}<span>${esc(item.name)}${note ? `<br><span class="soft">${note}</span>` : ''}</span></li>`).join('')}</ul>`;
  function laundryView(picks, L) {
    if (!L) return '';
    const give = [], back = [];
    for (const item of known()) {
      for (const t of E.washLog(item, E.wearsOf(item.id, picks, L), L).trips) {
        const worn = `Worn ${plus(monday, t.worn).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })}`;
        if (t.out === L.pickup) give.push({ item, note: worn });
        if (t.back === L.ret) back.push({ item, note: worn });
      }
      if (item.away && item.away.until === L.ret) back.push({ item, note: 'At the laundry' });
    }
    const f = (n) => `${DAYS[n]} ${plus(monday, n).getDate()}`, need = E.needed(L), g = E.bySlot(known());
    const tops = g.top.length + g.full.length, short = [];
    if (tops < need.tops) short.push(`${need.tops} tops (you have ${tops})`);
    if (g.bottom.length < need.bottoms) short.push(`${need.bottoms} bottoms (you have ${g.bottom.length})`);
    return `<section class="more"><h3>Laundry</h3><p>${short.length ? `With this schedule, never repeating something unwashed takes about ${short.join(' and ')}.` : 'You own enough to go week after week without wearing anything unwashed.'}</p>
      <div class="wash"><div><h4>Give on ${f(L.pickup)}</h4>${give.length ? thumbs(give) : '<p class="soft">Nothing recorded as worn yet.</p>'}</div><div><h4>Back on ${f(L.ret)}</h4>${back.length ? thumbs(back) : '<p class="soft">Nothing due back.</p>'}</div></div></section>`;
  }
  function dayView(d, i, date, picks, L) {
    const p = parts(d), today = iso(date) === iso(new Date());
    const name = date.toLocaleDateString('en-GB', { weekday: 'long' });
    let look = `<p class="none">${isPast(i) ? 'No record of what you wore.' : 'No outfit yet.'}</p>`, info = '';
    const trip = d.trip && trips.find((t) => t.id === d.trip);
    const away = L && L.skip.some(([a, b]) => i > a && i <= b);
    const mark = trip ? `Trip: ${esc(trip.name)}` : !L || away ? '' : i === L.pickup ? 'Laundry goes out' : i === L.ret ? 'Laundry is back' : '';
    if (p) {
      const shown = SLOTS.filter((s) => p[s]);
      const unwashed = L ? shown.map((s) => p[s]).filter((x) => E.washLog(x, E.wearsOf(x.id, picks, L), L).clash.includes(i)) : [];
      look = `<div class="look${p.layer ? ' layered' : ''}${p.shoes && p.extra ? ' extras' : ''}">${shown.map((s) => `<button class="piece ${s}" data-act="swap" data-day="${i}" data-slot="${s}" title="Swap ${esc(p[s].name)}" aria-label="Swap ${esc(p[s].name)}">${img(p[s])}</button>`).join('')}</div>`;
      info = `<div class="info"><span class="score">${Math.round(E.scoreOutfit(p, d.occasion, d.weather).score)}% match</span><p class="why">${esc(E.explain(p, d.occasion, d.weather))}</p>${unwashed.length ? `<p class="unwashed">Needs a wash first: ${esc(unwashed.map((x) => x.name).join(', '))}</p>` : ''}</div>`;
    }
    return `<li class="day${today ? ' today' : ''}"><div class="date"><b>${name}</b><span class="soft">${date.getDate()}</span>${mark ? `<span class="mark">${mark}</span>` : ''}</div>
      <div class="set"><select data-act="occasion" data-day="${i}" aria-label="${name} occasion"${trip ? ' disabled' : ''}>${options(OCCASIONS, d.occasion)}</select><select data-act="weather" data-day="${i}" aria-label="${name} weather"${trip ? ' disabled' : ''}>${options(WEATHER, d.weather)}</select></div>
      ${look}${info}<div class="acts">${trip ? `<button class="btn" data-act="opentrip" data-id="${trip.id}">Open trip</button></div></li>` : `<button class="btn" data-act="another" data-day="${i}"${d.locked ? ' disabled' : ''}>${p ? 'Another' : 'Add outfit'}</button><button class="btn" data-act="lock" data-day="${i}" aria-pressed="${d.locked}"${p ? '' : ' disabled'}>${d.locked ? 'Locked' : 'Lock'}</button></div></li>`}`;
  }
  function gapView(w) {
    const g = E.gaps(known(), w.days);
    if (!g.length) return '';
    return `<section class="more"><h3>What would help most</h3><p>Single pieces that would lift this week's outfits the most, given what you already own.</p><ul class="gaps">${g.map((x) => `<li><span class="sw" style="background:${x.color}"></span><div><b>${cap(E.colourName(x.color))} ${TYPES[x.type].label.toLowerCase()}</b><br><span class="soft">Best for ${WEATHER[x.day.weather].label.toLowerCase()} ${OCCASIONS[x.day.occasion].label.toLowerCase()} days</span></div></li>`).join('')}</ul></section>`;
  }
  /* ---------- best combinations ---------- */
  const best = { occasion: '', weather: '', must: [], shown: 12, list: [] };
  const ORDER = ['top', 'full', 'bottom', 'layer', 'shoes', 'extra'];
  function bestView() {
    if (!ready()) return `<div class="empty"><h2>Best combinations</h2><p>Add at least one top and one bottom to your closet, and confirm anything under Check these.</p></div>`;
    if (!best.weather) best.weather = week(startOf(startToday())).days[dayNo(startToday(), startOf(startToday()))].weather;
    best.must = best.must.filter((id) => known().some((i) => i.id === id));
    const must = best.must.map(byId), slotOf = (i) => TYPES[i.type].slot;
    best.list = E.ranking(known(), best.occasion ? [best.occasion] : Object.keys(OCCASIONS), best.weather, must);
    // the next two weeks, and which pieces are unwashed on each day
    const days = Array.from({ length: 14 }, (_, k) => { const date = plus(startToday(), k), m = startOf(date); return { date, day: week(m).days[dayNo(date, m)] }; });
    const L = washing(startToday(), 14), worn = days.map((x) => parts(x.day)), dirty = new Map();
    const isDirty = (it, k) => { const key = it.id + k; if (!dirty.has(key)) dirty.set(key, !!L && E.isDirty(it, k, worn, L)); return dirty.get(key); };
    const pieces = known().sort((a, b) => ORDER.indexOf(slotOf(a)) - ORDER.indexOf(slotOf(b)));
    const card = (c, n) => {
      const list = SLOTS.filter((s) => c.parts[s]).map((s) => c.parts[s]);
      return `<li class="combo"><div class="rank"><b>${n + 1}</b><span class="score">${Math.round(c.score)}% match</span>${best.occasion ? '' : `<span class="mark">${OCCASIONS[c.occasion].label}</span>`}</div>
        <div class="row">${list.map((i) => `<span class="piece" title="${esc(i.name)}">${img(i)}</span>`).join('')}</div>
        <p>${esc(list.map((i) => i.name).join(', '))}</p><p class="why">${esc(E.explain(c.parts, c.occasion, best.weather))}</p>
        <select data-act="wearon" data-n="${n}" aria-label="Wear outfit ${n + 1} on"><option value="">Wear it on…</option>${days.map(({ date, day }, k) => `<option value="${k}"${day.trip ? ' disabled' : ''}>${k === 0 ? 'Today' : k === 1 ? 'Tomorrow' : date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}${day.trip ? ' (on a trip)' : list.some((i) => isDirty(i, k)) ? ' (needs a wash)' : ''}</option>`).join('')}</select></li>`;
    };
    return `<div class="head"><div class="grow"><h2>Best combinations</h2><p class="soft">${must.length ? `${best.list.length} ${best.list.length === 1 ? 'outfit' : 'outfits'} with ${esc(must.map((i) => i.name).join(' and '))}` : `${best.list.length} pairings from your closet, best first`}</p></div><div class="tools">
      <select data-act="bestocc" aria-label="Occasion"><option value="">Any occasion</option>${options(OCCASIONS, best.occasion)}</select>
      <select data-act="bestwx" aria-label="Weather">${Object.entries(WEATHER).map(([k, v]) => `<option value="${k}"${k === best.weather ? ' selected' : ''}>${v.label} (${v.hint})</option>`).join('')}</select></div></div>
      <section class="around"><h3>Build around a piece ${must.length ? '<button class="btn" data-act="clearmust">Clear</button>' : ''}</h3>
      <div class="strip" id="strip">${pieces.map((i) => `<button data-act="must" data-id="${i.id}" aria-pressed="${best.must.includes(i.id)}" aria-label="${esc(i.name)}" title="${esc(i.name)}">${img(i)}</button>`).join('')}</div></section>
      ${best.list.length ? `<ol class="combos">${best.list.slice(0, best.shown).map(card).join('')}</ol>${best.list.length > best.shown ? '<button class="btn more-btn" data-act="morebest">Show more</button>' : ''}` : '<p class="none">Those pieces do not make a full outfit together. Take one away.</p>'}`;
  }
  function renderBest() { // keep the strip where it was scrolled to
    const x = $('#strip') ? $('#strip').scrollLeft : 0, id = document.activeElement && document.activeElement.dataset.id;
    render();
    if ($('#strip')) $('#strip').scrollLeft = x;
    const again = id && [...document.querySelectorAll('#strip button')].find((b) => b.dataset.id === id);
    if (again) again.focus({ preventScroll: true });
  }
  function wearOn(n, k) {
    const c = best.list[n], date = plus(startToday(), k), m = startOf(date), w = week(m), i = dayNo(date, m), before = { ...w.days[i] };
    Object.assign(w.days[i], { ids: toIds(c.parts), occasion: c.occasion, weather: best.weather, locked: true, seen: [] });
    put('weeks', w); render();
    toast(`Outfit saved for ${date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}.`, 'Undo', () => { w.days[i] = before; put('weeks', w); render(); });
  }

  function tripsView() {
    const today = iso(startToday()), list = [...trips].sort((a, b) => (a.end < today) - (b.end < today) || a.start.localeCompare(b.start));
    const add = `<button class="btn primary" data-act="newtrip"${ready() ? '' : ' disabled'}>Plan a trip</button>`;
    if (!list.length) return `<div class="empty"><h2>Pack only what you will wear</h2><p>${ready() ? 'Give the dates and the weather. Almirah picks an outfit for each day, reuses shoes and bottoms to keep the bag light, and makes a list to tick off.' : 'Add at least one top and one bottom to your closet first. Then Almirah can plan outfits for each day away and make a packing list.'}</p>${add}</div>`;
    const t = list.find((x) => x.id === openTrip) || list[0];
    const f = (s) => parse(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const ds = tripDays(t), picks = ds.map((x) => parts(x.day)), L = tripWash(t, ds.length), pack = new Map();
    picks.forEach((p) => p && SLOTS.forEach((s) => p[s] && pack.set(p[s], (pack.get(p[s]) || 0) + 1)));
    const items2 = [...pack].sort((a, b) => ORDER.indexOf(TYPES[a[0].type].slot) - ORDER.indexOf(TYPES[b[0].type].slot));
    const dirtyAtStart = new Set(items2.map(([i]) => i).filter((i) => E.isDirty(i, 0, [], L)));
    const tabs = list.length > 1 ? `<div class="tools tabs">${list.map((x) => `<button class="btn" data-act="opentrip" data-id="${x.id}" aria-pressed="${x === t}">${esc(x.name)}</button>`).join('')}</div>` : '';
    const rows = ds.map(({ date, day, index, monday: m }, k) => {
      const p = picks[k], shown = p ? SLOTS.filter((s) => p[s]) : [];
      const bad = shown.map((s) => p[s]).filter((x) => dirtyAtStart.has(x) || E.washLog(x, E.wearsOf(x.id, picks, L), L).clash.includes(k));
      return `<li class="tday"><div class="date"><b>${date.toLocaleDateString('en-GB', { weekday: 'short' })}</b><span class="soft">${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div>
        <select data-act="tripocc" data-day="${k}" aria-label="Plan for ${date.toDateString()}">${options(OCCASIONS, day.occasion)}</select>
        <div class="row">${p ? shown.map((s) => `<button class="piece" data-act="swap" data-day="${index}" data-week="${iso(m)}" data-slot="${s}" aria-label="Swap ${esc(p[s].name)}" title="Swap ${esc(p[s].name)}">${img(p[s])}</button>`).join('') : '<p class="none">No outfit yet.</p>'}</div>
        <button class="btn" data-act="tripanother" data-day="${k}">Another</button>${bad.length ? `<p class="unwashed">Needs a wash first: ${esc(bad.map((x) => x.name).join(', '))}</p>` : ''}</li>`;
    }).join('');
    const total = items2.length + t.extras.length, done = items2.filter(([i]) => t.packed[i.id]).length + t.extras.filter((x) => x.done).length;
    return `<div class="head"><div class="grow"><h2>${esc(t.name)}</h2><p class="soft">${f(t.start)} to ${f(t.end)}, ${ds.length} ${ds.length === 1 ? 'day' : 'days'}, ${WEATHER[t.weather].label.toLowerCase()}</p></div><div class="tools"><button class="btn" data-act="edittrip" data-id="${t.id}">Edit</button><button class="btn danger" data-act="deltrip" data-id="${t.id}">Delete</button>${add}</div></div>${tabs}
      <div class="trip"><section><h3>Day by day</h3><ol class="tdays">${rows}</ol></section>
      <section class="bag"><h3>Packing list <span class="soft" id="packed">${done} of ${total} packed</span></h3>
      <ul class="checks">${items2.map(([i, n]) => `<li><label><input type="checkbox" data-act="pack" data-id="${i.id}"${t.packed[i.id] ? ' checked' : ''}>${img(i)}<span>${esc(i.name)}<br><span class="soft">${n === 1 ? 'Worn once' : `Worn ${n} days`}</span></span></label></li>`).join('')}</ul>
      <h4>Everything else</h4><ul class="checks plain">${t.extras.map((x, k) => `<li><label><input type="checkbox" data-act="packextra" data-day="${k}"${x.done ? ' checked' : ''}><span>${esc(x.text)}</span></label>${x.key.startsWith('own') ? `<button class="x" data-act="dropextra" data-day="${k}" aria-label="Remove ${esc(x.text)}">×</button>` : ''}</li>`).join('')}</ul>
      <form class="own" id="own"><input name="text" maxlength="60" placeholder="Something else to bring" aria-label="Something else to bring"><button class="btn">Add</button></form></section></div>`;
  }
  const currentTrip = () => {
    const today = iso(startToday()), list = [...trips].sort((a, b) => (a.end < today) - (b.end < today) || a.start.localeCompare(b.start));
    return list.find((x) => x.id === openTrip) || list[0];
  };
  function countPacked() {
    const all = document.querySelectorAll('.bag input[type=checkbox]');
    $('#packed').textContent = `${[...all].filter((c) => c.checked).length} of ${all.length} packed`;
  }
  function closetView() {
    const checks = items.filter((i) => i.check), g = E.bySlot(items.filter((i) => !i.check));
    const card = (it) => `<div class="card${it.check ? ' check' : ''}"><button class="open" data-act="edit" data-id="${it.id}"><span class="pic">${img(it)}</span><span class="nm">${esc(it.name)}</span><span class="soft">${it.check ? it.unread ? 'Not recognised yet' : 'Is this right?' : it.awayUntil && parse(it.awayUntil) > startToday() ? `At the laundry until ${DAYS[(parse(it.awayUntil).getDay() + 6) % 7]}` : TYPES[it.type].label}</span></button>${it.check ? `<select data-act="settype" data-id="${it.id}" aria-label="Type of ${esc(it.name)}">${typeOptions(it.type)}</select><button class="btn" data-act="confirm" data-id="${it.id}">Looks right</button>` : ''}</div>`;
    const group = (title, list, extra = '') => (list.length || extra ? `<section class="group"><h3>${title} <span class="soft">${list.length || ''}</span></h3><div class="grid">${extra}${list.map(card).join('')}</div></section>` : '');
    const wait = Array(busy).fill('<div class="card busy"><span class="pic">Reading photo…</span></div>').join('');
    const samples = items.some((i) => i.sample);
    return `<div class="head"><div class="grow"><h2>Closet</h2><p class="soft">Select a piece to correct its type, colour or name.</p></div><div class="tools">${samples ? '<button class="btn" data-act="nosamples">Remove example clothes</button>' : ''}${ready() ? '<button class="btn primary" data-act="goplan">See the week</button>' : ''}</div></div>
      ${wait ? group('Adding', [], wait) : ''}${group(`Check these`, checks).replace('</h3>', checks.length > 1 ? ' <button class="btn" data-act="confirmall">All correct</button></h3>' : '</h3>')}${group('Tops', g.top)}${group('Bottoms', g.bottom)}${group('One-piece', g.full)}${group('Layers', g.layer)}${group('Shoes', g.shoes)}${group('Accessories', g.extra)}`;
  }

  /* ---------- adding photos ---------- */
  let queue = Promise.resolve(), reading = false;
  const autoName = (it) => cap(`${E.colourName(it.color)} ${TYPES[it.type].label.toLowerCase()}`);
  // Photos are saved straight away; the recogniser fills in types afterwards.
  function add(files) {
    const pics = [...files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|avif)$/i.test(f.name));
    if (!pics.length) return toast('Those files are not images.');
    busy += pics.length; view = 'closet'; render();
    const bad = [];
    for (const f of pics) queue = queue.then(async () => {
      try {
        const { photo, cut, color } = await Vision.prepare(f);
        const it = { id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()), type: 'tshirt', pattern: 'plain', color, photo, cut, useCut: !!cut, check: true, unread: true, added: Date.now() };
        it.name = autoName(it);
        items.push(it);
        await put('items', it);
      } catch (e) { console.warn(e); bad.push(f.name); }
      busy--; render();
    });
    queue = queue.then(() => {
      if (bad.length) toast(`Could not open ${bad.join(', ')}.${bad.some((n) => /hei[cf]$/i.test(n)) ? ' This browser cannot read HEIC: use Safari or export as JPEG.' : ''}`);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      readAll();
    });
  }
  const unread = () => items.filter((i) => i.unread);
  async function readAll() {
    if (reading || !unread().length) return;
    reading = true;
    let failed = false;
    try {
      let it;
      while ((it = unread()[0])) {
        status(`Recognising your clothes: ${unread().length} to go`);
        const r = await Vision.recognise(it.photo, (a, b) => {
          if (b > 5e6 && a < b) status(`Getting the clothes recogniser (one-time download): ${Math.round(a / 1e6)} of ${Math.round(b / 1e6)} MB. You can choose types yourself meanwhile.`);
        });
        if (!it.unread || !items.includes(it)) continue; // settled by hand while we were looking
        const auto = it.name === autoName(it);
        Object.assign(it, { type: r.type, pattern: r.pattern, check: r.sure < 0.45, unread: false });
        if (auto) it.name = autoName(it);
        await put('items', it);
        // don't pull a type menu out from under someone
        if (!(document.activeElement && document.activeElement.dataset.act === 'settype')) render();
      }
    } catch (e) { console.warn('Recogniser unavailable', e); failed = true; }
    reading = false;
    render();
    if (!failed) return status('');
    const n = unread().length;
    if (n) status(`The clothes recogniser could not load, so choose the type of ${n} ${n === 1 ? 'piece' : 'pieces'} yourself.`, true, 'Try again', readAll);
    else status('');
  }

  /* ---------- dialogs ---------- */
  const dlg = $('#dlg');
  function editItem(it) {
    const isAway = !!it.awayUntil && parse(it.awayUntil) > startToday();
    dlg.innerHTML = `<form class="edit" method="dialog"><div class="pic">${img(it)}${it.cut && it.photo ? `<label class="tick"><input type="checkbox" name="cut"${it.useCut ? ' checked' : ''}> Remove background</label>` : ''}</div>
      <div class="form"><label>Name<input name="name" maxlength="60" value="${esc(it.name)}"></label>
      <label>Type<select name="type">${typeOptions(it.type)}</select></label>
      <label>Main colour<input type="color" name="color" value="${it.color}"></label>
      <label>Pattern<select name="pattern">${options(PATTERNS, it.pattern)}</select></label>
      <label>How dressy<select name="formality"><option value="">Usual for this type</option>${[['1.4', 'Sporty'], ['2.3', 'Relaxed'], ['3.2', 'Smart'], ['4.2', 'Formal']].map(([v, l]) => `<option value="${v}"${String(it.formality) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>How warm<select name="warmth"><option value="">Usual for this type</option>${[['0', 'Very light'], ['1', 'Light'], ['2', 'Warm'], ['3', 'Very warm']].map(([v, l]) => `<option value="${v}"${String(it.warmth) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      ${laundry.on ? `<label class="tick"><input type="checkbox" name="away"${isAway ? ' checked' : ''}> At the laundry now, back ${DAYS[laundry.ret]}</label>` : ''}
      <div class="foot"><button type="button" class="btn danger" data-act="remove" data-id="${it.id}">Remove</button><button class="btn primary" value="save">Save</button></div></div></form>`;
    const f = $('form', dlg);
    if (f.cut) f.cut.onchange = () => { $('img', f).src = src({ ...it, id: it.id + '-preview', useCut: f.cut.checked }); };
    dlg.returnValue = '';
    dlg.onclose = () => {
      if (dlg.returnValue !== 'save') return;
      const auto = it.name === autoName(it), typed = f.name && f.elements.name.value.trim();
      const renamed = typed && typed !== it.name;
      it.type = f.type.value; it.color = f.color.value; it.pattern = f.pattern.value; it.check = false; it.unread = false;
      if (f.cut) it.useCut = f.cut.checked;
      if (f.away && f.away.checked !== isAway) {
        if (f.away.checked) { it.awayFrom = iso(startToday()); it.awayUntil = iso(nextReturn()); } else { delete it.awayFrom; delete it.awayUntil; it.away = null; }
      }
      for (const k of ['formality', 'warmth']) if (f[k].value === '') delete it[k]; else it[k] = Number(f[k].value);
      it.name = renamed ? typed : auto ? autoName(it) : it.name;
      put('items', it); render();
    };
    dlg.showModal();
  }
  const clashingTrip = (t) => trips.find((o) => o.id !== t.id && o.start <= t.end && o.end >= t.start);
  function tripDialog(old) {
    const t = old || { name: '', start: iso(plus(startToday(), 1)), end: iso(plus(startToday(), 4)), weather: 'mild', occasion: 'casual' };
    dlg.innerHTML = `<form class="form" method="dialog"><h3>${old ? 'Edit trip' : 'Plan a trip'}</h3>
      <label>Where to<input name="dest" required maxlength="40" value="${esc(t.name)}" placeholder="Goa"></label>
      <label>Leaving<input type="date" name="from" required value="${t.start}"></label>
      <label>Back home<input type="date" name="to" required value="${t.end}"></label>
      <label>Weather there<select name="wx">${Object.entries(WEATHER).map(([k, v]) => `<option value="${k}"${k === t.weather ? ' selected' : ''}>${v.label} (${v.hint})</option>`).join('')}</select></label>
      <label>Mostly for<select name="occ">${options(OCCASIONS, t.occasion)}</select></label>
      <p class="soft">You can change the plan for single days afterwards.</p><p class="unwashed" role="alert" id="tripErr"></p>
      <div class="foot"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary" value="save">${old ? 'Save and plan again' : 'Plan trip'}</button></div></form>`;
    const f = $('form', dlg);
    dlg.onclose = null;
    $('[data-close]', dlg).onclick = () => dlg.close();
    f.onsubmit = (e) => {
      const next = { id: old ? old.id : 't' + Date.now(), name: f.dest.value.trim(), start: f.from.value, end: f.to.value, weather: f.wx.value, occasion: f.occ.value, packed: old ? old.packed : {}, extras: old ? old.extras : [] };
      const over = clashingTrip(next);
      const err = !next.name ? 'Say where you are going.' : next.end < next.start ? 'The return date is before you leave.' : dayNo(parse(next.end), parse(next.start)) > 20 ? 'Trips can be up to 21 days. Split a longer one in two.' : over ? `These dates overlap with ${over.name}.` : '';
      if (err) { e.preventDefault(); $('#tripErr').textContent = err; return; }
      if (old) { releaseTrip(old); trips = trips.filter((x) => x !== old); }
      next.extras = essentials(next);
      trips.push(next); saveTrips(); openTrip = next.id; view = 'trips';
      tripDays(next).forEach(({ day }) => { day.occasion = next.occasion; day.weather = next.weather; day.seen = []; day.ids = null; });
      planTrip(next);
      const all = old ? [old, next] : [next];
      replanAround(parse(all.map((x) => x.start).sort()[0]), parse(all.map((x) => x.end).sort().pop()));
      render();
    };
    dlg.showModal();
  }
  document.addEventListener('submit', (e) => {
    if (e.target.id !== 'own') return;
    e.preventDefault();
    const text = e.target.text.value.trim();
    if (!text) return;
    currentTrip().extras.push({ key: 'own' + Date.now(), text, done: false }); saveTrips(); render(); $('#own input').focus();
  });
  function laundryDialog() {
    const days = (v) => DAYS.map((d, i) => `<option value="${i}"${i === v ? ' selected' : ''}>${d}</option>`).join('');
    dlg.innerHTML = `<form class="form" method="dialog"><h3>Laundry</h3>
      <label class="tick"><input type="checkbox" name="on"${laundry.on ? ' checked' : ''}> Plan around my laundry</label>
      <label>Clothes go out on<select name="pickup">${days(laundry.pickup)}</select></label>
      <label>Clothes come back on<select name="ret">${days(laundry.ret)}</select></label>
      <label>Wear bottoms before washing<select name="bottoms">${['Once', 'Twice', 'Three times'].map((l, i) => `<option value="${i + 1}"${i + 1 === laundry.bottoms ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <p class="soft">Tops, dresses and sarees are washed after every wear. Layers, shoes and accessories stay home. Anything worn on the day clothes go out waits for the next pickup.</p>
      <div class="foot"><button class="btn" value="">Cancel</button><button class="btn primary" value="save">Save and plan again</button></div></form>`;
    const f = $('form', dlg);
    dlg.returnValue = '';
    dlg.onclose = () => {
      if (dlg.returnValue !== 'save') return;
      laundry = { on: f.on.checked, pickup: +f.pickup.value, ret: +f.ret.value, bottoms: +f.bottoms.value };
      try { localStorage.setItem('almirah-laundry', JSON.stringify(laundry)); } catch (e) { /* lasts for this visit */ }
      if (ready()) plan();
      render();
    };
    dlg.showModal();
  }
  function swapPiece(i, slot, start = monday) {
    const d = week(start).days[i], p = parts(d);
    const L = washing(start), picks = week(start).days.map(parts), state = (it) => {
      if (!L) return 'ok';
      if (E.washLog(it, [...E.wearsOf(it.id, picks, L, i), i], L).clash.includes(i)) return 'dirty';
      return E.isClean(it, i, picks, L) ? 'ok' : 'later'; // clean now, but planned again before it can be washed
    };
    const alts = E.alternatives(known(), p, slot, d.occasion, d.weather).map((a) => ({ ...a, state: state(a.item) })).sort((a, b) => (a.state === 'dirty') - (b.state === 'dirty'));
    const optional = slot === 'layer' || slot === 'extra';
    dlg.innerHTML = `<div class="swap"><header><div><h3>Swap the ${esc(TYPES[p[slot].type].label.toLowerCase())}</h3><p class="soft">Best match with the rest of the outfit first.</p></div><div class="tools">${optional ? '<button class="btn" data-pick="">Wear without</button>' : ''}<button class="btn" data-close>Close</button></div></header>
      <div class="grid">${alts.map((a) => `<button class="opt" data-pick="${a.item.id}"${a.item.id === p[slot].id ? ' aria-current="true"' : ''}><span class="pic">${img(a.item)}</span><span>${esc(a.item.name)}</span><span class="soft">${a.state === 'dirty' ? 'Needs a wash first' : `${Math.round(a.score)}% match`}${a.state === 'later' ? '<br>Also planned later' : ''}</span></button>`).join('')}</div></div>`;
    dlg.onclose = null;
    dlg.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => {
      if (b.dataset.pick) d.ids[slot] = b.dataset.pick; else delete d.ids[slot];
      put('weeks', week(start)); dlg.close(); render();
    }));
    $('[data-close]', dlg).onclick = () => dlg.close();
    dlg.showModal();
  }
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });

  /* ---------- actions ---------- */
  async function removeItems(gone, text) {
    items = items.filter((i) => !gone.includes(i));
    for (const i of gone) await drop('items', i.id);
    render();
    toast(text, 'Undo', async () => { items.push(...gone); items.sort((a, b) => a.added - b.added); for (const i of gone) await put('items', i); render(); });
  }
  const act = {
    prev() { monday = plus(monday, -7); render(); },
    next() { monday = plus(monday, 7); render(); },
    plan() { week().days.forEach((d) => { d.seen = d.locked || !parts(d) ? [] : [E.keyOf(parts(d))]; }); plan(); render(); },
    goplan() { view = 'week'; if (!isPast(6) && !week().days.some(parts)) plan(); render(); scrollTo(0, 0); },
    laundry: laundryDialog,
    another(b) { const i = +b.dataset.day, d = week().days[i], p = parts(d); if (p) d.seen.push(E.keyOf(p)); if (d.seen.length > 40) d.seen.shift(); plan([i]); render(); },
    lock(b) { const d = week().days[+b.dataset.day]; d.locked = !d.locked; put('weeks', week()); render(); },
    swap(b) { swapPiece(+b.dataset.day, b.dataset.slot, b.dataset.week ? parse(b.dataset.week) : monday); },
    must(b) {
      const it = byId(b.dataset.id), slot = TYPES[it.type].slot, on = best.must.includes(it.id);
      // one piece per slot, and a one-piece replaces a top and bottom
      const clash = (s) => s === slot || (slot === 'full' && (s === 'top' || s === 'bottom')) || (s === 'full' && (slot === 'top' || slot === 'bottom'));
      best.must = best.must.filter((id) => id !== it.id && !clash(TYPES[byId(id).type].slot));
      if (!on) best.must.push(it.id);
      best.shown = 12; renderBest();
    },
    clearmust() { best.must = []; best.shown = 12; renderBest(); },
    morebest() { best.shown += 12; renderBest(); },
    newtrip() { tripDialog(); },
    edittrip(b) { tripDialog(trips.find((t) => t.id === b.dataset.id)); },
    opentrip(b) { openTrip = b.dataset.id; view = 'trips'; render(); scrollTo(0, 0); },
    tripanother(b) { const t = currentTrip(), k = +b.dataset.day, d = tripDays(t)[k].day, p = parts(d); if (p) d.seen.push(E.keyOf(p)); if (d.seen.length > 40) d.seen.shift(); planTrip(t, [k]); render(); },
    dropextra(b) { currentTrip().extras.splice(+b.dataset.day, 1); saveTrips(); render(); },
    deltrip(b) {
      const t = trips.find((x) => x.id === b.dataset.id), ds = tripDays(t), before = ds.map((x) => ({ ...x.day }));
      releaseTrip(t); trips = trips.filter((x) => x !== t); saveTrips(); replanAround(parse(t.start), parse(t.end)); render();
      toast(`${t.name} deleted.`, 'Undo', () => {
        if (clashingTrip(t)) return toast('Another trip now covers those dates.');
        trips.push(t); saveTrips(); ds.forEach((x, k) => Object.assign(x.day, before[k])); saveWeeks(ds); replanAround(parse(t.start), parse(t.end)); render();
      });
    },
    edit(b) { editItem(byId(b.dataset.id)); },
    confirm(b) { const it = byId(b.dataset.id); it.check = false; it.unread = false; put('items', it); render(); },
    confirmall() { for (const it of items.filter((i) => i.check)) { it.check = false; it.unread = false; put('items', it); } render(); },
    remove(b) { const it = byId(b.dataset.id); dlg.close(); removeItems([it], `${it.name} removed.`); },
    nosamples() { removeItems(items.filter((i) => i.sample), 'Example clothes removed.'); },
    async samples() { const s = await Samples(); items.push(...s); for (const i of s) await put('items', i); act.goplan(); },
  };
  const replan = (i) => { if (week().days[i].locked || isPast(i)) put('weeks', week()); else plan([i]); render(); };
  const change = {
    bestocc(s) { best.occasion = s.value; best.shown = 12; renderBest(); },
    bestwx(s) { best.weather = s.value; best.shown = 12; renderBest(); },
    wearon(s) { if (s.value !== '') wearOn(+s.dataset.n, +s.value); },
    pack(c) { const t = currentTrip(); if (c.checked) t.packed[c.dataset.id] = true; else delete t.packed[c.dataset.id]; saveTrips(); countPacked(); },
    packextra(c) { currentTrip().extras[+c.dataset.day].done = c.checked; saveTrips(); countPacked(); },
    tripocc(s) { const t = currentTrip(), k = +s.dataset.day, d = tripDays(t)[k].day; d.occasion = s.value; d.seen = []; planTrip(t, [k]); render(); },
    occasion(s) { const i = +s.dataset.day, d = week().days[i]; d.occasion = s.value; d.seen = []; replan(i); },
    weather(s) { const i = +s.dataset.day, d = week().days[i]; d.weather = s.value; d.seen = []; replan(i); },
    allweather(s) { week().days.forEach((d, i) => { if (!isPast(i) && !d.trip) { d.weather = s.value; d.seen = []; } }); plan(); render(); },
    settype(s) { const it = byId(s.dataset.id), auto = it.name === autoName(it); it.type = s.value; if (auto) it.name = autoName(it); it.check = false; it.unread = false; put('items', it); render(); },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act],button[data-view]');
    if (!b) return;
    if (b.dataset.view) { view = b.dataset.view; if (view === 'week' && ready() && !isPast(6) && !week().days.some(parts)) plan(); render(); } else act[b.dataset.act](b);
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'file') { add(e.target.files); e.target.value = ''; return; }
    const a = e.target.dataset.act;
    if (a && change[a]) change[a](e.target);
  });
  let depth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  addEventListener('dragenter', (e) => { if (hasFiles(e)) { depth++; $('#drop').hidden = false; } });
  addEventListener('dragleave', (e) => { if (hasFiles(e) && --depth <= 0) { depth = 0; $('#drop').hidden = true; } });
  addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  addEventListener('drop', (e) => { if (hasFiles(e)) { e.preventDefault(); depth = 0; $('#drop').hidden = true; add(e.dataTransfer.files); } });
  addEventListener('paste', (e) => { if (e.clipboardData && e.clipboardData.files.length) add(e.clipboardData.files); });

  (async function start() {
    try {
      db = await openDb();
      items = (await tx('items', 'readonly', (s) => s.getAll())).filter((i) => TYPES[i.type]).sort((a, b) => a.added - b.added);
      (await tx('weeks', 'readonly', (s) => s.getAll())).forEach((w) => weeks.set(w.id, w));
    } catch (e) { console.error(e); status('This browser is blocking storage, so your closet cannot be saved. Private windows often do this.', true); }
    render(); readAll();
  })();
})();
