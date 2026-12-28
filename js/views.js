/* Recall — screens, part 1: overview, timeline, habits, words, voice, activity. */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = DR.util, UI = DR.ui, ST = DR.stats, C = DR.charts;
  const esc = U.esc;
  const V = (DR.views = {});
  const VH = (DR.vh = {});

  /* --------------------------------------------------------------- helpers */
  VH.channelsIn = function (S, kinds) {
    const data = DR.data;
    const out = [];
    S.byChannel.forEach(function (n, id) {
      const ch = data.chById.get(id);
      if (ch && kinds.indexOf(ch.kind) >= 0) out.push({ ch: ch, n: n });
    });
    out.sort(function (a, b) { return b.n - a.n; });
    return out;
  };
  VH.guildsIn = function (S) {
    const data = DR.data;
    const m = new Map();
    S.byChannel.forEach(function (n, id) {
      const ch = data.chById.get(id);
      if (!ch || ch.kind !== 'guild') return;
      let g = m.get(ch.guildId);
      if (!g) { g = { g: data.guilds.get(ch.guildId), n: 0, chans: 0 }; m.set(ch.guildId, g); }
      g.n += n;
      g.chans++;
    });
    return Array.from(m.values()).filter(function (x) { return x.g; }).sort(function (a, b) { return b.n - a.n; });
  };
  VH.chItem = function (ch, n, total, sub) {
    const i = UI.chInfo(ch);
    return { label: i.title, sub: sub || i.sub, value: n, href: i.href, av: i.av, sub2: total ? U.pctStr(n, total) : '' };
  };
  VH.guildItem = function (x, total) {
    return {
      label: x.g.name, sub: U.plural(x.chans, 'channel'), value: x.n, href: '#/s/' + encodeURIComponent(x.g.id),
      av: { name: x.g.name, key: x.g.id, sq: true }, sub2: total ? U.pctStr(x.n, total) : ''
    };
  };
  VH.searchHref = function (o) {
    const p = new URLSearchParams();
    Object.keys(o).forEach(function (k) { if (o[k] != null && o[k] !== '') p.set(k, o[k]); });
    return '#/search?' + p.toString();
  };
  VH.dayIso = function (dayNum) { return new Date(dayNum * 86400000).toISOString().slice(0, 10); };
  /** first index in msgs (sorted by time) with t >= sec */
  VH.lowerBound = function (msgs, sec) {
    let lo = 0, hi = msgs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (msgs[mid].t < sec) lo = mid + 1; else hi = mid;
    }
    return lo;
  };
  /** messages per channel between two moments (epoch seconds, end exclusive), busiest first */
  VH.rangeCounts = function (fromSec, toSec, kinds) {
    const out = [];
    DR.data.channels.forEach(function (ch) {
      if (kinds.indexOf(ch.kind) < 0 || !ch.count || ch.last < fromSec || ch.first >= toSec) return;
      const n = VH.lowerBound(ch.msgs, toSec) - VH.lowerBound(ch.msgs, fromSec);
      if (n > 0) out.push({ ch: ch, n: n });
    });
    out.sort(function (a, b) { return b.n - a.n; });
    return out;
  };
  VH.monthRange = function (monthIdx) {
    const y = Math.floor(monthIdx / 12), m = monthIdx % 12;
    const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    const lastDay = new Date(y, m + 1, 0).getDate();
    return {
      from: Math.floor(new Date(y, m, 1).getTime() / 1000), to: Math.floor(new Date(y, m + 1, 1).getTime() / 1000),
      isoFrom: y + '-' + p2(m + 1) + '-01', isoTo: y + '-' + p2(m + 1) + '-' + p2(lastDay),
      day0: Math.floor(Date.UTC(y, m, 1) / 86400000), days: lastDay
    };
  };
  VH.scopeWord = function () { return DR.state.year == null ? 'all time' : String(DR.state.year); };
  VH.noData = function (title) {
    const y = DR.state.year;
    return { title: title, html: '<div class="card">' + UI.empty('🫥', y == null ? 'No messages found' : 'Nothing from ' + y, y == null ? 'This package does not contain any messages.' : 'You did not send any messages that year. Pick another year above.') + '</div>' };
  };
  /** monthly series for the current scope: 12 bars for a year, full history otherwise */
  VH.series = function (byMonth, year) {
    if (year != null) {
      const s = ST.monthSeries(byMonth, year * 12, year * 12 + 11);
      s.short = U.MONTHS.slice();
      return s;
    }
    return ST.monthSeries(byMonth);
  };
  VH.drawSeries = function (el, s, year, opts) {
    if (!el) return;
    opts = opts || {};
    opts.titles = s.months.map(function (m) { return U.monthStr(m, true); });
    if (year != null) C.bars(el, s.short, s.values, opts);
    else if (s.values.length <= 2) C.bars(el, s.labels, s.values, opts);
    else C.line(el, s.labels, s.values, opts);
  };
  function persona(d) {
    const h = d.hours;
    const blocks = [
      ['Night owl', 'Most of your messages land between midnight and 5am.', 0, 5, '🦉'],
      ['Early bird', 'You are at your chattiest before 11am.', 5, 11, '🐦'],
      ['Daytime regular', 'Late morning to late afternoon is your prime time.', 11, 17, '☀️'],
      ['Evening regular', 'Your conversations peak after dinner.', 17, 21, '🌆'],
      ['Late-night chatter', 'You come alive between 9pm and midnight.', 21, 24, '🌙']
    ];
    let best = null;
    blocks.forEach(function (b) {
      let s = 0;
      for (let i = b[2]; i < b[3]; i++) s += h[i];
      const rate = s / (b[3] - b[2]);
      if (!best || rate > best.rate) best = { name: b[0], text: b[1], emoji: b[4], rate: rate };
    });
    return best;
  }
  VH.persona = persona;

  /* ================================================================ overview */
  V.overview = function () {
    const data = DR.data, year = DR.state.year;
    const S = ST.scope(data, year);
    if (!S.n) return VH.noData('Overview');
    const d = ST.derive(S);
    const v = ST.voice(data, year);
    const people = VH.channelsIn(S, ['dm']);
    const groups = VH.channelsIn(S, ['group']);
    const guilds = VH.guildsIn(S);
    const dmTotal = S.byKind.dm + S.byKind.group;
    const topWord = ST.top(S, 'wordsMap', 1)[0];
    const topEmoji = ST.top(S, 'emojis', 1)[0];
    const novels = S.words / 90000;
    const u = data.user;

    let heroSub;
    if (year == null) {
      heroSub = 'That is ' + esc(U.span(S.first, S.last)) + ' of history, from ' + esc(U.date(S.first)) + ' to ' + esc(U.date(S.last)) + '.';
    } else {
      const prev = data.S.years.get(year - 1);
      if (prev && prev.n) {
        const ch = (S.n - prev.n) / prev.n;
        heroSub = '<span class="delta ' + (ch >= 0 ? 'up' : 'down') + '">' + Math.abs(Math.round(ch * 100)) + '%</span> ' + (ch >= 0 ? 'more' : 'fewer') + ' than in ' + (year - 1) + ' (' + U.num(prev.n) + ').';
      } else heroSub = 'Your first year in this package.';
    }

    const spanDays = d.lastDay - d.firstDay + 1;
    let h = '<div class="grid">';
    h += '<section class="hero reveal c12">' +
      '<div class="hero-top">' + UI.avatar(u.displayName, u.id || u.displayName, '', u.avatarUrl) + '<span>' + esc(u.displayName) + ' · ' + esc(year == null ? 'All time' : String(year)) + '</span></div>' +
      '<div class="hero-num">' + UI.cu(S.n) + '</div>' +
      '<div class="hero-cap">messages sent' + (year == null ? '' : ' in ' + year) + '</div>' +
      '<div class="hero-sub">' + heroSub + '</div></section>';

    h += UI.tile({ icon: 'type', label: 'Words typed', value: UI.cu(S.words, 'compact'), sub: novels >= 1 ? 'about ' + U.dec(novels, 1) + ' novels' : 'about ' + U.num(S.words / 300) + ' pages', href: '#/words' });
    h += UI.tile({ icon: 'users', label: 'People messaged', value: UI.cu(people.length), sub: groups.length ? 'plus ' + U.plural(groups.length, 'group chat') : 'in direct messages', href: '#/people' });
    h += UI.tile({ icon: 'server', label: 'Servers you talked in', value: UI.cu(guilds.length), sub: U.plural(guilds.reduce(function (a, x) { return a + x.chans; }, 0), 'channel'), href: '#/servers' });
    h += UI.tile({ icon: 'mic', label: 'Time in voice', value: v.has ? UI.cu(v.total, 'hours') : '—', sub: v.has ? U.plural(v.count, 'session') : (data.activity ? 'no voice sessions logged' : 'needs the Activity part of the package'), href: '#/voice' });
    h += UI.tile({ icon: 'calendar', label: 'Active days', value: UI.cu(d.activeDays), sub: U.pctStr(d.activeDays, spanDays) + ' of days in this period', href: '#/timeline' });
    h += UI.tile({ icon: 'flame', label: 'Longest streak', value: UI.cu(d.streak.len) + ' <small class="muted" style="font-size:15px;font-weight:600">days</small>', sub: esc(U.dayStr(d.streak.start)) + ' → ' + esc(U.dayStr(d.streak.end)), href: '#/timeline' });
    h += UI.tile({ icon: 'message', label: 'Per active day', value: UI.cu(d.perActiveDay, 'dec'), sub: 'messages on a day you were chatting' });
    h += UI.tile({ icon: 'image', label: 'Attachments and links', value: UI.cu(S.att + S.links, 'compact'), sub: U.num(S.att) + ' files · ' + U.num(S.links) + ' links', href: '#/words' });

    h += UI.card('Messages over time', '<div class="chart" id="ovChart"></div>', { cls: 'c8', sub: year == null ? 'per month' : 'per month in ' + year });
    h += UI.card('Where your messages went',
      UI.seg([
        { label: 'Direct messages', value: S.byKind.dm, color: 'var(--s1)' },
        { label: 'Group chats', value: S.byKind.group, color: 'var(--s2)' },
        { label: 'Servers', value: S.byKind.guild, color: 'var(--s3)' }
      ]) +
      '<p class="muted" style="margin-top:16px">' + (S.byKind.guild > dmTotal
        ? 'You are more of a <b style="color:var(--text)">server person</b>: ' + U.pctStr(S.byKind.guild, S.n) + ' of your messages went to servers.'
        : 'You are more of a <b style="color:var(--text)">DM person</b>: ' + U.pctStr(dmTotal, S.n) + ' of your messages were private.') + '</p>',
      { cls: 'c4' });

    h += UI.card('Top people', UI.rank(people.concat(groups).sort(function (a, b) { return b.n - a.n; }).slice(0, 8).map(function (x) { return VH.chItem(x.ch, x.n, dmTotal); })),
      { cls: 'c6', sub: 'by messages you sent', right: '<a class="btn ghost small" href="#/people">See all</a>' });
    h += UI.card('Top servers', UI.rank(guilds.slice(0, 8).map(function (x) { return VH.guildItem(x, S.byKind.guild); }), { empty: 'No server messages in this period.' }),
      { cls: 'c6', sub: 'by messages you sent', right: '<a class="btn ghost small" href="#/servers">See all</a>' });

    // on this day, in earlier years
    const today = new Date();
    const otd = [];
    data.years.forEach(function (y) {
      const dt = new Date(Date.UTC(y, today.getMonth(), today.getDate()));
      if (dt.getUTCMonth() !== today.getMonth()) return; // 29 February in a non-leap year
      const dn = Math.floor(dt.getTime() / 86400000);
      const n = data.S.all.byDay.get(dn);
      if (n) otd.push({ y: y, n: n, dn: dn });
    });
    if (otd.length && year == null) {
      h += UI.card('On this day', '<div class="chips">' + otd.reverse().map(function (x) {
        return '<a class="chip" href="' + VH.dayHref(x.dn) + '"><b>' + x.y + '</b> <small>' + U.plural(x.n, 'message') + '</small></a>';
      }).join('') + '</div>', { cls: 'c12', sub: U.MONTHS_LONG[today.getMonth()] + ' ' + today.getDate() + ' in earlier years · click to read what you sent' });
    }

    h += '</div><div class="section-title">Highlights</div><div class="grid">';
    if (d.busiestDay) h += UI.fact({ icon: 'trophy', k: 'Busiest day', v: esc(U.dayStr(d.busiestDay.day, true)), s: U.num(d.busiestDay.n) + ' messages in one day', href: VH.dayHref(d.busiestDay.day) });
    if (d.busiestHour) h += UI.fact({ icon: 'zap', k: 'Busiest single hour', v: U.num(d.busiestHour.n) + ' messages', s: esc(VH.hourKeyStr(d.busiestHour.key)), href: VH.dayHref(Math.floor(d.busiestHour.key / 24), d.busiestHour.key % 24) });
    if (S.marathon) h += UI.fact({ icon: 'flame', k: 'Longest sitting', v: esc(U.dur(S.marathon.d)) + ' non-stop', s: U.num(S.marathon.n) + ' messages with ' + esc(UI.chInfo(S.marathon.ch).title) + ' on ' + esc(U.date(S.marathon.s)), href: VH.dayHref(U.dayNumOfTs(S.marathon.s)) });
    if (d.longestBreak) h += UI.fact({ icon: 'moon', k: 'Longest break', v: U.plural(d.longestBreak.len, 'day') + ' of silence', s: esc(U.dayStr(d.longestBreak.from)) + ' → ' + esc(U.dayStr(d.longestBreak.to)) });
    h += UI.fact({ icon: 'clock', k: 'Peak hour', v: esc(U.hourStr(d.peakHour)) + ' – ' + esc(U.hourStr((d.peakHour + 1) % 24)), s: U.DOWS_LONG[d.peakDow] + ' is your chattiest day', href: '#/habits' });
    if (topEmoji) h += UI.fact({ emoji: topEmoji[0], k: 'Favourite emoji', v: 'used ' + U.num(topEmoji[1]) + ' times', s: U.num(S.emojiN) + ' emoji in total', href: '#/words' });
    if (topWord) h += UI.fact({ icon: 'type', k: 'Signature word', v: '“' + esc(topWord[0]) + '”', s: 'said ' + U.num(topWord[1]) + ' times', href: VH.searchHref({ q: topWord[0] }) });
    h += UI.fact({ emoji: '😂', k: 'Laughs typed', v: U.num(S.laughs), s: 'lol, lmao, haha and friends' });
    h += UI.fact({ icon: 'clock', k: 'After midnight', v: U.pctStr(Math.round(d.nightShare * S.n), S.n), s: 'of messages sent between midnight and 5am', href: '#/habits' });
    h += UI.fact({ icon: 'spark', k: 'See it as a story', v: 'Open the recap', s: year == null ? 'your whole history in ten slides' : year + ' in ten slides', href: '#/recap' });
    h += '</div>';

    return {
      title: 'Overview', html: h,
      mount: function (root) { VH.drawSeries(root.querySelector('#ovChart'), VH.series(S.byMonth, year), year, { unit: 'messages', label: 'Messages per month' }); }
    };
  };

  /* ================================================================ timeline */
  V.timeline = function () {
    const data = DR.data, year = DR.state.year;
    const S = ST.scope(data, year);
    if (!S.n) return VH.noData('Timeline');
    const d = ST.derive(S);
    const years = data.years;
    const all = data.S.all;
    let h = '<div class="grid">';

    if (year == null) {
      h += UI.card('Messages per year', '<div class="chart" id="tlYears"></div>', { cls: 'c6', sub: 'click a bar to focus on that year' });
      h += UI.card('Messages per month', '<div class="chart" id="tlMonths"></div>', { cls: 'c6', sub: 'click a month to open it, day by day' });
    } else {
      h += UI.card('Messages per month in ' + year, '<div class="chart" id="tlMonths"></div>', { cls: 'c12', sub: 'click a month to open it, day by day' });
    }

    const calYear = year != null ? year : (DR.state.calYear && data.S.years.has(DR.state.calYear) ? DR.state.calYear : years[years.length - 1]);
    let tabs = '';
    if (year == null && years.length > 1) {
      tabs = '<div class="tabs" id="calTabs">' + years.map(function (y) { return '<button type="button" data-y="' + y + '"' + (y === calYear ? ' class="on"' : '') + '>' + y + '</button>'; }).join('') + '</div>';
    }
    h += UI.card('Every day', '<div id="calBox">' + C.calendar(calYear, all.byDay, { dayAttr: true }) + '</div>', { cls: 'c12', sub: 'click a day to open it, hour by hour', right: tabs });
    h += UI.fact({ icon: 'flame', k: 'Longest streak', v: U.plural(d.streak.len, 'day') + ' in a row', s: esc(U.dayStr(d.streak.start)) + ' → ' + esc(U.dayStr(d.streak.end)), href: VH.dayHref(d.streak.end) });
    if (d.longestBreak) h += UI.fact({ icon: 'moon', k: 'Longest break', v: U.plural(d.longestBreak.len, 'day') + ' of silence', s: esc(U.dayStr(d.longestBreak.from)) + ' → ' + esc(U.dayStr(d.longestBreak.to)) });
    if (S.marathon) h += UI.fact({ icon: 'zap', k: 'Longest sitting', v: esc(U.dur(S.marathon.d)) + ' non-stop', s: U.num(S.marathon.n) + ' messages with ' + esc(UI.chInfo(S.marathon.ch).title) + ' on ' + esc(U.date(S.marathon.s)), href: VH.dayHref(U.dayNumOfTs(S.marathon.s)) });

    // year cards
    h += '</div><div class="section-title">Year by year</div><div class="grid">';
    years.slice().reverse().forEach(function (y) {
      const ys = data.S.years.get(y);
      const yd = ST.derive(ys);
      const prev = data.S.years.get(y - 1);
      const topP = VH.channelsIn(ys, ['dm', 'group'])[0];
      const topG = VH.guildsIn(ys)[0];
      const topE = ST.top(ys, 'emojis', 1)[0];
      let delta = '';
      if (prev && prev.n) {
        const ch = (ys.n - prev.n) / prev.n;
        delta = '<span class="delta ' + (ch >= 0 ? 'up' : 'down') + '">' + Math.abs(Math.round(ch * 100)) + '%</span>';
      }
      const months = [];
      for (let m = 0; m < 12; m++) months.push(ys.byMonth.get(y * 12 + m) || 0);
      h += '<button type="button" class="ycard reveal c3' + (y === year ? ' on' : '') + '" data-year="' + y + '">' +
        '<div class="y">' + y + delta + '</div><div class="n">' + U.num(ys.n) + '</div><dl>' +
        '<dt>Top person</dt><dd>' + esc(topP ? topP.ch.name : '—') + '</dd>' +
        '<dt>Top server</dt><dd>' + esc(topG ? topG.g.name : '—') + '</dd>' +
        '<dt>Busiest month</dt><dd>' + esc(yd.busiestMonth ? U.MONTHS_LONG[yd.busiestMonth.month % 12] : '—') + '</dd>' +
        '<dt>Active days</dt><dd>' + U.num(yd.activeDays) + '</dd>' +
        '<dt>Top emoji</dt><dd>' + esc(topE ? topE[0] : '—') + '</dd></dl>' + UI.spark(months) + '</button>';
    });
    h += '</div><div class="grid" style="margin-top:16px">';

    // top 5 by year matrix
    if (years.length > 1) {
      let t = '<div class="tablewrap"><table class="table"><thead><tr><th>#</th>' + years.map(function (y) { return '<th>' + y + '</th>'; }).join('') + '</tr></thead><tbody>';
      const cols = years.map(function (y) { return VH.channelsIn(data.S.years.get(y), ['dm', 'group']).slice(0, 5); });
      for (let r = 0; r < 5; r++) {
        t += '<tr><td class="dim">' + (r + 1) + '</td>';
        cols.forEach(function (col) {
          const x = col[r];
          if (!x) { t += '<td class="dim">—</td>'; return; }
          const i = UI.chInfo(x.ch);
          t += '<td><a class="cellname" href="' + esc(i.href) + '" data-tip="' + esc(i.title + '\n' + U.num(x.n) + ' messages') + '">' + UI.avatar(i.av.name, i.av.key, i.av.sq ? 'sq' : '') + '<span>' + esc(i.title) + '</span></a></td>';
        });
        t += '</tr>';
      }
      t += '</tbody></table></div>';
      h += UI.card('Your top five, year by year', t, { cls: 'c12', sub: 'people and group chats you messaged most' });
    }

    // month table: every month of the year, or the biggest months of all time
    const monthList = year != null
      ? Array.from({ length: 12 }, function (_, i) { return [year * 12 + i, S.byMonth.get(year * 12 + i) || 0]; }).filter(function (x) { return x[1] > 0; })
      : U.top(S.byMonth, 12);
    let mt2 = '<div class="tablewrap"><table class="table"><thead><tr>' + (year == null ? '<th>#</th>' : '') + '<th>Month</th><th class="r">Messages</th><th class="r">Active days</th><th>Top person</th><th>Top server</th><th></th></tr></thead><tbody>';
    monthList.forEach(function (x, i) {
      const R = VH.monthRange(x[0]);
      let active = 0;
      for (let k = 0; k < R.days; k++) if (all.byDay.has(R.day0 + k)) active++;
      const tp = VH.rangeCounts(R.from, R.to, ['dm', 'group'])[0];
      const gm = new Map();
      VH.rangeCounts(R.from, R.to, ['guild']).forEach(function (z) { U.inc(gm, z.ch.guildId, z.n); });
      const tg = U.top(gm, 1)[0];
      const cell = function (ch) {
        const inf = UI.chInfo(ch);
        return '<a class="cellname" href="' + esc(inf.href) + '">' + UI.avatar(inf.av.name, inf.av.key, inf.av.sq ? 'sq' : '') + '<span>' + esc(inf.title) + '</span></a>';
      };
      mt2 += '<tr>' + (year == null ? '<td class="dim">' + (i + 1) + '</td>' : '') + '<td><b>' + esc(U.monthStr(x[0], true)) + '</b></td><td class="r">' + U.num(x[1]) + '</td><td class="r">' + active + '</td>' +
        '<td>' + (tp ? cell(tp.ch) : '<span class="dim">—</span>') + '</td>' +
        '<td>' + (tg ? '<a class="cellname" href="#/s/' + encodeURIComponent(tg[0]) + '">' + UI.avatar(ST.guildName(data, tg[0]), tg[0], 'sq') + '<span>' + esc(ST.guildName(data, tg[0])) + '</span></a>' : '<span class="dim">—</span>') + '</td>' +
        '<td class="r"><a class="dim" href="' + VH.monthHref(x[0]) + '">open →</a></td></tr>';
    });
    mt2 += '</tbody></table></div>';
    h += UI.card(year == null ? 'Biggest months' : 'Month by month', mt2, { cls: 'c12', sub: year == null ? 'your twelve busiest months ever' : 'every month of ' + year });

    // busiest days
    const busiest = U.top(S.byDay, 10);
    let bt = '<table class="table"><thead><tr><th>#</th><th>Day</th><th class="r">Messages</th><th></th></tr></thead><tbody>';
    busiest.forEach(function (x, i) {
      bt += '<tr><td class="dim">' + (i + 1) + '</td><td>' + esc(U.dayStr(x[0], true)) + '</td><td class="r">' + U.num(x[1]) + '</td><td class="r"><a class="dim" href="' + VH.dayHref(x[0]) + '">open →</a></td></tr>';
    });
    bt += '</tbody></table>';
    h += UI.card('Busiest days', bt, { cls: 'c6', sub: VH.scopeWord() });
    let ht = '<table class="table"><thead><tr><th>#</th><th>Hour</th><th class="r">Messages</th><th></th></tr></thead><tbody>';
    ST.top(S, 'byHour', 10).forEach(function (x, i) {
      ht += '<tr><td class="dim">' + (i + 1) + '</td><td>' + esc(VH.hourKeyStr(x[0])) + '</td><td class="r">' + U.num(x[1]) + '</td><td class="r"><a class="dim" href="' + VH.dayHref(Math.floor(x[0] / 24), x[0] % 24) + '">open →</a></td></tr>';
    });
    ht += '</tbody></table>';
    h += UI.card('Busiest single hours', ht, { cls: 'c6', sub: VH.scopeWord() });
    if (year == null && years.length > 1) {
      let yn = '<div class="tablewrap"><table class="table"><thead><tr><th>Year</th><th class="r">Messages</th><th class="r">Per active day</th><th class="r">Words per message</th><th class="r">Emoji per 100</th><th class="r">After midnight</th><th class="r">New people</th><th class="r">In voice</th><th>Word of the year</th></tr></thead><tbody>';
      years.slice().reverse().forEach(function (y) {
        const ys = data.S.years.get(y), yd = ST.derive(ys), vv = ST.voice(data, y), w = VH.wordOfYear(ys);
        yn += '<tr><td><button type="button" class="chip yrbtn" data-year="' + y + '">' + y + '</button></td><td class="r">' + U.num(ys.n) + '</td><td class="r">' + U.dec(yd.perActiveDay, 1) + '</td><td class="r">' + U.dec(yd.avgWords, 1) + '</td><td class="r">' + U.dec((100 * ys.emojiN) / ys.n, 1) + '</td><td class="r">' + U.pctStr(Math.round(yd.nightShare * ys.n), ys.n) + '</td><td class="r">' + U.num(VH.newPeople(y).length) + '</td><td class="r">' + (vv.total ? esc(U.hoursStr(vv.total)) : '—') + '</td><td>' +
          (w ? '<a href="' + esc(VH.searchHref({ q: w.w, from: y + '-01-01', to: y + '-12-31' })) + '">“' + esc(w.w) + '”</a> <span class="dim">' + U.num(w.c) + '×</span>' : '—') + '</td></tr>';
      });
      yn += '</tbody></table></div>';
      h += UI.card('How you have changed', yn, { cls: 'c12', sub: 'each year in numbers · the word of the year is the one that most sets that year apart' });
    }

    if (year == null) {
      const ms = ST.milestones(all);
      let mt = '<table class="table"><tbody>';
      ms.forEach(function (m) {
        mt += '<tr><td><b>' + (m.n === 1 ? 'First message' : U.num(m.n) + 'th message') + '</b></td><td class="r muted">' + esc(U.dayStr(m.day)) + '</td></tr>';
      });
      mt += '</tbody></table>';
      h += UI.card('Milestones', mt, { cls: 'c12', sub: 'when your running total crossed each mark' });
    }
    h += '</div>';

    return {
      title: 'Timeline', html: h,
      mount: function (root) {
        if (year == null) {
          const byYear = ST.derive(all).byYear;
          C.bars(root.querySelector('#tlYears'), years.map(String), years.map(function (y) { return byYear.get(y) || 0; }),
            { unit: 'messages', label: 'Messages per year', onClick: function (i) { DR.setYear(years[i]); } });
        }
        const ms = VH.series(S.byMonth, year);
        VH.drawSeries(root.querySelector('#tlMonths'), ms, year, {
          unit: 'messages', label: 'Messages per month',
          onClick: function (i) { location.hash = VH.monthHref(ms.months[i]); }
        });
        const tabsEl = root.querySelector('#calTabs');
        if (tabsEl) tabsEl.addEventListener('click', function (e) {
          const b = e.target.closest('button[data-y]');
          if (!b) return;
          DR.state.calYear = +b.getAttribute('data-y');
          tabsEl.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
          root.querySelector('#calBox').innerHTML = C.calendar(DR.state.calYear, all.byDay, { dayAttr: true });
        });
        root.querySelector('#calBox').addEventListener('click', function (e) {
          const r = e.target.closest('[data-day]');
          if (!r) return;
          location.hash = VH.dayHref(+r.getAttribute('data-day'));
        });
        root.querySelectorAll('.yrbtn').forEach(function (b) {
          b.addEventListener('click', function () { DR.setYear(+b.getAttribute('data-year')); });
        });
        root.querySelectorAll('.ycard').forEach(function (b) {
          b.addEventListener('click', function () {
            const y = +b.getAttribute('data-year');
            DR.setYear(DR.state.year === y ? null : y);
          });
        });
      }
    };
  };

  /* ================================================================== habits */
  V.habits = function () {
    const data = DR.data, year = DR.state.year;
    const S = ST.scope(data, year);
    if (!S.n) return VH.noData('Habits');
    const d = ST.derive(S);
    const p = persona(d);
    let peak = 0;
    for (let i = 1; i < 168; i++) if (S.hourDow[i] > S.hourDow[peak]) peak = i;
    const weekdayAvg = (S.n * (1 - d.weekendShare)) / 5;
    const weekendAvg = (S.n * d.weekendShare) / 2;
    const order = [1, 2, 3, 4, 5, 6, 0];

    let h = '<div class="grid">';
    h += UI.fact({ emoji: p.emoji, k: 'Your type', v: esc(p.name), s: esc(p.text), cls: 'c4' });
    h += UI.fact({ icon: 'zap', k: 'Most typical moment', v: esc(U.DOWS_LONG[(peak / 24) | 0] + 's at ' + U.hourStr(peak % 24)), s: U.num(S.hourDow[peak]) + ' messages in that slot', cls: 'c4' });
    h += UI.fact({ icon: 'calendar', k: 'Weekend effect', v: weekendAvg >= weekdayAvg ? U.dec((weekendAvg / (weekdayAvg || 1) - 1) * 100, 0) + '% busier on weekends' : U.dec((1 - weekendAvg / (weekdayAvg || 1)) * 100, 0) + '% quieter on weekends', s: 'comparing an average Saturday or Sunday with a weekday', cls: 'c4' });

    h += UI.card('When you talk', C.hourDow(S.hourDow, { label: 'Messages by hour and weekday' }), { cls: 'c12', sub: 'every hour of the week, in your local time' });
    h += UI.card('By hour of day', '<div class="chart short" id="hbHours"></div>', { cls: 'c6' });
    h += UI.card('By day of week', '<div class="chart short" id="hbDows"></div>', { cls: 'c6' });
    h += UI.card('By month of year', '<div class="chart short" id="hbMoy"></div>', { cls: 'c6', sub: year == null ? 'all years combined' : '' });

    let st = '<table class="table"><tbody>' +
      '<tr><td>Average message length</td><td class="r"><b>' + U.dec(d.avgLen, 0) + '</b> characters</td></tr>' +
      '<tr><td>Average words per message</td><td class="r"><b>' + U.dec(d.avgWords, 1) + '</b></td></tr>' +
      '<tr><td>Messages with a question mark</td><td class="r"><b>' + U.pctStr(S.questions, S.n) + '</b></td></tr>' +
      '<tr><td>Messages typed in ALL CAPS</td><td class="r"><b>' + U.num(S.caps) + '</b></td></tr>' +
      '<tr><td>Sent between midnight and 5am</td><td class="r"><b>' + U.pctStr(Math.round(d.nightShare * S.n), S.n) + '</b></td></tr>' +
      '<tr><td>Sent on a weekend</td><td class="r"><b>' + U.pctStr(Math.round(d.weekendShare * S.n), S.n) + '</b></td></tr>' +
      '<tr><td>Days you sent at least one message</td><td class="r"><b>' + U.num(d.activeDays) + '</b></td></tr>' +
      '</tbody></table>';
    h += UI.card('How you write', st, { cls: 'c6' });
    h += '</div>';

    return {
      title: 'Habits', html: h,
      mount: function (root) {
        const hrs = [];
        for (let i = 0; i < 24; i++) hrs.push(U.hourStr(i));
        C.bars(root.querySelector('#hbHours'), hrs, d.hours, { unit: 'messages', maxTicks: 8, label: 'Messages by hour of day' });
        C.bars(root.querySelector('#hbDows'), order.map(function (i) { return U.DOWS[i]; }), order.map(function (i) { return d.dows[i]; }), { unit: 'messages', titles: order.map(function (i) { return U.DOWS_LONG[i]; }), label: 'Messages by day of week' });
        C.bars(root.querySelector('#hbMoy'), U.MONTHS, d.moy, { unit: 'messages', titles: U.MONTHS_LONG, label: 'Messages by month of year' });
      }
    };
  };

  /* =================================================================== words */
  V.words = function () {
    const data = DR.data, year = DR.state.year;
    const S = ST.scope(data, year);
    if (!S.n) return VH.noData('Words & emoji');
    const words = ST.top(S, 'wordsMap', 70);
    const emojis = ST.top(S, 'emojis', 36);
    const custom = ST.top(S, 'custom', 12);
    const domains = ST.top(S, 'domains', 12);
    const mentions = ST.top(S, 'mentions', 10);
    const d = ST.derive(S);

    let h = '<div class="grid">';
    h += UI.tile({ icon: 'type', label: 'Words typed', value: UI.cu(S.words, 'compact'), sub: U.num(S.chars) + ' characters' });
    h += UI.tile({ icon: 'book', label: 'Different words', value: UI.cu(S.wordsMap.size, 'compact'), sub: 'not counting very common ones' });
    h += UI.tile({ icon: 'smile', label: 'Emoji used', value: UI.cu(S.emojiN, 'compact'), sub: U.num(S.emojis.size + S.custom.size) + ' different ones' });
    h += UI.tile({ icon: 'link', label: 'Links shared', value: UI.cu(S.links, 'compact'), sub: U.num(S.gifs) + ' of them GIFs' });

    if (words.length) {
      const max = words[0][1];
      let cloud = '<div class="cloud">';
      const shuffled = words.map(function (w, i) { return { w: w, k: (i * 37) % words.length }; }).sort(function (a, b) { return a.k - b.k; });
      shuffled.forEach(function (x, i) {
        const r = Math.sqrt(x.w[1] / max);
        cloud += '<a href="' + esc(VH.searchHref({ q: x.w[0] })) + '" style="font-size:' + (13 + 34 * r).toFixed(0) + 'px;--o:' + (0.5 + 0.5 * r).toFixed(2) + ';--i:' + i + '" data-tip="' + esc('“' + x.w[0] + '”\n' + U.num(x.w[1]) + ' times') + '">' + esc(x.w[0]) + '</a>';
      });
      cloud += '</div>';
      h += UI.card('Your vocabulary', cloud, { cls: 'c12', sub: 'click a word to see every time you said it' });
      h += UI.card('Most used words', UI.rank(words.slice(0, 15).map(function (w) { return { label: w[0], value: w[1], href: VH.searchHref({ q: w[0] }) }; })), { cls: 'c6' });
    }
    if (emojis.length) {
      let g = '<div class="emoji-grid">';
      emojis.forEach(function (e) { g += '<div data-tip="' + esc(U.num(e[1]) + ' times') + '"><span>' + esc(e[0]) + '</span><small>' + U.compact(e[1]) + '</small></div>'; });
      g += '</div>';
      h += UI.card('Most used emoji', g, { cls: 'c6' });
    }
    if (custom.length) h += UI.card('Server emoji', UI.rank(custom.map(function (c) { return { label: ':' + c[0] + ':', value: c[1], color: 'var(--s4)' }; })), { cls: 'c6', sub: 'custom emoji from servers' });
    if (domains.length) h += UI.card('Sites you link to', UI.rank(domains.map(function (c) { return { label: c[0], value: c[1], href: VH.searchHref({ q: c[0] }), color: 'var(--s3)' }; })), { cls: 'c6' });
    const kinds = ST.top(S, 'attKinds', 8);
    if (kinds.length) h += UI.card('What you attach', UI.rank(kinds.map(function (c) { return { label: c[0], value: c[1], display: U.num(c[1]), sub2: U.pctStr(c[1], S.att), color: 'var(--s5)' }; })), { cls: 'c6', sub: U.num(S.att) + ' files in total' });
    if (mentions.length) {
      h += UI.card('People you @mention', UI.rank(mentions.map(function (c) {
        const nm = data.nameOf(c[0]);
        return { label: nm || 'Unknown user …' + c[0].slice(-4), value: c[1], av: { name: nm || '?', key: c[0] }, color: 'var(--s7)' };
      })), { cls: 'c6' });
    }

    let st = '<table class="table"><tbody>' +
      '<tr><td>😂 Laughs typed (lol, lmao, haha…)</td><td class="r"><b>' + U.num(S.laughs) + '</b></td></tr>' +
      '<tr><td>❓ Messages with a question</td><td class="r"><b>' + U.num(S.questions) + '</b></td></tr>' +
      '<tr><td>📢 MESSAGES IN ALL CAPS</td><td class="r"><b>' + U.num(S.caps) + '</b></td></tr>' +
      '<tr><td>📎 Files attached</td><td class="r"><b>' + U.num(S.att) + '</b></td></tr>' +
      '<tr><td>🎞️ GIF links</td><td class="r"><b>' + U.num(S.gifs) + '</b></td></tr>' +
      '<tr><td>@ Mentions</td><td class="r"><b>' + U.num(S.mentionN) + '</b></td></tr>' +
      '<tr><td>✍️ Average message</td><td class="r"><b>' + U.dec(d.avgWords, 1) + '</b> words</td></tr>' +
      '<tr><td>⌨️ Time spent typing, at 40 words a minute</td><td class="r"><b>' + esc(U.hoursStr((S.words / 40) * 60)) + '</b></td></tr>' +
      '</tbody></table>';
    h += UI.card('Counters', st, { cls: 'c6' });

    if (S.longest) {
      const L = S.longest;
      const idx = L.ch.msgs.indexOf(L.m);
      h += UI.card('Your longest message', '<div class="quote">' + UI.rich(L.m.c) + '</div><div class="quote-meta">' + U.num(L.m.c.length) + ' characters · ' + esc(UI.chFull(L.ch)) + ' · ' + esc(U.dateTime(L.m.t)) + ' · <a href="#/c/' + encodeURIComponent(L.ch.id) + '?at=' + idx + '">open in conversation →</a></div>', { cls: 'c12' });
    }
    h += '</div>';
    return { title: 'Words & emoji', html: h };
  };

  /* =================================================================== voice */
  V.voice = function (r) {
    const data = DR.data, year = DR.state.year;
    const v = ST.voice(data, year);
    if (!v.has || !v.count) {
      let why;
      if (!data.activity) {
        why = data.eventFiles && data.eventFiles.length
          ? 'The activity log was skipped while loading. Load the package again and let it finish to see call and voice time.'
          : 'Call and voice time comes from the <b>Activity</b> part of a Discord package, and this package does not include it. When you request your data from Discord, tick <b>Activity</b> as well.';
      } else if (!data.activity.sessions.length) {
        why = data.activity.partial
          ? 'The activity log was skipped part-way through loading, and the part that was read has no calls or voice sessions. Load the package again and let it finish.'
          : 'The activity log in this package has no voice channel joins or leaves.';
      } else why = 'No calls or voice sessions were logged in ' + year + '. Pick another year above.';
      return { title: 'Calls & voice', html: '<div class="card">' + UI.empty('🎧', 'No voice time to show', why) + '</div>' };
    }
    const s = VH.series(v.byMonth, year);
    s.values = s.values.map(function (x) { return Math.round(x / 360) / 10; });
    const chans = U.top(v.byChannel);
    const dmCalls = [], guildCh = [];
    chans.forEach(function (x) {
      const first = v.sessions.find(function (z) { return z.ch === x[0]; });
      const lb = ST.voiceLabel(data, x[0], first ? first.g : '');
      const item = {
        label: lb.name, sub: lb.sub + ' · ' + U.plural(v.countByChannel.get(x[0]) || 0, 'session'), value: x[1], display: U.dur(x[1]),
        href: lb.ch ? '#/c/' + encodeURIComponent(lb.ch.id) : '', av: lb.ch ? UI.chInfo(lb.ch).av : { name: lb.name, key: x[0], sq: true }
      };
      if ((first && first.g) || (lb.ch && lb.ch.kind === 'guild')) { item.color = 'var(--s3)'; guildCh.push(item); } else dmCalls.push(item);
    });
    const guildRank = U.top(v.byGuild).map(function (x) {
      const nm = ST.guildName(data, x[0]);
      return { label: nm, value: x[1], display: U.dur(x[1]), href: data.guilds.has(x[0]) ? '#/s/' + encodeURIComponent(x[0]) : '', av: { name: nm, key: x[0], sq: true }, color: 'var(--s3)' };
    });
    const longest = v.sessions.slice().sort(function (a, b) { return b.d - a.d; }).slice(0, 10);
    const bestDay = U.top(v.byDay, 1)[0];

    let h = '<div class="grid">';
    h += UI.tile({ icon: 'mic', label: 'Total time in voice', value: UI.cu(v.total, 'hours'), sub: 'that is ' + U.dur(v.total) });
    h += UI.tile({ icon: 'phone', label: 'Sessions', value: UI.cu(v.count), sub: 'average ' + U.dur(v.total / v.count) + ' each' });
    h += UI.tile({ icon: 'trophy', label: 'Longest session', value: esc(U.dur(v.longest.d)), sub: esc(U.date(v.longest.s)) + ' · ' + esc(ST.voiceLabel(data, v.longest.ch, v.longest.g).name) });
    h += UI.tile({ icon: 'flame', label: 'Biggest day', value: bestDay ? esc(U.dur(bestDay[1])) : '—', sub: bestDay ? esc(U.dayStr(bestDay[0], true)) : '' });
    h += UI.card('Hours in voice', '<div class="chart" id="vcChart"></div>', { cls: 'c8', sub: 'per month' });
    h += UI.card('Calls or servers?', UI.seg([
      { label: 'Direct and group calls', value: v.dmTotal, color: 'var(--s1)' },
      { label: 'Server voice channels', value: v.guildTotal, color: 'var(--s3)' }
    ], U.dur) + '<p class="muted" style="margin-top:14px">A session runs from joining a call or voice channel until leaving it. Sessions without a matching join and leave in the log are not counted.</p>', { cls: 'c4' });
    const vAll = ST.voice(data, null);
    const vYears = data.years.filter(function (y) { return ST.voice(data, y).total > 0; });
    h += UI.card('By hour of day', '<div class="chart short" id="vcHours"></div>', { cls: 'c6', sub: 'hours spent in voice, by the hour it happened' });
    if (year == null && vYears.length > 1) h += UI.card('Hours per year', '<div class="chart short" id="vcYears"></div>', { cls: 'c6', sub: 'click a bar to focus on that year' });
    else h += UI.card('By day of week', '<div class="chart short" id="vcDows"></div>', { cls: 'c6' });
    const calYears = Array.from(new Set(vAll.sessions.map(function (s2) { return new Date(s2.s * 1000).getFullYear(); }))).sort();
    const vCalYear = year != null ? year : (DR.state.vCalYear && calYears.indexOf(DR.state.vCalYear) >= 0 ? DR.state.vCalYear : calYears[calYears.length - 1]);
    const calFmt = function (x) { return x ? U.dur(x) + ' in voice' : 'no calls'; };
    let vtabs = '';
    if (year == null && calYears.length > 1) vtabs = '<div class="tabs" id="vcCalTabs">' + calYears.map(function (y) { return '<button type="button" data-y="' + y + '"' + (y === vCalYear ? ' class="on"' : '') + '>' + y + '</button>'; }).join('') + '</div>';
    h += UI.card('Every day in voice', '<div id="vcCal">' + C.calendar(vCalYear, vAll.byDay, { dayAttr: true, fmt: calFmt }) + '</div>', { cls: 'c12', sub: 'click a day to see its calls hour by hour', right: vtabs });
    h += UI.card('Who you call the most', UI.rank(dmCalls.slice(0, 12), { empty: 'No direct or group calls in this period.' }), { cls: 'c6', sub: 'direct and group calls' });
    const unnamed = guildRank.filter(function (x) { return /^Server …/.test(x.label); }).length;
    h += UI.card('Server voice', UI.rank((guildRank.length ? guildRank : guildCh).slice(0, 12), { empty: 'No server voice time in this period.' }) +
      (unnamed ? '<p class="muted" style="margin-top:12px;font-size:12.5px">' + U.plural(unnamed, 'server') + ' can only be shown by ID: the activity log does not carry server names, and this package does not name them elsewhere. Ticking <b>Servers</b> when you request your data adds the names of servers you are still in.</p>' : ''),
      { cls: 'c6', sub: 'time in voice channels, by server' });
    h += UI.card('When you are in voice', C.hourDow(v.hourDow, { label: 'Voice time by hour and weekday', fmt: function (x) { return U.dur(x) + ' in voice'; } }), { cls: 'c12', sub: 'every hour of the week, in your local time' });
    let lt = '<table class="table"><thead><tr><th>#</th><th>With</th><th>Started</th><th class="r">Length</th></tr></thead><tbody>';
    longest.forEach(function (x, i) {
      const lb = ST.voiceLabel(data, x.ch, x.g);
      lt += '<tr><td class="dim">' + (i + 1) + '</td><td>' + (lb.ch ? '<a href="#/c/' + encodeURIComponent(lb.ch.id) + '">' + esc(lb.name) + '</a>' : esc(lb.name)) + ' <span class="dim">' + esc(lb.sub) + '</span></td><td>' + esc(U.dateTime(x.s)) + '</td><td class="r"><b>' + esc(U.dur(x.d)) + '</b></td></tr>';
    });
    lt += '</tbody></table>';
    h += UI.card('Longest sessions', '<div class="tablewrap">' + lt + '</div>', { cls: 'c12' });
    const onlyCh = r && r.query.ch ? r.query.ch : '';
    const onlyLb = onlyCh ? ST.voiceLabel(data, onlyCh, '') : null;
    h += '<section class="card reveal c12" id="vcLog"><div class="card-h"><h3>Call log</h3><span class="sub" id="vcLogCount"></span></div><div class="toolbar">' +
      '<div class="tabs" id="vcLogKind"><button type="button" data-k="all" class="on">Everything</button><button type="button" data-k="dm">Direct and group calls</button><button type="button" data-k="guild">Server voice</button></div>' +
      '<select class="select" id="vcLogSort" aria-label="Sort calls"><option value="new">Newest first</option><option value="old">Oldest first</option><option value="long">Longest first</option></select>' +
      (onlyLb ? '<a class="chip" href="#/voice">Only: ' + esc(onlyLb.name) + ' ✕</a>' : '') +
      '</div><div class="tablewrap" id="vcLogBody"></div><div id="vcLogMore" style="text-align:center;margin-top:10px"></div></section>';
    h += '</div>';
    return {
      title: 'Calls & voice', html: h,
      mount: function (root) {
        const hf = { unit: 'hours', fmt: function (x) { return U.dec(x, 1); }, axisFmt: function (x) { return U.dec(x, 1); }, color: C.COLORS.s3 };
        VH.drawSeries(root.querySelector('#vcChart'), s, year, Object.assign({ label: 'Hours in voice per month', onClick: function (i) { location.hash = VH.monthHref(s.months[i]); } }, hf));
        const hrs = new Array(24).fill(0), dws = new Array(7).fill(0);
        for (let i = 0; i < 168; i++) { hrs[i % 24] += v.hourDow[i] / 3600; dws[(i / 24) | 0] += v.hourDow[i] / 3600; }
        const r1 = function (x) { return Math.round(x * 10) / 10; };
        C.bars(root.querySelector('#vcHours'), VH.hourLabels(), hrs.map(r1), Object.assign({ maxTicks: 8, label: 'Hours in voice by hour of day' }, hf));
        const order = [1, 2, 3, 4, 5, 6, 0];
        if (root.querySelector('#vcDows')) C.bars(root.querySelector('#vcDows'), order.map(function (i) { return U.DOWS[i]; }), order.map(function (i) { return r1(dws[i]); }), Object.assign({ titles: order.map(function (i) { return U.DOWS_LONG[i]; }), label: 'Hours in voice by day of week' }, hf));
        if (root.querySelector('#vcYears')) C.bars(root.querySelector('#vcYears'), vYears.map(String), vYears.map(function (y) { return r1(ST.voice(data, y).total / 3600); }), Object.assign({ label: 'Hours in voice per year', onClick: function (i) { DR.setYear(vYears[i]); } }, hf));
        const calEl = root.querySelector('#vcCal'), tabsEl = root.querySelector('#vcCalTabs');
        if (tabsEl) tabsEl.addEventListener('click', function (e) {
          const b = e.target.closest('button[data-y]');
          if (!b) return;
          DR.state.vCalYear = +b.getAttribute('data-y');
          tabsEl.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
          calEl.innerHTML = C.calendar(DR.state.vCalYear, vAll.byDay, { dayAttr: true, fmt: calFmt });
        });
        calEl.addEventListener('click', function (e) { const t = e.target.closest('[data-day]'); if (t) location.hash = VH.dayHref(+t.getAttribute('data-day')); });
        // call log
        let kind = 'all', sort = 'new', limit = 25;
        const body = root.querySelector('#vcLogBody'), moreEl = root.querySelector('#vcLogMore'), countEl = root.querySelector('#vcLogCount');
        function drawLog() {
          let rows = v.sessions.filter(function (x) {
            if (onlyCh && x.ch !== onlyCh) return false;
            if (kind === 'all') return true;
            const ch = data.chById.get(x.ch);
            const isGuild = !!x.g || (ch && ch.kind === 'guild');
            return kind === 'guild' ? isGuild : !isGuild;
          });
          if (sort === 'new') rows = rows.slice().reverse();
          else if (sort === 'long') rows = rows.slice().sort(function (a, b) { return b.d - a.d; });
          let total = 0;
          rows.forEach(function (x) { total += x.d; });
          let t = '<table class="table"><thead><tr><th>Day</th><th>From</th><th>To</th><th>With</th><th class="r">Length</th></tr></thead><tbody>';
          rows.slice(0, limit).forEach(function (x) {
            const lb = ST.voiceLabel(data, x.ch, x.g);
            t += '<tr><td><a href="' + VH.dayHref(U.dayNumOfTs(x.s)) + '">' + esc(U.dayStr(U.dayNumOfTs(x.s), true)) + '</a></td><td>' + esc(U.time(x.s)) + '</td><td>' + esc(U.time(x.s + x.d)) + '</td><td>' +
              (lb.ch ? '<a href="#/c/' + encodeURIComponent(lb.ch.id) + '">' + esc(lb.name) + '</a>' : esc(lb.name)) + ' <span class="dim">' + esc(lb.sub) + '</span></td><td class="r"><b>' + esc(U.dur(x.d)) + '</b></td></tr>';
          });
          t += '</tbody></table>';
          body.innerHTML = rows.length ? t : '<div class="empty"><p>No calls match.</p></div>';
          countEl.textContent = U.plural(rows.length, 'session') + ' · ' + U.dur(total) + ' in total';
          moreEl.innerHTML = rows.length > limit ? '<button type="button" class="btn ghost small" id="vcLogBtn">Show more</button>' : '';
          const b = moreEl.querySelector('#vcLogBtn');
          if (b) b.addEventListener('click', function () { limit += 100; drawLog(); });
        }
        drawLog();
        root.querySelector('#vcLogKind').addEventListener('click', function (e) {
          const b = e.target.closest('button[data-k]');
          if (!b) return;
          kind = b.getAttribute('data-k'); limit = 25;
          root.querySelectorAll('#vcLogKind button').forEach(function (x) { x.classList.toggle('on', x === b); });
          drawLog();
        });
        root.querySelector('#vcLogSort').addEventListener('change', function (e) { sort = e.target.value; limit = 25; drawLog(); });
        if (onlyCh) root.querySelector('#vcLog').scrollIntoView({ block: 'start' });
      }
    };
  };

  /* ================================================================ activity */
  const EVENT_LABELS = {
    app_opened: ['Times you opened Discord', 'zap'], send_message: ['Messages Discord logged you sending', 'message'],
    notification_clicked: ['Notifications you clicked', 'activity'], add_reaction: ['Reactions added', 'smile'],
    message_edited: ['Messages edited', 'type'], join_voice_channel: ['Voice channel joins', 'mic'],
    start_call: ['Calls you started', 'phone'], search_started: ['Searches run', 'search'],
    guild_joined: ['Servers joined', 'server'], launch_game: ['Game launches seen', 'zap'],
    application_command_used: ['Slash commands used', 'hash'], slash_command_used: ['Slash commands used', 'hash'],
    channel_opened: ['Channel switches', 'message'], join_call: ['Calls joined', 'phone'],
    login_successful: ['Logins', 'user'], session_start: ['Sessions started', 'zap'], friend_request_sent: ['Friend requests sent', 'users']
  };
  function humanEvent(t) {
    const s = String(t).replace(/_/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  V.activity = function () {
    const data = DR.data, year = DR.state.year;
    const u = data.user, A = data.activity;
    const friends = data.relationships.filter(function (r) { return r.type === 'friend'; });
    const blocked = data.relationships.filter(function (r) { return r.type === 'blocked'; });
    let h = '<div class="grid">';

    // account
    let acc = '<div class="dhead" style="margin:0 0 14px">' + UI.avatar(u.displayName, u.id || u.displayName, 'lg', u.avatarUrl) + '<div><h2>' + esc(u.displayName) + '</h2><div class="meta">' +
      (u.username ? '<span>@' + esc(u.username) + (u.discriminator ? '#' + esc(u.discriminator) : '') + '</span>' : '') +
      (u.createdAt ? '<span class="badge blue">On Discord since ' + esc(U.date(u.createdAt)) + '</span>' : '') + '</div></div></div>';
    acc += '<table class="table"><tbody>';
    if (u.createdAt) acc += '<tr><td>Account age</td><td class="r"><b>' + esc(U.span(u.createdAt, Date.now() / 1000)) + '</b></td></tr>';
    acc += '<tr><td>Friends</td><td class="r"><b>' + U.num(friends.length) + '</b></td></tr>';
    if (blocked.length) acc += '<tr><td>Blocked</td><td class="r"><b>' + U.num(blocked.length) + '</b></td></tr>';
    acc += '<tr><td>Servers listed in the package</td><td class="r"><b>' + U.num(Object.keys(data.serverIndex).length) + '</b></td></tr>';
    acc += '<tr><td>Conversations with messages</td><td class="r"><b>' + U.num(data.channels.length) + '</b></td></tr>';
    if (data.games.count) acc += '<tr><td>Game time Discord tracked</td><td class="r"><b>' + esc(U.hoursStr(data.games.seconds)) + '</b> across ' + U.plural(data.games.count, 'game') + '</td></tr>';
    acc += '</tbody></table>';
    if (data.connections.length) acc += '<div class="chips" style="margin-top:14px">' + data.connections.map(function (c) { return '<span class="chip">' + esc(c.type) + (c.name ? ' <small>' + esc(c.name) + '</small>' : '') + '</span>'; }).join('') + '</div>';
    h += UI.card('Your account', acc, { cls: 'c6' });

    // payments
    if (data.payments.length) {
      const byCur = new Map();
      data.payments.forEach(function (p) { U.inc(byCur, p.currency || '?', p.amount); });
      let pt = '<p style="margin-bottom:10px">' + Array.from(byCur).map(function (x) { return '<b style="font-size:22px;letter-spacing:-.02em">' + esc(x[1].toFixed(2)) + ' ' + esc(x[0]) + '</b>'; }).join(' · ') + ' <span class="muted">across ' + U.plural(data.payments.length, 'payment') + '</span></p>';
      pt += '<div class="tablewrap" style="max-height:260px;overflow:auto"><table class="table"><tbody>';
      data.payments.slice().reverse().forEach(function (p) {
        pt += '<tr><td>' + esc(p.desc) + '</td><td class="muted">' + esc(U.date(p.t)) + '</td><td class="r">' + esc(p.amount.toFixed(2)) + ' ' + esc(p.currency) + '</td></tr>';
      });
      pt += '</tbody></table></div>';
      h += UI.card('Spent on Discord', pt, { cls: 'c6' });
    } else {
      h += UI.card('Spent on Discord', '<div class="empty"><p>No payments are listed in this package.</p></div>', { cls: 'c6' });
    }
    h += '</div>';

    if (!A) {
      h += '<div class="card" style="margin-top:16px">' + UI.empty('📈', 'No activity log', data.eventFiles && data.eventFiles.length
        ? 'The activity log was skipped while loading. Load the package again and let it finish to see it.'
        : 'This package does not include the <b>Activity</b> part. Tick <b>Activity</b> when you request your data from Discord to see app opens, reactions, devices and more.') + '</div>';
    } else {
      const counts = ST.events(data, year);
      let total = 0;
      counts.forEach(function (n) { total += n; });
      h += '<div class="section-title">What Discord logged about you · ' + esc(VH.scopeWord()) + (A.partial ? ' · partial log' : '') + '</div><div class="grid">';
      h += UI.tile({ icon: 'activity', label: 'Events logged', value: UI.cu(total, 'compact'), sub: U.num(counts.size) + ' kinds of event' });
      const seen = new Set();
      let shown = 0;
      Object.keys(EVENT_LABELS).forEach(function (k) {
        const lb = EVENT_LABELS[k];
        let n = counts.get(k);
        if (!n || seen.has(lb[0]) || shown >= 11) return;
        seen.add(lb[0]);
        shown++;
        let sub = 'event “' + esc(k) + '”';
        if (k === 'send_message' && year == null && A.sentUnique) {
          n = A.sentUnique; // repeated log lines removed
          if (n > data.totalMessages) sub = U.num(n - data.totalMessages) + ' more than this package holds (deleted since, or in deleted channels)';
        }
        h += UI.tile({ icon: lb[1], label: lb[0], value: UI.cu(n, 'compact'), sub: sub });
      });
      h += UI.card('Logged events over time', '<div class="chart" id="acChart"></div>', { cls: 'c12', sub: 'per month' });
      const os = U.top(A.os, 8), places = U.top(A.places, 10), reacts = U.top(A.reactions, 24);
      let osTotal = 0, plTotal = 0;
      A.os.forEach(function (n) { osTotal += n; });
      A.places.forEach(function (n) { plTotal += n; });
      if (os.length) h += UI.card('Devices', UI.rank(os.map(function (x) { return { label: x[0], value: x[1], display: U.pctStr(x[1], osTotal) }; })), { cls: 'c6', sub: 'share of logged events, all time' });
      if (places.length) h += UI.card('Places', UI.rank(places.map(function (x) { return { label: x[0], value: x[1], display: U.pctStr(x[1], plTotal), color: 'var(--s3)' }; })), { cls: 'c6', sub: 'approximate location Discord recorded, all time' });
      if (reacts.length) {
        let g = '<div class="emoji-grid">';
        reacts.forEach(function (e) {
          const isEmoji = /[^\x00-\x7F]/.test(e[0]);
          g += '<div data-tip="' + esc((isEmoji ? e[0] : ':' + e[0] + ':') + '\n' + U.num(e[1]) + ' reactions') + '"><span' + (isEmoji ? '' : ' style="font-size:12px;line-height:34px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"') + '>' + esc(isEmoji ? e[0] : ':' + e[0] + ':') + '</span><small>' + U.compact(e[1]) + '</small></div>';
        });
        g += '</div>';
        h += UI.card('Reactions you add', g, { cls: 'c12', sub: 'all time' });
      }
      const games = U.top(A.games, 12);
      if (games.length) h += UI.card('Games you launched most', UI.rank(games.map(function (x) { return { label: x[0], value: x[1], display: U.num(x[1]) + '×', color: 'var(--s2)' }; })), { cls: 'c12', sub: 'how often Discord saw each game start, all time · ' + U.plural(A.games.size, 'game') + ' in total' });
      const evs = U.top(counts, 60);
      let et = '<div class="tablewrap" style="max-height:420px;overflow:auto"><table class="table"><thead><tr><th>Event</th><th>Raw name</th><th class="r">Count</th></tr></thead><tbody>';
      evs.forEach(function (x) { et += '<tr><td>' + esc(humanEvent(x[0])) + '</td><td class="dim">' + esc(x[0]) + '</td><td class="r">' + U.num(x[1]) + '</td></tr>'; });
      et += '</tbody></table></div>';
      h += UI.card('Every kind of event', et, { cls: 'c12', sub: 'top ' + evs.length + ' of ' + counts.size });
      h += '</div>';
    }

    // about this package
    const w = data.meta.warnings;
    let about = '<table class="table"><tbody>' +
      '<tr><td>Source</td><td class="r">' + esc(data.meta.label) + ' <span class="dim">(' + esc(data.meta.kind) + ', ' + U.num(data.meta.files) + ' files)</span></td></tr>' +
      '<tr><td>Messages read</td><td class="r">' + U.num(data.totalMessages) + '</td></tr>' +
      (A ? '<tr><td>Activity events read</td><td class="r">' + U.num(A.lines) + (A.partial ? ' <span class="dim">(partial)</span>' : '') + '</td></tr>' : '') +
      '<tr><td>Files that could not be read</td><td class="r">' + U.num(w.length) + '</td></tr></tbody></table>';
    if (w.length) about += '<details style="margin-top:10px"><summary class="muted" style="cursor:pointer">Show details</summary><div class="quote" style="margin-top:8px;font-size:12.5px">' + esc(w.slice(0, 50).join('\n')) + '</div></details>';
    h += '<div class="section-title">About this package</div><div class="grid">' + UI.card('', about, { cls: 'c12' }) + '</div>';

    return {
      title: 'Activity & account', html: h,
      mount: function (root) {
        const el = root.querySelector('#acChart');
        if (el && A) VH.drawSeries(el, VH.series(A.byMonth, year), year, { unit: 'events', color: C.COLORS.s7, label: 'Logged events per month' });
      }
    };
  };
})();
