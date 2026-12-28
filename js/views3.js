/* Recall — screens, part 3: a single day, a single month, and the recap. */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = DR.util, UI = DR.ui, ST = DR.stats, C = DR.charts, V = DR.views, VH = DR.vh;
  const esc = U.esc;
  const p2 = function (n) { return (n < 10 ? '0' : '') + n; };

  /* ----------------------------------------------------------- helpers */
  VH.isoToDay = function (iso) {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || '');
    if (!m) return null;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if (isNaN(t) || new Date(t).getUTCMonth() !== +m[2] - 1) return null;
    return Math.floor(t / 86400000);
  };
  /** local start and end (epoch seconds) of a calendar day number */
  VH.dayRange = function (dn) {
    const d = new Date(dn * 86400000);
    const y = d.getUTCFullYear(), mo = d.getUTCMonth(), da = d.getUTCDate();
    return { from: Math.floor(new Date(y, mo, da).getTime() / 1000), to: Math.floor(new Date(y, mo, da + 1).getTime() / 1000), month: y * 12 + mo };
  };
  VH.dayHref = function (dn, hour) { return '#/day/' + VH.dayIso(dn) + (hour != null ? '?h=' + hour : ''); };
  VH.monthHref = function (idx) { return '#/month/' + Math.floor(idx / 12) + '-' + p2((idx % 12) + 1); };
  VH.dayLong = function (dn) {
    const d = new Date(dn * 86400000);
    return U.DOWS_LONG[d.getUTCDay()] + ', ' + U.MONTHS_LONG[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
  };
  /** every message between two moments, oldest first: [{ch, i, m}] */
  VH.msgsInRange = function (from, to) {
    const out = [];
    DR.data.channels.forEach(function (ch) {
      if (!ch.count || ch.last < from || ch.first >= to) return;
      const a = VH.lowerBound(ch.msgs, from), b = VH.lowerBound(ch.msgs, to);
      for (let i = a; i < b; i++) out.push({ ch: ch, i: i, m: ch.msgs[i] });
    });
    out.sort(function (x, y) { return x.m.t - y.m.t; });
    return out;
  };
  /** voice sessions overlapping a window, clipped to it: [{s:session, from, to, d}] */
  VH.voiceInRange = function (from, to) {
    const A = DR.data.activity;
    const out = [];
    if (!A || !A.sessions) return out;
    for (let k = 0; k < A.sessions.length; k++) {
      const s = A.sessions[k];
      if (s.s >= to) break;
      const end = s.s + s.d;
      if (end <= from) continue;
      const a = Math.max(s.s, from), b = Math.min(end, to);
      if (b > a) out.push({ s: s, from: a, to: b, d: b - a });
    }
    return out;
  };
  /** walk a clipped session hour by hour: fn(date, seconds) */
  function eachHour(from, to, fn) {
    let t = from;
    while (t < to) {
      const dd = new Date(t * 1000);
      const e = Math.min(to, t + 3600 - (dd.getMinutes() * 60 + dd.getSeconds()));
      fn(dd, e - t);
      t = e;
    }
  }
  VH.eachHour = eachHour;
  function hourLabels() { const a = []; for (let i = 0; i < 24; i++) a.push(U.hourStr(i)); return a; }
  VH.hourLabels = hourLabels;
  function hourKeyStr(hk) { return U.dayStr(Math.floor(hk / 24), true) + ' · ' + U.hourStr(hk % 24) + '–' + U.hourStr((hk % 24 + 1) % 24); }
  VH.hourKeyStr = hourKeyStr;

  /** the word that most sets one year apart from the rest of the history */
  VH.wordOfYear = function (ys) {
    if (ys._woy !== undefined) return ys._woy;
    const all = DR.data.S.all;
    const min = Math.max(12, ys.words * 0.0004);
    let best = null;
    ys.wordsMap.forEach(function (c, w) {
      if (c < min) return;
      const score = (c / ys.words) / ((all.wordsMap.get(w) || c) / all.words);
      if (!best || score > best.score || (score === best.score && c > best.c)) best = { w: w, c: c, score: score };
    });
    if (!best) { const t = ST.top(ys, 'wordsMap', 1)[0]; if (t) best = { w: t[0], c: t[1], score: 1 }; }
    ys._woy = best;
    return best;
  };
  /** people whose first direct message from you fell in the given year */
  VH.newPeople = function (year) {
    return DR.data.channels.filter(function (c) { return c.kind === 'dm' && c.first && new Date(c.first * 1000).getFullYear() === year; });
  };
  function notFound(what) {
    return { title: 'Not found', html: '<div class="card">' + UI.empty('🔎', what, '<a href="#/timeline" style="color:#8fc0ff">Back to the timeline</a>') + '</div>' };
  }
  function chTag(ch, idx) {
    const i = UI.chInfo(ch);
    return '<a class="chtag" href="#/c/' + encodeURIComponent(ch.id) + '?at=' + idx + '">' + UI.avatar(i.av.name, i.av.key, 'xs' + (i.av.sq ? ' sq' : '')) + esc(UI.chFull(ch)) + '</a>';
  }

  /* ================================================================ one day */
  V.day = function (r) {
    const data = DR.data;
    const dn = VH.isoToDay(r.arg);
    if (dn == null) return notFound('That is not a date');
    const R = VH.dayRange(dn);
    const hits = VH.msgsInRange(R.from, R.to);
    const clips = VH.voiceInRange(R.from, R.to);
    const all = data.S.all, dAll = ST.derive(all);
    const hours = new Array(24).fill(0);
    const bins = new Array(288).fill(0);
    const per = new Map();
    let words = 0;
    hits.forEach(function (h) {
      const dd = new Date(h.m.t * 1000);
      hours[dd.getHours()]++;
      bins[Math.min(287, Math.floor((dd.getHours() * 60 + dd.getMinutes()) / 5))]++;
      if (h.m.c) words += h.m.c.split(/\s+/).length;
      let p = per.get(h.ch.id);
      if (!p) { p = { ch: h.ch, n: 0, first: h.i }; per.set(h.ch.id, p); }
      p.n++;
    });
    const vHours = new Array(24).fill(0);
    let vTotal = 0;
    clips.forEach(function (c) { vTotal += c.d; eachHour(c.from, c.to, function (dd, sec) { vHours[dd.getHours()] += sec; }); });
    let more = 0;
    all.byDay.forEach(function (n) { if (n > hits.length) more++; });
    // neighbouring days that have messages
    const days = dAll.days;
    let lo = 0, hi = days.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (days[mid] < dn) lo = mid + 1; else hi = mid; }
    const prevActive = lo > 0 ? days[lo - 1] : null;
    const nextActive = days[lo] === dn ? (lo + 1 < days.length ? days[lo + 1] : null) : (lo < days.length ? days[lo] : null);
    const iso = VH.dayIso(dn);

    let h = '<a class="back" href="' + VH.monthHref(R.month) + '">' + UI.icon('back') + esc(U.monthStr(R.month, true)) + '</a>';
    h += '<div class="toolbar reveal">' +
      (prevActive != null ? '<a class="btn small" href="' + VH.dayHref(prevActive) + '">⏮ Previous active day</a>' : '') +
      '<a class="btn small" href="' + VH.dayHref(dn - 1) + '" aria-label="Previous day">◀</a>' +
      '<input type="date" class="input" id="dyDate" style="padding:6px 10px;flex:0 0 auto" value="' + iso + '" aria-label="Go to a date">' +
      '<a class="btn small" href="' + VH.dayHref(dn + 1) + '" aria-label="Next day">▶</a>' +
      (nextActive != null ? '<a class="btn small" href="' + VH.dayHref(nextActive) + '">Next active day ⏭</a>' : '') + '</div>';

    if (!hits.length && !clips.length) {
      h += '<div class="card reveal">' + UI.empty('🌙', 'A quiet day', 'You did not send any messages or join any calls on ' + esc(VH.dayLong(dn)) + '. Use the buttons above to jump to a day that has something.') + '</div>';
      return { title: VH.dayLong(dn), html: h, nav: 'timeline', hideScope: true, mount: bindDate };
    }

    const first = hits.length ? hits[0].m.t : 0, last = hits.length ? hits[hits.length - 1].m.t : 0;
    const convs = Array.from(per.values()).sort(function (a, b) { return b.n - a.n; });
    h += '<div class="grid">';
    h += UI.tile({ icon: 'message', label: 'Messages', value: UI.cu(hits.length), sub: hits.length ? 'your #' + U.num(more + 1) + ' busiest day of ' + U.num(dAll.activeDays) : 'none that day' });
    h += UI.tile({ icon: 'users', label: 'Conversations', value: UI.cu(convs.length), sub: U.num(words) + ' words typed' });
    h += UI.tile({ icon: 'clock', label: 'First to last message', value: hits.length ? '<span style="font-size:20px;white-space:nowrap">' + esc(U.time(first)) + ' → ' + esc(U.time(last)) + '</span>' : '—', sub: hits.length ? 'a span of ' + esc(U.dur(last - first)) : '' });
    h += UI.tile({ icon: 'mic', label: 'In calls and voice', value: vTotal ? UI.cu(vTotal, 'dur') : '—', sub: vTotal ? U.plural(clips.length, 'session') : (data.activity ? 'none that day' : 'needs the Activity part of the package') });

    // the day as a 24-hour strip: calls on top, messages in five-minute steps below
    const W = 960, span = R.to - R.from;
    let maxBin = 0;
    bins.forEach(function (b) { if (b > maxBin) maxBin = b; });
    let svg = '<svg class="daystrip" viewBox="0 0 ' + W + ' 96" role="img" aria-label="Messages and calls across the day">';
    for (let hr = 0; hr <= 24; hr += 3) {
      const x = (hr / 24) * W;
      svg += '<line x1="' + x + '" y1="4" x2="' + x + '" y2="76" class="tick"/><text x="' + Math.min(W - 26, Math.max(0, x - (hr ? 12 : 0))) + '" y="92">' + (hr === 24 ? '12am' : U.hourStr(hr)) + '</text>';
    }
    clips.forEach(function (c) {
      const lb = ST.voiceLabel(data, c.s.ch, c.s.g);
      const x = ((c.from - R.from) / span) * W, w = Math.max(3, ((c.to - c.from) / span) * W);
      svg += '<rect class="call" x="' + x.toFixed(1) + '" y="8" width="' + w.toFixed(1) + '" height="14" rx="4" data-tip="' + esc(lb.name + '\n' + U.time(c.from) + ' → ' + U.time(c.to) + ' · ' + U.dur(c.d)) + '"/>';
    });
    for (let b = 0; b < 288; b++) {
      if (!bins[b]) continue;
      const bh = Math.max(3, (bins[b] / maxBin) * 46);
      svg += '<rect class="mbar" x="' + ((b / 288) * W + 0.4).toFixed(1) + '" y="' + (76 - bh).toFixed(1) + '" width="' + (W / 288 - 0.8).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="1" data-tip="' + esc(U.hourStr(Math.floor(b / 12)).replace(/(am|pm)/, ':' + p2((b % 12) * 5) + ' $1') + '\n' + U.plural(bins[b], 'message')) + '"/>';
    }
    svg += '</svg><div class="legend"><span><i style="--c:var(--s3)"></i>Calls and voice</span><span><i style="--c:var(--s1)"></i>Messages, in five-minute steps</span></div>';
    h += UI.card('The day at a glance', svg, { cls: 'c12', sub: 'midnight to midnight, your local time' });

    h += UI.card('Messages by hour', '<div class="chart short" id="dyHours"></div>', { cls: vTotal ? 'c6' : 'c12', sub: 'click a bar to read that hour' });
    if (vTotal) h += UI.card('Minutes in calls by hour', '<div class="chart short" id="dyVoice"></div>', { cls: 'c6' });
    h += UI.card('Who you talked to', UI.rank(convs.slice(0, 12).map(function (p) {
      const it = VH.chItem(p.ch, p.n, hits.length);
      it.href = '#/c/' + encodeURIComponent(p.ch.id) + '?at=' + p.first;
      return it;
    }), { empty: 'No messages that day.' }), { cls: clips.length ? 'c6' : 'c12', sub: 'click to open the conversation at this day' });
    if (clips.length) {
      let ct = '<table class="table"><thead><tr><th>From</th><th>To</th><th>With</th><th class="r">Length</th></tr></thead><tbody>';
      clips.forEach(function (c) {
        const lb = ST.voiceLabel(data, c.s.ch, c.s.g);
        ct += '<tr><td>' + esc(U.time(c.from)) + '</td><td>' + esc(U.time(c.to)) + '</td><td>' + (lb.ch ? '<a href="#/c/' + encodeURIComponent(lb.ch.id) + '">' + esc(lb.name) + '</a>' : esc(lb.name)) + ' <span class="dim">' + esc(lb.sub) + '</span></td><td class="r"><b>' + esc(U.dur(c.d)) + '</b></td></tr>';
      });
      ct += '</tbody></table>';
      h += UI.card('Calls and voice', '<div class="tablewrap">' + ct + '</div>', { cls: 'c6', sub: 'the part of each session that fell on this day' });
    }
    h += '</div>';
    if (hits.length) {
      h += '<section class="card reveal" style="margin-top:16px" id="dyMsgs"><div class="card-h"><h3>Everything you sent</h3><span class="sub" id="dyCount"></span>' +
        '<div class="right"><button type="button" class="btn ghost small" id="dyClear" hidden>Show the whole day</button></div></div><div class="msgs" id="dyList"></div><div id="dyMore" style="text-align:center;margin-top:10px"></div></section>';
    }

    function bindDate(root) {
      const el = root.querySelector('#dyDate');
      if (el) el.addEventListener('change', function () { if (VH.isoToDay(el.value) != null) location.hash = '#/day/' + el.value; });
    }
    return {
      title: VH.dayLong(dn), html: h, nav: 'timeline', hideScope: true,
      mount: function (root) {
        bindDate(root);
        let fh = r.query.h != null && r.query.h !== '' && +r.query.h >= 0 && +r.query.h < 24 ? +r.query.h : null;
        let limit = 200;
        const listEl = root.querySelector('#dyList'), countEl = root.querySelector('#dyCount'), clearEl = root.querySelector('#dyClear'), moreEl = root.querySelector('#dyMore');
        function draw() {
          if (!listEl) return;
          const rows = fh == null ? hits : hits.filter(function (x) { return new Date(x.m.t * 1000).getHours() === fh; });
          let html = '';
          let lastHour = -1, lastCh = null;
          const end = Math.min(rows.length, limit);
          for (let k = 0; k < end; k++) {
            const x = rows[k];
            const hr = new Date(x.m.t * 1000).getHours();
            if (hr !== lastHour) { html += '<div class="daysep">' + esc(U.hourStr(hr)) + ' · ' + U.plural(hours[hr], 'message') + '</div>'; lastHour = hr; lastCh = null; }
            html += '<div class="msg"><time>' + esc(U.time(x.m.t)) + '</time><div class="body">' + (x.ch !== lastCh ? '<div>' + chTag(x.ch, x.i) + '</div>' : '') + UI.msgBody(x.m) + '</div></div>';
            lastCh = x.ch;
          }
          listEl.innerHTML = html || '<div class="empty"><p>Nothing in that hour.</p></div>';
          countEl.textContent = (fh == null ? '' : U.hourStr(fh) + ' to ' + U.hourStr((fh + 1) % 24) + ' · ') + 'showing ' + U.num(end) + ' of ' + U.num(rows.length);
          clearEl.hidden = fh == null;
          moreEl.innerHTML = end < rows.length ? '<button type="button" class="btn ghost small" id="dyMoreBtn">Show more</button>' : '';
          const b = moreEl.querySelector('#dyMoreBtn');
          if (b) b.addEventListener('click', function () { limit += 400; draw(); });
        }
        draw();
        if (clearEl) clearEl.addEventListener('click', function () { fh = null; limit = 200; draw(); });
        C.bars(root.querySelector('#dyHours'), hourLabels(), hours, {
          unit: 'messages', maxTicks: 8, label: 'Messages by hour',
          onClick: listEl ? function (i) { fh = i; limit = 200; draw(); root.querySelector('#dyMsgs').scrollIntoView({ block: 'start' }); } : null
        });
        if (vTotal) C.bars(root.querySelector('#dyVoice'), hourLabels(), vHours.map(function (s) { return Math.round(s / 60); }), { unit: 'minutes', maxTicks: 8, color: C.COLORS.s3, label: 'Minutes in calls by hour' });
        if (fh != null && listEl) root.querySelector('#dyMsgs').scrollIntoView({ block: 'start' });
      }
    };
  };

  /* ============================================================== one month */
  V.month = function (r) {
    const data = DR.data;
    const mm = /^(\d{4})-(\d\d)$/.exec(r.arg || '');
    if (!mm || +mm[2] < 1 || +mm[2] > 12) return notFound('That is not a month');
    const idx = +mm[1] * 12 + (+mm[2] - 1);
    const R = VH.monthRange(idx);
    const all = data.S.all;
    const dayCounts = [];
    let total = 0, active = 0, best = -1;
    for (let k = 0; k < R.days; k++) {
      const n = all.byDay.get(R.day0 + k) || 0;
      dayCounts.push(n);
      total += n;
      if (n) active++;
      if (n && (best < 0 || n > dayCounts[best])) best = k;
    }
    const clips = VH.voiceInRange(R.from, R.to);
    const vDays = new Array(R.days).fill(0);
    let vTotal = 0;
    clips.forEach(function (c) { vTotal += c.d; eachHour(c.from, c.to, function (dd, sec) { vDays[dd.getDate() - 1] += sec; }); });
    const hits = total ? VH.msgsInRange(R.from, R.to) : [];
    const hours = new Array(24).fill(0);
    hits.forEach(function (x) { hours[new Date(x.m.t * 1000).getHours()]++; });
    const prev = all.byMonth.get(idx - 1) || 0;
    const people = VH.rangeCounts(R.from, R.to, ['dm', 'group']);
    const gm = new Map();
    VH.rangeCounts(R.from, R.to, ['guild']).forEach(function (z) { U.inc(gm, z.ch.guildId, z.n); });
    const guilds = U.top(gm, 8);
    const first = data.years.length ? data.years[0] * 12 : idx, lastM = data.years.length ? data.years[data.years.length - 1] * 12 + 11 : idx;
    const title = U.monthStr(idx, true);

    let h = '<a class="back" href="#/timeline">' + UI.icon('back') + 'Timeline</a>';
    h += '<div class="toolbar reveal">' + (idx > first ? '<a class="btn small" href="' + VH.monthHref(idx - 1) + '">◀ ' + esc(U.monthStr(idx - 1)) + '</a>' : '') +
      (idx < lastM ? '<a class="btn small" href="' + VH.monthHref(idx + 1) + '">' + esc(U.monthStr(idx + 1)) + ' ▶</a>' : '') +
      '<span class="spacer"></span><a class="btn ghost small" href="' + esc(VH.searchHref({ from: R.isoFrom, to: R.isoTo })) + '">Search this month</a></div>';
    if (!total && !clips.length) {
      h += '<div class="card reveal">' + UI.empty('🌙', 'A quiet month', 'No messages or calls in ' + esc(title) + '.') + '</div>';
      return { title: title, html: h, nav: 'timeline', hideScope: true };
    }
    let delta = '';
    if (prev) { const ch = (total - prev) / prev; delta = '<span class="delta ' + (ch >= 0 ? 'up' : 'down') + '">' + Math.abs(Math.round(ch * 100)) + '%</span> vs ' + esc(U.monthStr(idx - 1)); }
    h += '<div class="grid">';
    h += UI.tile({ icon: 'message', label: 'Messages', value: UI.cu(total), sub: delta || 'no messages the month before' });
    h += UI.tile({ icon: 'calendar', label: 'Active days', value: UI.cu(active) + ' <small class="muted" style="font-size:15px;font-weight:600">of ' + R.days + '</small>', sub: active ? U.dec(total / active, 1) + ' messages on an active day' : '' });
    h += UI.tile({ icon: 'trophy', label: 'Busiest day', value: best >= 0 ? esc(U.MONTHS[idx % 12] + ' ' + (best + 1)) : '—', sub: best >= 0 ? U.num(dayCounts[best]) + ' messages' : '', href: best >= 0 ? VH.dayHref(R.day0 + best) : '' });
    h += UI.tile({ icon: 'mic', label: 'In calls and voice', value: vTotal ? UI.cu(vTotal, 'hours') : '—', sub: vTotal ? U.plural(clips.length, 'session') : (data.activity ? 'none this month' : 'needs the Activity part of the package') });

    // calendar
    let max = 0, vmax = 0;
    dayCounts.forEach(function (n) { if (n > max) max = n; });
    vDays.forEach(function (n) { if (n > vmax) vmax = n; });
    const offset = (new Date(R.day0 * 86400000).getUTCDay() + 6) % 7;
    let cal = '<div class="mcal">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (d) { return '<span class="mh">' + d + '</span>'; }).join('');
    for (let k = 0; k < offset; k++) cal += '<span></span>';
    for (let k = 0; k < R.days; k++) {
      const n = dayCounts[k], vs = vDays[k];
      cal += '<a class="mday' + (n || vs ? '' : ' off') + (C.heatIsLight(max ? n / max : 0) ? ' lt' : '') + '" href="' + VH.dayHref(R.day0 + k) + '" style="--h:' + C.heatColor(max ? n / max : 0) + ';--i:' + k + '" data-tip="' + esc(U.dayStr(R.day0 + k, true) + '\n' + U.plural(n, 'message') + (vs ? '\n' + U.dur(vs) + ' in calls' : '')) + '">' +
        '<span class="dn">' + (k + 1) + '</span><b>' + (n ? U.compact(n) : '') + '</b>' + (vs ? '<i style="width:' + Math.max(8, (vs / vmax) * 100).toFixed(0) + '%"></i>' : '') + '</a>';
    }
    cal += '</div><div class="legend"><span>Brighter = more messages</span><span><i style="--c:var(--s3)"></i>Time in calls</span><span class="dim">click a day to open it</span></div>';
    h += UI.card('Every day of ' + title, cal, { cls: 'c12' });
    h += UI.card('Messages per day', '<div class="chart short" id="moDays"></div>', { cls: vTotal ? 'c6' : 'c12', sub: 'click a bar to open that day' });
    if (vTotal) h += UI.card('Hours in calls per day', '<div class="chart short" id="moVoice"></div>', { cls: 'c6', sub: 'click a bar to open that day' });
    h += UI.card('By hour of day', '<div class="chart short" id="moHours"></div>', { cls: 'c12', sub: 'when you were chatting this month' });
    h += UI.card('Top people', UI.rank(people.slice(0, 8).map(function (x) { return VH.chItem(x.ch, x.n, total); }), { empty: 'No direct messages this month.' }), { cls: 'c6' });
    h += UI.card('Top servers', UI.rank(guilds.map(function (x) {
      const nm = ST.guildName(data, x[0]);
      return { label: nm, value: x[1], href: '#/s/' + encodeURIComponent(x[0]), av: { name: nm, key: x[0], sq: true }, sub2: U.pctStr(x[1], total) };
    }), { empty: 'No server messages this month.' }), { cls: 'c6' });
    h += '</div>';
    return {
      title: title, html: h, nav: 'timeline', hideScope: true,
      mount: function (root) {
        const labels = dayCounts.map(function (_, k) { return String(k + 1); });
        const titles = dayCounts.map(function (_, k) { return U.dayStr(R.day0 + k, true); });
        const go = function (i) { location.hash = VH.dayHref(R.day0 + i); };
        C.bars(root.querySelector('#moDays'), labels, dayCounts, { unit: 'messages', titles: titles, maxTicks: 16, onClick: go, label: 'Messages per day' });
        if (vTotal) C.bars(root.querySelector('#moVoice'), labels, vDays.map(function (s) { return Math.round(s / 360) / 10; }), { unit: 'hours', titles: titles, maxTicks: 16, color: C.COLORS.s3, onClick: go, fmt: function (x) { return U.dec(x, 1); }, axisFmt: function (x) { return U.dec(x, 1); }, label: 'Hours in calls per day' });
        C.bars(root.querySelector('#moHours'), hourLabels(), hours, { unit: 'messages', maxTicks: 12, label: 'Messages by hour of day' });
      }
    };
  };

  /* =================================================================== recap */
  V.recap = function () {
    const data = DR.data, year = DR.state.year;
    const S = ST.scope(data, year);
    if (!S.n) return VH.noData('Recap');
    const d = ST.derive(S), v = ST.voice(data, year);
    const all = data.S.all;
    const convs = VH.channelsIn(S, ['dm', 'group']);
    const dms = convs.filter(function (x) { return x.ch.kind === 'dm'; });
    const guilds = VH.guildsIn(S);
    const emojis = ST.top(S, 'emojis', 5);
    const games = U.top(ST.games(data, year), 5);
    const u = data.user;
    const slides = [];
    const line = function (html, dly, cls) { return '<div class="a ' + (cls || 'rline') + '" style="--d:' + dly + '">' + html + '</div>'; };
    const list = function (items, dly) {
      return '<div class="a rlist" style="--d:' + dly + '">' + items.map(function (it, i) {
        return '<div><span class="n">' + (i + 2) + '</span>' + (it.av || '') + '<span class="t">' + esc(it.name) + '</span><span class="v">' + esc(it.val) + '</span></div>';
      }).join('') + '</div>';
    };
    const push = function (theme, kicker, inner) { slides.push('<section class="slide ' + theme + '"><div class="a kicker" style="--d:0">' + esc(kicker) + '</div>' + inner + '</section>'); };
    const avOf = function (ch) { const i = UI.chInfo(ch); return UI.avatar(i.av.name, i.av.key, i.av.sq ? 'sq' : ''); };

    // 1 intro
    push('t1', 'Recall presents',
      line(year == null ? 'Your Discord story' : 'Your ' + year + ' on Discord', 1, 'rbig') +
      line(UI.avatar(u.displayName, u.id || u.displayName, '', u.avatarUrl) + ' <span>' + esc(u.displayName) + ' · ' + esc(U.date(S.first)) + ' to ' + esc(U.date(S.last)) + '</span>', 2, 'rline rwho') +
      line('Use the arrows, or the arrow keys, to step through.', 4, 'rline dimline'));

    // 2 messages
    const spanDays = Math.max(1, d.lastDay - d.firstDay + 1);
    let cmp = '';
    if (year == null) {
      let by = null;
      d.byYear.forEach(function (n, y) { if (!by || n > by[1]) by = [y, n]; });
      if (by && d.byYear.size > 1) cmp = 'Your biggest year was <b>' + by[0] + '</b>, with ' + U.num(by[1]) + '.';
    } else {
      const prev = data.S.years.get(year - 1);
      const order = data.years.slice().sort(function (a, b) { return data.S.years.get(b).n - data.S.years.get(a).n; });
      const rk = order.indexOf(year) + 1;
      if (prev && prev.n) { const ch = (S.n - prev.n) / prev.n; cmp = '<span class="delta ' + (ch >= 0 ? 'up' : 'down') + '">' + Math.abs(Math.round(ch * 100)) + '%</span> ' + (ch >= 0 ? 'more' : 'fewer') + ' than ' + (year - 1) + '. '; }
      if (data.years.length > 1) cmp += rk === 1 ? 'Your busiest year so far.' : 'Your #' + rk + ' busiest year of ' + data.years.length + '.';
    }
    push('t2', 'You sent',
      line(UI.cu(S.n), 1, 'rbig') + line('messages. About <b>' + U.dec(S.n / spanDays, S.n / spanDays < 10 ? 1 : 0) + '</b> a day.', 2) +
      line('<b>' + U.compact(S.words) + '</b> words, roughly ' + (S.words >= 90000 ? U.dec(S.words / 90000, 1) + ' novels' : U.num(S.words / 300) + ' pages') + ' of typing.', 3) + (cmp ? line(cmp, 4) : ''));

    // 3 people
    if (convs.length) {
      const top = convs[0];
      const fresh = year != null ? VH.newPeople(year) : [];
      push('t3', 'Your number one',
        line(esc(UI.chInfo(top.ch).title), 1, 'rbig') +
        line('<b>' + U.num(top.n) + '</b> messages, ' + U.pctStr(top.n, S.byKind.dm + S.byKind.group) + ' of everything you sent in private.', 2) +
        (convs.length > 1 ? list(convs.slice(1, 5).map(function (x) { return { name: UI.chInfo(x.ch).title, val: U.num(x.n), av: avOf(x.ch) }; }), 3) : '') +
        line('You messaged <b>' + U.num(dms.length) + '</b> ' + (dms.length === 1 ? 'person' : 'people') + (fresh.length ? ', <b>' + U.num(fresh.length) + '</b> of them for the first time' : '') + '.', 5));
    }
    // 4 servers
    if (guilds.length) {
      push('t4', 'Your home server',
        line(esc(guilds[0].g.name), 1, 'rbig') +
        line('<b>' + U.num(guilds[0].n) + '</b> messages there, ' + U.pctStr(guilds[0].n, S.byKind.guild) + ' of your server chatter.', 2) +
        (guilds.length > 1 ? list(guilds.slice(1, 5).map(function (x) { return { name: x.g.name, val: U.num(x.n), av: UI.avatar(x.g.name, x.g.id, 'sq') }; }), 3) : '') +
        line('You spoke up in <b>' + U.num(guilds.length) + '</b> ' + (guilds.length === 1 ? 'server' : 'servers') + '.', 5));
    }
    // 5 voice
    if (v.has && v.count) {
      const partner = U.top(v.byChannel, 1)[0];
      const pl = ST.voiceLabel(data, partner[0], (v.sessions.find(function (z) { return z.ch === partner[0]; }) || {}).g);
      const bd = U.top(v.byDay, 1)[0];
      push('t5', 'In calls and voice',
        line(UI.cu(v.total / 3600, v.total < 36000 ? 'dec' : 'num') + ' <span class="unit">hours</span>', 1, 'rbig') +
        line('across <b>' + U.num(v.count) + '</b> sessions, ' + esc(U.dur(v.total / v.count)) + ' on average.', 2) +
        line('Most of it with <b>' + esc(pl.name) + '</b>: ' + esc(U.dur(partner[1])) + '.', 3) +
        line('Longest session: <b>' + esc(U.dur(v.longest.d)) + '</b> on ' + esc(U.date(v.longest.s)) + '.', 4) +
        (bd ? line('Biggest day: ' + esc(U.dayStr(bd[0], true)) + ', ' + esc(U.dur(bd[1])) + '.', 5) : ''));
    }
    // 6 rhythm
    const p = VH.persona(d);
    push('t1', 'Your rhythm',
      line(esc(p.emoji) + ' ' + esc(p.name), 1, 'rbig') + line(esc(p.text), 2) +
      line('Peak hour: <b>' + esc(U.hourStr(d.peakHour)) + '</b>. Chattiest day of the week: <b>' + U.DOWS_LONG[d.peakDow] + '</b>.', 3) +
      line('<b>' + U.pctStr(Math.round(d.nightShare * S.n), S.n) + '</b> of your messages went out after midnight.', 4) +
      (d.busiestDay ? line('Busiest day: <b>' + esc(U.dayStr(d.busiestDay.day, true)) + '</b>, ' + U.num(d.busiestDay.n) + ' messages.', 5) : ''));
    // 7 words
    const woy = year != null ? VH.wordOfYear(S) : null;
    const sig = ST.top(S, 'wordsMap', 1)[0];
    const word = woy ? woy.w : (sig ? sig[0] : '');
    if (word) {
      push('t2', year != null ? 'Your word of ' + year : 'Your signature word',
        line('“' + esc(word) + '”', 1, 'rbig') +
        line(woy ? 'You said it <b>' + U.num(woy.c) + '</b> times, far more than in any other year.' : 'Said <b>' + U.num(sig[1]) + '</b> times.', 2) +
        (emojis.length ? '<div class="a remoji" style="--d:3">' + emojis.map(function (e) { return '<div><span>' + esc(e[0]) + '</span><small>' + U.compact(e[1]) + '</small></div>'; }).join('') + '</div>' : '') +
        line('You laughed in text <b>' + U.num(S.laughs) + '</b> times and asked <b>' + U.num(S.questions) + '</b> questions.', 4));
    }
    // 8 games
    if (games.length) {
      push('t4', 'Most launched game',
        line(esc(games[0][0]), 1, 'rbig') + line('Discord saw it start <b>' + U.num(games[0][1]) + '</b> times.', 2) +
        (games.length > 1 ? list(games.slice(1, 5).map(function (g) { return { name: g[0], val: U.num(g[1]) + '×' }; }), 3) : ''));
    }
    // 9 streaks
    const mar = S.marathon;
    push('t3', 'Showing up',
      line(UI.cu(d.activeDays) + ' <span class="unit">days</span>', 1, 'rbig') +
      line('with at least one message, <b>' + U.pctStr(d.activeDays, spanDays) + '</b> of the days in this stretch.', 2) +
      line('Longest streak: <b>' + U.plural(d.streak.len, 'day') + '</b> in a row, ending ' + esc(U.dayStr(d.streak.end)) + '.', 3) +
      (d.longestBreak ? line('Longest break: <b>' + U.plural(d.longestBreak.len, 'day') + '</b>, from ' + esc(U.dayStr(d.longestBreak.from)) + '.', 4) : '') +
      (mar ? line('Longest sitting: <b>' + esc(U.dur(mar.d)) + '</b> and ' + U.num(mar.n) + ' messages with ' + esc(UI.chInfo(mar.ch).title) + '.', 5) : ''));
    // 10 finale
    const cells = [
      [U.compact(S.n), 'messages'], [U.compact(S.words), 'words'], [U.num(dms.length), 'people'], [U.num(guilds.length), 'servers'],
      [v.has && v.count ? U.hoursStr(v.total) : '—', 'in voice'], [U.num(d.activeDays), 'active days'],
      [emojis.length ? emojis[0][0] : '—', 'top emoji'], [U.hourStr(d.peakHour), 'peak hour']
    ];
    push('t5', year == null ? 'All of it, on one card' : year + ', on one card',
      '<div class="a rgrid" style="--d:1">' + cells.map(function (c) { return '<div><b>' + esc(c[0]) + '</b><span>' + c[1] + '</span></div>'; }).join('') + '</div>' +
      line('<a class="btn primary" href="#/overview">Explore the details</a>' + (year == null && data.years.length > 1 ? ' <span class="dimline" style="margin-left:10px">Pick a year above for that year’s recap.</span>' : ''), 3));

    const html = '<div class="recap reveal" id="recap" tabindex="0" aria-roledescription="carousel" aria-label="Recap">' + slides.join('') +
      '<button type="button" class="rarrow l" id="rcPrev" aria-label="Previous">‹</button><button type="button" class="rarrow r" id="rcNext" aria-label="Next">›</button>' +
      '<div class="recap-nav"><div class="dots" id="rcDots">' + slides.map(function (_, i) { return '<i data-i="' + i + '"></i>'; }).join('') + '</div>' +
      '<button type="button" class="btn ghost small" id="rcPlay">▶ Play</button></div></div>';

    let timer = 0, onKey = null;
    return {
      title: year == null ? 'Recap' : 'Recap of ' + year, html: html,
      unmount: function () { clearInterval(timer); if (onKey) document.removeEventListener('keydown', onKey); },
      mount: function (root) {
        const els = root.querySelectorAll('.slide'), dots = root.querySelectorAll('#rcDots i');
        const play = root.querySelector('#rcPlay');
        let cur = -1;
        function show(i) {
          i = Math.max(0, Math.min(els.length - 1, i));
          if (i === cur) return;
          cur = i;
          els.forEach(function (el, k) { el.classList.toggle('on', k === i); });
          dots.forEach(function (el, k) { el.classList.toggle('on', k === i); });
          root.querySelector('#rcPrev').disabled = i === 0;
          root.querySelector('#rcNext').disabled = i === els.length - 1;
          UI.countUp(els[i]);
        }
        function stop() { clearInterval(timer); timer = 0; play.textContent = '▶ Play'; }
        show(0);
        root.querySelector('#rcPrev').addEventListener('click', function () { stop(); show(cur - 1); });
        root.querySelector('#rcNext').addEventListener('click', function () { stop(); show(cur + 1); });
        root.querySelector('#rcDots').addEventListener('click', function (e) { const t = e.target.closest('i[data-i]'); if (t) { stop(); show(+t.getAttribute('data-i')); } });
        play.addEventListener('click', function () {
          if (timer) { stop(); return; }
          if (cur === els.length - 1) show(0);
          play.textContent = '⏸ Pause';
          timer = setInterval(function () { if (cur >= els.length - 1) stop(); else show(cur + 1); }, 6000);
        });
        onKey = function (e) {
          const tag = (e.target && e.target.tagName) || '';
          if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
          if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); stop(); show(cur + 1); }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); stop(); show(cur - 1); }
        };
        document.addEventListener('keydown', onKey);
      }
    };
  };
})();
