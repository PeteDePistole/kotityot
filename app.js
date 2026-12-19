/* Kotityöt — paikallinen PWA. Data tallentuu selaimen localStorageen. */
(() => {
  'use strict';

  const STORE_KEY = 'kotityot.v1';
  const ME_KEY = 'kotityot.me';
  const PEOPLE = ['a', 'b'];
  const DAY_NAMES = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'];
  const MONTHS = ['tammikuu', 'helmikuu', 'maaliskuu', 'huhtikuu', 'toukokuu', 'kesäkuu',
    'heinäkuu', 'elokuu', 'syyskuu', 'lokakuu', 'marraskuu', 'joulukuu'];

  /* ---------- Päivämääräapurit ---------- */
  const pad = n => String(n).padStart(2, '0');
  const dkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const todayKey = () => dkey(new Date());
  const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12); const wd = (x.getDay() + 6) % 7; return addDays(x, -wd); };
  const isoWeek = d => {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day);
    const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - y0) / 86400000 + 1) / 7);
  };
  const weekId = d => { const m = mondayOf(d); const th = addDays(m, 3); return `${th.getFullYear()}-W${pad(isoWeek(m))}`; };
  const daysBetween = (aKey, bKey) => Math.round((parseKey(bKey) - parseKey(aKey)) / 86400000);
  const fmtDay = k => { const d = parseKey(k); return `${DAY_NAMES[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}.`; };

  const fmtMin = m => {
    m = Math.round(m);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  };
  const fmtShort = m => { m = Math.round(m); return m < 60 ? `${m}′` : `${(m / 60).toFixed(m % 60 ? 1 : 0).replace('.', ',')} h`; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  /* ---------- Oletusdata ---------- */
  const CATEGORIES = [
    { id: 'kitchen', name: 'Keittiö ja ruoka' },
    { id: 'clean', name: 'Siivous' },
    { id: 'laundry', name: 'Pyykki' },
    { id: 'errands', name: 'Ostokset ja hankinnat' },
    { id: 'kids', name: 'Lapset' },
    { id: 'other', name: 'Muut' },
  ];
  const T = (name, cat, minutes) => ({ id: 't_' + name.toLowerCase().replace(/[^a-zåäö0-9]+/g, '_'), name, cat, minutes });
  const DEFAULT_TASKS = [
    T('Ruoan tekeminen', 'kitchen', 40),
    T('Tiskikoneen täyttö', 'kitchen', 8),
    T('Tiskikoneen tyhjennys', 'kitchen', 7),
    T('Keittiön siivous', 'kitchen', 15),
    T('Imurointi', 'clean', 30),
    T('Lattian pesu', 'clean', 40),
    T('Roskien vienti', 'clean', 5),
    T('Pyykkien pesu', 'laundry', 10),
    T('Pyykkien kuivaus', 'laundry', 15),
    T('Ruokaostokset', 'errands', 60),
    T('Lasten vaatteiden hankinta', 'errands', 60),
    T('Lasten kuljetus', 'kids', 30),
    T('Nukutus', 'kids', 30),
    T('Läksyissä auttaminen', 'kids', 20),
  ];
  const A = (name, minutesPerWeek) => ({ id: 'ar_' + uid(), name, owner: '', minutesPerWeek });
  const DEFAULT_AREAS = () => [
    A('Laskujen maksaminen', 20),
    A('Taloyhtiön asiat', 15),
    A('Vakuutukset ja kilpailutus', 15),
    A('Sähkösopimus ja -laskut', 10),
    A('Asumisen kustannusten hallinta', 15),
    A('Lasten aikataulut ja harrastukset', 30),
    A('Ruokalistan suunnittelu', 20),
  ];

  const freshState = () => ({
    version: 1,
    createdAt: todayKey(),
    people: { a: { name: 'Puoliso A' }, b: { name: 'Puoliso B' } },
    categories: CATEGORIES,
    tasks: DEFAULT_TASKS.map(t => ({ ...t })),
    areas: DEFAULT_AREAS(),
    entries: [],
    seenReports: [],
  });

  /* ---------- Tila ---------- */
  let state;
  try { state = JSON.parse(localStorage.getItem(STORE_KEY)) || freshState(); }
  catch { state = freshState(); }
  let me = localStorage.getItem(ME_KEY) || 'a';
  const save = () => localStorage.setItem(STORE_KEY, JSON.stringify(state));

  const ui = {
    view: 'log',
    logDate: todayKey(),
    weekOffset: 0,
    period: 'week',
    periodOffset: 0,
    lastEntryId: null,
  };

  const taskById = id => state.tasks.find(t => t.id === id);
  const catName = id => (state.categories.find(c => c.id === id) || { name: 'Muut' }).name;
  const pname = p => state.people[p]?.name || p;
  const other = p => (p === 'a' ? 'b' : 'a');

  /* ---------- Laskenta ---------- */
  function entriesIn(startKey, endKey) {
    return state.entries.filter(e => e.date >= startKey && e.date <= endKey);
  }
  // Vastuualueiden minuutit: viikkoaika × kuluneet päivät / 7 (rajattu aloituspäivään ja tähän päivään)
  function areaMinutes(startKey, endKey) {
    const s = startKey < state.createdAt ? state.createdAt : startKey;
    const e = endKey > todayKey() ? todayKey() : endKey;
    const res = { a: 0, b: 0 };
    if (e < s) return res;
    const days = daysBetween(s, e) + 1;
    for (const ar of state.areas) if (res[ar.owner] !== undefined) res[ar.owner] += (ar.minutesPerWeek || 0) * days / 7;
    return res;
  }
  function totals(startKey, endKey, { withAreas = true } = {}) {
    const t = { a: 0, b: 0 }, tasks = { a: 0, b: 0 }, byCat = {}, byTask = {};
    for (const e of entriesIn(startKey, endKey)) {
      tasks[e.person] += e.minutes;
      const task = taskById(e.taskId);
      const c = task ? task.cat : 'other';
      byCat[c] ??= { a: 0, b: 0 }; byCat[c][e.person] += e.minutes;
      byTask[e.taskId] ??= { a: 0, b: 0, na: 0, nb: 0 };
      byTask[e.taskId][e.person] += e.minutes; byTask[e.taskId]['n' + e.person]++;
    }
    const areas = withAreas ? areaMinutes(startKey, endKey) : { a: 0, b: 0 };
    for (const p of PEOPLE) t[p] = tasks[p] + areas[p];
    return { total: t, tasks, areas, byCat, byTask };
  }
  const pct = (x, sum) => (sum ? Math.round(x / sum * 100) : 0);

  function periodRange() {
    const now = new Date();
    if (ui.period === 'week') {
      const m = addDays(mondayOf(now), ui.periodOffset * 7);
      return { start: dkey(m), end: dkey(addDays(m, 6)), label: `Viikko ${isoWeek(m)}`, sub: `${fmtDay(dkey(m))} – ${fmtDay(dkey(addDays(m, 6)))}` };
    }
    if (ui.period === 'month') {
      const d = new Date(now.getFullYear(), now.getMonth() + ui.periodOffset, 1, 12);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);
      const name = MONTHS[d.getMonth()];
      return { start: dkey(d), end: dkey(end), label: name[0].toUpperCase() + name.slice(1), sub: String(d.getFullYear()) };
    }
    const first = state.entries.reduce((m, e) => (e.date < m ? e.date : m), state.createdAt);
    return { start: first, end: todayKey(), label: 'Koko ajalta', sub: `${fmtDay(first)} alkaen` };
  }

  /* ---------- Toiminnot ---------- */
  function addEntry(taskId, minutes, date = ui.logDate, person = me) {
    const e = { id: uid(), taskId, person, date, ts: Date.now(), minutes: Math.max(1, Math.round(minutes)), comments: [] };
    state.entries.push(e); save();
    ui.lastEntryId = e.id;
    return e;
  }
  function removeEntry(id) { state.entries = state.entries.filter(e => e.id !== id); save(); }

  /* ---------- Renderöinti ---------- */
  const $view = document.getElementById('view');
  const $sheet = document.getElementById('sheet');
  const $toast = document.getElementById('toast');

  function render() {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.view === ui.view));
    document.documentElement.style.setProperty('--me-soft', `var(--${me}-soft)`);
    renderMe();
    const fn = { log: viewLog, week: viewWeek, balance: viewBalance, settings: viewSettings }[ui.view];
    $view.innerHTML = fn();
    // Porrastettu sisääntulo vain näkymää vaihdettaessa, ei jokaisella kirjauksella
    const entering = ui.view !== lastView;
    lastView = ui.view;
    $view.classList.toggle('enter', entering);
    if (entering) {
      const groups = ['.panel', '.tile', '.entry', '.grid tbody tr', '.breakdown li', '.trend .wk', '.form-row', '.total'];
      for (const sel of groups) $view.querySelectorAll(sel).forEach((el, i) => el.style.setProperty('--i', Math.min(i, 24)));
    }
  }
  let lastView = null;

  function renderMe() {
    document.getElementById('meSwitch').innerHTML =
      `<span class="label">Kirjaaja</span>` +
      PEOPLE.map(p => `<button class="me-btn ${p === me ? 'active' : ''}" data-act="me" data-p="${p}">
        <span class="dot ${p}"></span>${esc(pname(p))}</button>`).join('');
  }

  const splitbar = (a, b, big = false) => {
    const s = a + b;
    return `<div class="splitbar ${big ? 'big' : ''}">${s ? `<span class="bg-a" style="width:${a / s * 100}%"></span><span class="bg-b" style="width:${b / s * 100}%"></span>` : ''}</div>`;
  };

  /* Kirjaa-näkymä */
  function viewLog() {
    const dayEntries = state.entries.filter(e => e.date === ui.logDate).sort((x, y) => y.ts - x.ts);
    const t = totals(ui.logDate, ui.logDate, { withAreas: false });
    const yKey = dkey(addDays(new Date(), -1));
    const isToday = ui.logDate === todayKey(), isY = ui.logDate === yKey;

    const cats = state.categories.map(c => {
      const tasks = state.tasks.filter(tk => tk.cat === c.id && !tk.archived);
      if (!tasks.length) return '';
      return `<section class="cat"><h2>${esc(c.name)}</h2><div class="tiles">${tasks.map(tk => {
        const marks = dayEntries.filter(e => e.taskId === tk.id).map(e => `<span class="dot ${e.person}"></span>`).join('');
        return `<button class="tile" data-task="${tk.id}">
          <span class="name">${esc(tk.name)}</span>
          <span class="meta"><span>${fmtMin(tk.minutes)}</span><span class="marks">${marks}</span></span>
        </button>`;
      }).join('')}</div></section>`;
    }).join('');

    const list = dayEntries.length ? `<ul class="entries">${dayEntries.map(e => {
      const tk = taskById(e.taskId);
      const time = new Date(e.ts);
      const comments = (e.comments || []).map(c => `<div class="comment"><b>${esc(pname(c.person))}:</b> ${esc(c.text)}</div>`).join('');
      return `<li class="entry">
        <span class="dot ${e.person}"></span>
        <div><div class="t">${esc(tk ? tk.name : 'Poistettu tehtävä')}</div>
          <div class="sub">${esc(pname(e.person))} · klo ${pad(time.getHours())}.${pad(time.getMinutes())}</div>${comments}</div>
        <span class="min">${fmtMin(e.minutes)}</span>
        <span style="display:flex">
          <button class="icon-btn ${e.comments?.length ? 'has' : ''}" data-act="comment" data-id="${e.id}" aria-label="Kommentoi">${ICON.comment}</button>
          ${e.person === me ? `<button class="icon-btn" data-act="del" data-id="${e.id}" aria-label="Poista">${ICON.x}</button>` : ''}
        </span>
      </li>`;
    }).join('')}</ul>` : `<div class="empty">Ei kirjauksia. Napauta tehtävää kirjataksesi sen,<br>pidä pohjassa muuttaaksesi kestoa.</div>`;

    return `<div class="split log">
      <div class="panel">
        <div class="panel-head">
          <h1>Mitä teit?</h1>
          <div class="chips">
            <button class="chip ${isToday ? 'active' : ''}" data-act="logdate" data-d="${todayKey()}">Tänään</button>
            <button class="chip ${isY ? 'active' : ''}" data-act="logdate" data-d="${yKey}">Eilen</button>
            <label class="chip ${!isToday && !isY ? 'active' : ''}"><input type="date" data-act="logdate-pick" value="${ui.logDate}" max="${todayKey()}"></label>
          </div>
        </div>
        ${cats}
      </div>
      <div class="panel narrow">
        <div class="panel-head"><h1>${isToday ? 'Tänään' : isY ? 'Eilen' : fmtDay(ui.logDate)}</h1></div>
        <div class="day-totals">${PEOPLE.map(p => `<div class="total"><div class="who"><span class="dot ${p}"></span>${esc(pname(p))}</div><div class="val">${fmtMin(t.tasks[p])}</div></div>`).join('')}</div>
        ${splitbar(t.tasks.a, t.tasks.b)}
        ${list}
      </div>
    </div>`;
  }

  /* Viikko-näkymä (habit-ruudukko) */
  function viewWeek() {
    const mon = addDays(mondayOf(new Date()), ui.weekOffset * 7);
    const days = [...Array(7)].map((_, i) => dkey(addDays(mon, i)));
    const tk = todayKey();
    const wk = state.entries.filter(e => e.date >= days[0] && e.date <= days[6]);
    const t = totals(days[0], days[6]);

    const rows = state.categories.map(c => {
      const tasks = state.tasks.filter(x => x.cat === c.id && (!x.archived || wk.some(e => e.taskId === x.id)));
      if (!tasks.length) return '';
      return `<tr class="cat-row"><td colspan="8"><h2>${esc(c.name)}</h2></td></tr>` + tasks.map(task =>
        `<tr><td class="task">${esc(task.name)}<span class="m">${task.minutes}′</span></td>${days.map(d => {
          const es = wk.filter(e => e.taskId === task.id && e.date === d);
          return `<td class="${d === tk ? 'today-col' : ''}"><button class="cell" data-act="cell" data-task="${task.id}" data-d="${d}" ${d > tk ? 'disabled' : ''}>
            ${es.length ? es.map(e => `<span class="dot ${e.person}"></span>`).join('') : `<span class="plus">·</span>`}</button></td>`;
        }).join('')}</tr>`).join('');
    }).join('');

    const dayTotals = p => days.map(d => {
      const m = wk.filter(e => e.date === d && e.person === p).reduce((s, e) => s + e.minutes, 0);
      return `<td class="c-${p}">${m ? fmtShort(m) : ''}</td>`;
    }).join('');

    return `<div class="split" style="grid-template-columns: 1fr 280px">
      <div class="panel">
        <div class="panel-head">
          <h1>Viikko ${isoWeek(mon)}</h1>
          <div class="week-nav">
            <button class="icon-btn" data-act="wk" data-n="-1" aria-label="Edellinen">${ICON.left}</button>
            <button class="chip ${ui.weekOffset === 0 ? 'active' : ''}" data-act="wk0">Tämä viikko</button>
            <button class="icon-btn" data-act="wk" data-n="1" ${ui.weekOffset >= 0 ? 'disabled style="opacity:.3"' : ''} aria-label="Seuraava">${ICON.right}</button>
          </div>
        </div>
        <table class="grid">
          <thead><tr><th style="width:30%"></th>${days.map((d, i) => `<th class="${d === tk ? 'today' : ''}">${DAY_NAMES[i]}<br>${parseKey(d).getDate()}.</th>`).join('')}</tr></thead>
          <tbody>${rows}</tbody>
          <tfoot>${PEOPLE.map(p => `<tr><td><span class="dot ${p}"></span> ${esc(pname(p))}</td>${dayTotals(p)}</tr>`).join('')}</tfoot>
        </table>
      </div>
      <div class="stack">
        <div class="panel">
          <h2 style="margin-bottom:12px">Viikon yhteensä</h2>
          ${PEOPLE.map(p => `<div class="total" style="margin-bottom:8px"><div class="who"><span class="dot ${p}"></span>${esc(pname(p))} · ${pct(t.total[p], t.total.a + t.total.b)} %</div><div class="val">${fmtMin(t.total[p])}</div>
            <div class="sub" style="font-size:12.5px;color:var(--muted)">tehtävät ${fmtMin(t.tasks[p])} · vastuut ${fmtMin(t.areas[p])}</div></div>`).join('')}
          ${splitbar(t.total.a, t.total.b, true)}
          <div class="btn-row"><button class="btn" data-act="report" data-week="${weekId(mon)}">Viikkoraportti</button></div>
        </div>
      </div>
    </div>`;
  }

  /* Tasapaino-näkymä */
  function viewBalance() {
    const r = periodRange();
    const t = totals(r.start, r.end);
    const sum = t.total.a + t.total.b;
    const diff = Math.abs(t.total.a - t.total.b);
    const more = t.total.a > t.total.b ? 'a' : 'b';
    let verdict;
    if (!sum) verdict = 'Ei vielä kirjauksia tälle jaksolle.';
    else if (pct(diff, sum) <= 5) verdict = `Jako on tasainen: ero on vain ${fmtMin(diff)}.`;
    else verdict = `<span class="c-${more}">${esc(pname(more))}</span> on tehnyt ${fmtMin(diff)} enemmän.<span class="sm">Tasajaossa kummankin osuus olisi ${fmtMin(sum / 2)}. Tasajakoon tarvitaan ${fmtMin(diff / 2)} töiden siirto: ${esc(pname(more))} → ${esc(pname(other(more)))}.</span>`;

    const cats = state.categories.map(c => ({ c, v: t.byCat[c.id] || { a: 0, b: 0 } }))
      .filter(x => x.v.a + x.v.b > 0)
      .sort((x, y) => (y.v.a + y.v.b) - (x.v.a + x.v.b));
    const areasRow = t.areas.a + t.areas.b > 0 ? [{ c: { name: 'Vastuualueet (mentaalinen kuorma)' }, v: t.areas }] : [];
    const breakdown = [...cats, ...areasRow].map(({ c, v }) => `<li>
        <div class="row"><span>${esc(c.name)}</span><span class="n"><span class="c-a">${fmtShort(v.a)}</span> · <span class="c-b">${fmtShort(v.b)}</span></span></div>
        ${splitbar(v.a, v.b)}</li>`).join('');

    // Trendi 8 viikkoa
    const mon0 = mondayOf(new Date());
    const weeks = [...Array(8)].map((_, i) => {
      const m = addDays(mon0, (i - 7) * 7);
      const tt = totals(dkey(m), dkey(addDays(m, 6)));
      return { label: `vk ${isoWeek(m)}`, ...tt.total };
    });
    const max = Math.max(1, ...weeks.map(w => Math.max(w.a, w.b)));
    const trend = weeks.map(w => `<div class="wk"><div class="bars">
      <span class="bg-a" style="height:${w.a / max * 100}%" title="${fmtMin(w.a)}"></span>
      <span class="bg-b" style="height:${w.b / max * 100}%" title="${fmtMin(w.b)}"></span></div>
      <span class="lbl">${w.label}</span></div>`).join('');

    return `<div class="split even">
      <div class="panel">
        <div class="panel-head">
          <div class="chips">
            ${[['week', 'Viikko'], ['month', 'Kuukausi'], ['all', 'Kaikki']].map(([k, l]) => `<button class="chip ${ui.period === k ? 'active' : ''}" data-act="period" data-p="${k}">${l}</button>`).join('')}
          </div>
          ${ui.period !== 'all' ? `<div class="week-nav">
            <button class="icon-btn" data-act="poff" data-n="-1">${ICON.left}</button>
            <button class="icon-btn" data-act="poff" data-n="1" ${ui.periodOffset >= 0 ? 'disabled style="opacity:.3"' : ''}>${ICON.right}</button></div>` : ''}
        </div>
        <h1 style="font-size:24px">${esc(r.label)}</h1>
        <div style="color:var(--muted);font-size:14px">${esc(r.sub)}</div>
        <div class="big-totals">${PEOPLE.map(p => `<div class="total"><div class="who"><span class="dot ${p}"></span>${esc(pname(p))}</div>
          <div class="val">${fmtMin(t.total[p])} <span class="pct">${pct(t.total[p], sum)} %</span></div></div>`).join('')}</div>
        ${splitbar(t.total.a, t.total.b, true)}
        <p class="verdict">${verdict}</p>
        <p class="hint">Laskenta perustuu pelkkään aikaan. Mukana ovat kirjatut tehtävät ja vastuualueiden sovittu viikkoaika suhteutettuna jakson pituuteen.</p>
      </div>
      <div class="panel">
        <div class="panel-head"><h2>Mihin aika menee</h2>
          <div class="legend">${PEOPLE.map(p => `<span><span class="dot ${p}"></span>${esc(pname(p))}</span>`).join('')}</div></div>
        ${breakdown ? `<ul class="breakdown">${breakdown}</ul>` : '<div class="empty">Ei dataa.</div>'}
        <h2 style="margin-top:26px">8 viikon trendi</h2>
        <div class="trend">${trend}</div>
      </div>
    </div>`;
  }

  /* Asetukset */
  function viewSettings() {
    const catOpts = sel => state.categories.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    const ownerOpts = sel => `<option value="" ${!sel ? 'selected' : ''}>Ei sovittu</option>` +
      PEOPLE.map(p => `<option value="${p}" ${p === sel ? 'selected' : ''}>${esc(pname(p))}</option>`).join('');
    const tasks = state.tasks.filter(t => !t.archived);

    return `<div class="split even">
      <div class="panel">
        <div class="section">
          <h2>Puolisot</h2>
          ${PEOPLE.map(p => `<div class="form-row"><span class="dot ${p}"></span>
            <input class="field grow" data-bind="person" data-p="${p}" value="${esc(pname(p))}" maxlength="20"></div>`).join('')}
          <p class="hint">Valitse oikeasta yläkulmasta, kuka tällä laitteella kirjaa.</p>
        </div>
        <div class="section">
          <h2>Tehtävät ja sovitut ajat</h2>
          <p class="hint">Sopikaa kestot yhdessä. Kesto on keskimääräinen aika, jonka tehtävä vie, eikä se riipu siitä, kuka tehtävän tekee.</p>
          ${tasks.map(t => `<div class="form-row">
            <input class="field grow" data-bind="task-name" data-id="${t.id}" value="${esc(t.name)}">
            <select class="field" data-bind="task-cat" data-id="${t.id}">${catOpts(t.cat)}</select>
            <input class="field num" type="number" min="1" max="600" inputmode="numeric" data-bind="task-min" data-id="${t.id}" value="${t.minutes}"><span class="unit">min</span>
            <button class="icon-btn" data-act="task-del" data-id="${t.id}" aria-label="Poista">${ICON.x}</button></div>`).join('')}
          <div class="btn-row"><button class="btn" data-act="task-add">+ Uusi tehtävä</button></div>
        </div>
      </div>
      <div class="panel">
        <div class="section">
          <h2>Vastuualueet (mentaalinen kuorma)</h2>
          <p class="hint">Jatkuvat vastuut, joita ei kirjata erikseen. Alueen omistaja saa sovitun viikkoajan automaattisesti. Jos aluetta ei ole sovittu kenellekään, se ei näy laskennassa.</p>
          ${state.areas.map(a => `<div class="form-row">
            <input class="field grow" data-bind="area-name" data-id="${a.id}" value="${esc(a.name)}">
            <select class="field" data-bind="area-owner" data-id="${a.id}">${ownerOpts(a.owner)}</select>
            <input class="field num" type="number" min="0" max="1200" inputmode="numeric" data-bind="area-min" data-id="${a.id}" value="${a.minutesPerWeek}"><span class="unit">min/vk</span>
            <button class="icon-btn" data-act="area-del" data-id="${a.id}" aria-label="Poista">${ICON.x}</button></div>`).join('')}
          <div class="btn-row"><button class="btn" data-act="area-add">+ Uusi vastuualue</button></div>
        </div>
        <div class="section">
          <h2>Tiedot</h2>
          <p class="hint">Data on tallessa vain tämän laitteen selaimessa. Kunnes pilvisynkronointi on käytössä, voitte yhdistää kahden puhelimen kirjaukset viemällä tiedoston toiselta ja yhdistämällä sen toiseen.</p>
          <div class="btn-row">
            <button class="btn" data-act="export">Vie tiedostoon</button>
            <button class="btn" data-act="import">Yhdistä tiedostosta</button>
            <button class="btn" data-act="report" data-week="${weekId(addDays(new Date(), -7))}">Edellisen viikon raportti</button>
            <button class="btn danger" data-act="reset">Tyhjennä kaikki</button>
          </div>
          <input type="file" id="importFile" accept="application/json,.json" hidden>
        </div>
      </div>
    </div>`;
  }

  /* ---------- Sheet & toast ---------- */
  function openSheet(html, wide = false) {
    const s = $sheet.querySelector('.sheet');
    s.className = 'sheet' + (wide ? ' wide' : '');
    s.innerHTML = html;
    $sheet.hidden = false;
  }
  function closeSheet() { $sheet.hidden = true; }

  let toastTimer;
  function toast(msg, undoId) {
    $toast.innerHTML = `<span>${msg}</span>${undoId ? `<button data-act="undo" data-id="${undoId}">Kumoa</button>` : ''}`;
    $toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $toast.hidden = true; }, 3500);
  }

  function sheetMinutes(taskId, date) {
    const tk = taskById(taskId);
    let v = tk.minutes;
    openSheet(`<h1>${esc(tk.name)}</h1>
      <div class="sub">${esc(pname(me))} · ${fmtDay(date)} · sovittu aika ${fmtMin(tk.minutes)}</div>
      <div class="stepper"><button data-act="step" data-n="-5">−</button><div class="v"><span id="stepV">${v}</span><small>min</small></div><button data-act="step" data-n="5">+</button></div>
      <p class="hint" style="text-align:center">Muuta aikaa vain, jos työ oli selvästi tavallista pidempi tai lyhyempi.</p>
      <div class="actions"><button class="btn" data-act="close">Peruuta</button><button class="btn primary" data-act="log-custom" data-task="${taskId}" data-d="${date}">Kirjaa</button></div>`);
  }

  function sheetCell(taskId, date) {
    const tk = taskById(taskId);
    const es = state.entries.filter(e => e.taskId === taskId && e.date === date);
    openSheet(`<h1>${esc(tk.name)}</h1><div class="sub">${fmtDay(date)}</div>
      ${es.length ? `<ul class="entries" style="margin:0">${es.map(e => `<li class="entry"><span class="dot ${e.person}"></span>
        <div class="t">${esc(pname(e.person))}</div><span class="min">${fmtMin(e.minutes)}</span>
        <span>${e.person === me ? `<button class="icon-btn" data-act="del" data-id="${e.id}" data-reopen="${taskId}|${date}">${ICON.x}</button>` : ''}</span></li>`).join('')}</ul>`
        : '<div class="empty">Ei kirjauksia tälle päivälle.</div>'}
      <div class="actions"><button class="btn" data-act="close">Sulje</button>
        <button class="btn primary" data-act="cell-add" data-task="${taskId}" data-d="${date}">+ ${esc(pname(me))}, ${fmtMin(tk.minutes)}</button></div>`);
  }

  function sheetComment(id) {
    const e = state.entries.find(x => x.id === id);
    const tk = taskById(e.taskId);
    openSheet(`<h1>Kommentti</h1><div class="sub">${esc(tk?.name)} · ${esc(pname(e.person))} · ${fmtMin(e.minutes)}</div>
      ${(e.comments || []).map(c => `<div class="comment" style="padding:6px 0"><b>${esc(pname(c.person))}:</b> ${esc(c.text)}</div>`).join('')}
      <input class="field" style="width:100%;margin-top:10px" id="commentText" placeholder="Kysymys tai huomio…" maxlength="200">
      <div class="actions"><button class="btn" data-act="close">Peruuta</button><button class="btn primary" data-act="comment-save" data-id="${id}">Lähetä</button></div>`);
    setTimeout(() => document.getElementById('commentText')?.focus(), 50);
  }

  const QUESTIONS = [
    'Mikä tehtävä tuntui tällä viikolla raskaimmalta, ja miksi?',
    'Jäikö jokin työ kokonaan tekemättä tai huomaamatta?',
    'Onko jonkin tehtävän sovittu aika väärä? Pitäisikö sitä korjata?',
    'Haluaisitteko vaihtaa jonkin vastuualueen omistajaa?',
    'Mikä toisen tekemä työ helpotti viikkoasi eniten?',
  ];
  function sheetReport(wid) {
    const [y, w] = wid.split('-W').map(Number);
    // maanantai ISO-viikolle
    const jan4 = new Date(y, 0, 4, 12);
    const mon = addDays(mondayOf(jan4), (w - 1) * 7);
    const s = dkey(mon), e = dkey(addDays(mon, 6));
    const t = totals(s, e);
    const sum = t.total.a + t.total.b;
    const top = p => Object.entries(t.byTask).filter(([, v]) => v[p] > 0).sort((x, y2) => y2[1][p] - x[1][p]).slice(0, 5)
      .map(([id, v]) => `<li><span>${esc(taskById(id)?.name || '—')} ×${v['n' + p]}</span><span>${fmtMin(v[p])}</span></li>`).join('')
      || '<li><span>—</span><span></span></li>';
    if (!state.seenReports.includes(wid)) { state.seenReports.push(wid); save(); }
    openSheet(`<h1>Viikkoraportti · vk ${w}</h1><div class="sub">${fmtDay(s)} – ${fmtDay(e)}</div>
      <div class="big-totals" style="margin-top:0">${PEOPLE.map(p => `<div class="total"><div class="who"><span class="dot ${p}"></span>${esc(pname(p))}</div>
        <div class="val">${fmtMin(t.total[p])} <span class="pct">${pct(t.total[p], sum)} %</span></div></div>`).join('')}</div>
      ${splitbar(t.total.a, t.total.b, true)}
      <div class="report-grid" style="margin-top:18px">${PEOPLE.map(p => `<div><h2 style="margin-bottom:6px">${esc(pname(p))}: eniten aikaa</h2><ul class="report-list">${top(p)}
        ${t.areas[p] ? `<li><span>Vastuualueet</span><span>${fmtMin(t.areas[p])}</span></li>` : ''}</ul></div>`).join('')}</div>
      <div class="question"><b>Keskustelkaa:</b> ${QUESTIONS[w % QUESTIONS.length]}</div>
      <div class="actions"><button class="btn primary" data-act="close">Selvä</button></div>`, true);
  }

  function maybeShowReport() {
    const now = new Date();
    const isSunday = now.getDay() === 0;
    const target = isSunday ? now : addDays(now, -7);
    const wid = weekId(target);
    const m = mondayOf(target);
    const has = state.entries.some(e => e.date >= dkey(m) && e.date <= dkey(addDays(m, 6)));
    if (has && !state.seenReports.includes(wid)) sheetReport(wid);
  }

  /* ---------- Tapahtumat ---------- */
  // Westien napautus: heilautus ja puhekupla uudelleen
  const $brand = document.querySelector('.brand');
  const $bubble = $brand.querySelector('.bubble');
  const SAYINGS = ['Wadap!', "C'mon!", 'Take it easy!'];
  const say = () => {
    const opts = SAYINGS.filter(s => s !== $bubble.textContent);
    $bubble.textContent = opts[Math.floor(Math.random() * opts.length)];
  };
  $bubble.textContent = SAYINGS[Math.floor(Math.random() * SAYINGS.length)];
  $brand.addEventListener('click', () => {
    say();
    // Sama animaationimi ei käynnisty uudelleen pelkällä luokanvaihdolla,
    // joten animaatio nollataan ensin.
    const parts = $brand.querySelectorAll('.brand-logo, .bubble');
    parts.forEach(el => { el.style.animation = 'none'; });
    $brand.classList.add('tap');
    void $brand.offsetWidth;
    parts.forEach(el => { el.style.animation = ''; });
  });

  document.querySelector('.tabs').addEventListener('click', e => {
    const b = e.target.closest('.tab'); if (!b) return;
    ui.view = b.dataset.view; render(); $view.scrollTop = 0;
  });

  // Tiilet: napautus = kirjaus, pitkä painallus = muokattu kesto
  let pressTimer = null, pressed = null, longFired = false, startX = 0, startY = 0;
  $view.addEventListener('pointerdown', e => {
    const tile = e.target.closest('.tile'); if (!tile) return;
    pressed = tile; longFired = false; startX = e.clientX; startY = e.clientY;
    pressTimer = setTimeout(() => { longFired = true; navigator.vibrate?.(10); sheetMinutes(tile.dataset.task, ui.logDate); }, 480);
  });
  const cancelPress = () => { clearTimeout(pressTimer); };
  $view.addEventListener('pointermove', e => {
    if (pressed && Math.hypot(e.clientX - startX, e.clientY - startY) > 10) { cancelPress(); pressed = null; }
  });
  $view.addEventListener('pointercancel', () => { cancelPress(); pressed = null; });
  $view.addEventListener('scroll', () => { cancelPress(); pressed = null; }, true);
  $view.addEventListener('pointerup', e => {
    cancelPress();
    const tile = e.target.closest('.tile');
    if (!tile || tile !== pressed || longFired) { pressed = null; return; }
    pressed = null;
    const tk = taskById(tile.dataset.task);
    const entry = addEntry(tk.id, tk.minutes);
    render();
    const fresh = $view.querySelector(`.tile[data-task="${tk.id}"]`);
    fresh?.classList.add('flash');
    toast(`${esc(tk.name)} · ${fmtMin(entry.minutes)} kirjattu`, entry.id);
  });
  $view.addEventListener('contextmenu', e => { if (e.target.closest('.tile')) e.preventDefault(); });

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const d = el.dataset;
    switch (d.act) {
      case 'me': me = d.p; localStorage.setItem(ME_KEY, me); render(); break;
      case 'logdate': ui.logDate = d.d; render(); break;
      case 'del': {
        removeEntry(d.id);
        if (d.reopen) { const [tid, dt] = d.reopen.split('|'); render(); sheetCell(tid, dt); } else render();
        break;
      }
      case 'undo': removeEntry(d.id); $toast.hidden = true; render(); break;
      case 'comment': sheetComment(d.id); break;
      case 'comment-save': {
        const text = document.getElementById('commentText').value.trim();
        if (text) { const en = state.entries.find(x => x.id === d.id); (en.comments ||= []).push({ person: me, text, ts: Date.now() }); save(); }
        closeSheet(); render(); break;
      }
      case 'wk': ui.weekOffset = Math.min(0, ui.weekOffset + Number(d.n)); render(); break;
      case 'wk0': ui.weekOffset = 0; render(); break;
      case 'cell': sheetCell(d.task, d.d); break;
      case 'cell-add': { const tk = taskById(d.task); addEntry(tk.id, tk.minutes, d.d); render(); sheetCell(d.task, d.d); break; }
      case 'period': ui.period = d.p; ui.periodOffset = 0; render(); break;
      case 'poff': ui.periodOffset = Math.min(0, ui.periodOffset + Number(d.n)); render(); break;
      case 'step': {
        const v = document.getElementById('stepV');
        v.textContent = Math.max(1, Math.min(600, Number(v.textContent) + Number(d.n)));
        break;
      }
      case 'log-custom': {
        const tk = taskById(d.task);
        const entry = addEntry(tk.id, Number(document.getElementById('stepV').textContent), d.d);
        closeSheet(); render(); toast(`${esc(tk.name)} · ${fmtMin(entry.minutes)} kirjattu`, entry.id); break;
      }
      case 'close': closeSheet(); break;
      case 'report': sheetReport(d.week); break;
      case 'task-add': state.tasks.push({ id: 't_' + uid(), name: 'Uusi tehtävä', cat: 'other', minutes: 15 }); save(); render(); break;
      case 'task-del': {
        const tk = taskById(d.id);
        // Arkistoidaan, jotta vanhat kirjaukset säilyvät laskennassa
        if (confirm(`Poistetaanko "${tk.name}" listalta? Aiemmat kirjaukset säilyvät.`)) { tk.archived = true; save(); render(); }
        break;
      }
      case 'area-add': state.areas.push({ id: 'ar_' + uid(), name: 'Uusi vastuualue', owner: '', minutesPerWeek: 15 }); save(); render(); break;
      case 'area-del': state.areas = state.areas.filter(a => a.id !== d.id); save(); render(); break;
      case 'export': exportData(); break;
      case 'import': document.getElementById('importFile').click(); break;
      case 'reset':
        if (confirm('Poistetaanko kaikki kirjaukset ja asetukset tältä laitteelta? Tätä ei voi perua.')) { state = freshState(); save(); render(); }
        break;
    }
  });
  $sheet.addEventListener('click', e => { if (e.target === $sheet) closeSheet(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeSheet();
    if (e.key === 'Enter' && e.target.id === 'commentText') document.querySelector('[data-act="comment-save"]')?.click();
  });

  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.act === 'logdate-pick' && el.value) { ui.logDate = el.value > todayKey() ? todayKey() : el.value; render(); return; }
    if (el.id === 'importFile' && el.files[0]) { importData(el.files[0]); el.value = ''; return; }
    const b = el.dataset.bind; if (!b) return;
    const id = el.dataset.id;
    const tk = id && state.tasks.find(t => t.id === id);
    const ar = id && state.areas.find(a => a.id === id);
    switch (b) {
      case 'person': state.people[el.dataset.p].name = el.value.trim() || state.people[el.dataset.p].name; renderMe(); break;
      case 'task-name': if (el.value.trim()) tk.name = el.value.trim(); break;
      case 'task-cat': tk.cat = el.value; break;
      case 'task-min': tk.minutes = Math.max(1, Math.min(600, Number(el.value) || tk.minutes)); el.value = tk.minutes; break;
      case 'area-name': if (el.value.trim()) ar.name = el.value.trim(); break;
      case 'area-owner': ar.owner = el.value; break;
      case 'area-min': ar.minutesPerWeek = Math.max(0, Math.min(1200, Number(el.value) || 0)); el.value = ar.minutesPerWeek; break;
    }
    save();
  });

  /* ---------- Vienti / tuonti ---------- */
  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kotityot-${pname(me).toLowerCase().replace(/\W+/g, '')}-${todayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importData(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const inc = JSON.parse(r.result);
        if (!Array.isArray(inc.entries)) throw new Error('format');
        const known = new Map(state.entries.map(e => [e.id, e]));
        let added = 0;
        for (const e of inc.entries) {
          const mine = known.get(e.id);
          if (!mine) { state.entries.push(e); added++; continue; }
          // yhdistä kommentit
          const seen = new Set((mine.comments || []).map(c => c.ts + c.person));
          for (const c of e.comments || []) if (!seen.has(c.ts + c.person)) (mine.comments ||= []).push(c);
        }
        for (const t of inc.tasks || []) if (!taskById(t.id)) state.tasks.push(t);
        for (const a of inc.areas || []) if (!state.areas.some(x => x.id === a.id)) state.areas.push(a);
        if (inc.createdAt && inc.createdAt < state.createdAt) state.createdAt = inc.createdAt;
        save(); render();
        toast(`Yhdistetty: ${added} uutta kirjausta`);
      } catch { toast('Tiedostoa ei voitu lukea'); }
    };
    r.readAsText(file);
  }

  /* ---------- Ikonit ---------- */
  const svg = p => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const ICON = {
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    left: svg('<path d="M15 6l-6 6 6 6"/>'),
    right: svg('<path d="M9 6l6 6-6 6"/>'),
    comment: svg('<path d="M4 5h16v11H9l-5 4z"/>'),
  };

  /* ---------- Käynnistys ---------- */
  // Päivä vaihtuu, jos sovellus on auki keskiyön yli
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { if (ui.logDate > todayKey()) ui.logDate = todayKey(); render(); maybeShowReport(); }
  });
  save();
  render();
  maybeShowReport();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
