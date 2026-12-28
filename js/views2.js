/* Recall — screens, part 2: people, conversation detail, servers, server detail, search. */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = DR.util, UI = DR.ui, ST = DR.stats, C = DR.charts, V = DR.views, VH = DR.vh;
  const esc = U.esc;

  const lowerBound = VH.lowerBound;
  const YEAR_S = 365 * 86400;
  function isoToLocalSec(iso, addDays) {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || '');
    if (!m) return 0;
    return Math.floor(new Date(+m[1], +m[2] - 1, +m[3] + (addDays || 0)).getTime() / 1000);
  }
  function notFound(what) {
    return { title: 'Not found', html: '<div class="card">' + UI.empty('🔎', what + ' not found', 'It is not part of the package that is loaded. <a href="#/overview" style="color:#8fc0ff">Back to the overview</a>') + '</div>' };
  }

  /* ================================================================== people */
  V.people = function () {
    const data = DR.data, year = DR.state.year;
    const S = ST.scope(data, year);
    if (!S.n) return VH.noData('People');
    const v = ST.voice(data, year);
    const st = (DR.state.people = DR.state.people || { q: '', sort: 'n', kind: 'all' });
    const rows = VH.channelsIn(S, ['dm', 'group']).map(function (x) { return { ch: x.ch, n: x.n, voice: v.byChannel.get(x.ch.id) || 0 }; });
    const dmRows = rows.filter(function (x) { return x.ch.kind === 'dm'; });
    const dmTotal = S.byKind.dm + S.byKind.group;
    let acc = 0, circle = 0;
    for (let i = 0; i < dmRows.length && acc < S.byKind.dm / 2; i++) { acc += dmRows[i].n; circle++; }
    const oneOff = dmRows.filter(function (x) { return x.n === 1; }).length;
    const dmIds = new Set(data.channels.filter(function (c) { return c.kind === 'dm'; }).map(function (c) { return c.peerId; }));
    const silent = data.relationships.filter(function (r) { return r.type === 'friend' && !dmIds.has(r.id); });

    let h = '<div class="grid">';
    h += UI.tile({ icon: 'users', label: 'People you messaged', value: UI.cu(dmRows.length), sub: 'in direct messages, ' + esc(VH.scopeWord()) });
    h += UI.tile({ icon: 'message', label: 'Messages in DMs and groups', value: UI.cu(dmTotal, 'compact'), sub: U.pctStr(dmTotal, S.n) + ' of everything you sent' });
    h += UI.tile({ icon: 'spark', label: 'Inner circle', value: UI.cu(circle), sub: circle === 1 ? 'person gets half of your direct messages' : 'people get half of your direct messages' });
    h += UI.tile({ icon: 'zap', label: 'One-message chats', value: UI.cu(oneOff), sub: 'people you messaged exactly once' });
    h += '</div>';

    h += '<section class="card reveal" style="margin-top:16px"><div class="toolbar">' +
      '<input id="plQ" class="input" type="search" placeholder="Filter by name…" value="' + esc(st.q) + '" aria-label="Filter people by name">' +
      '<div class="tabs" id="plKind">' + [['all', 'Everyone'], ['dm', 'People'], ['group', 'Groups']].map(function (k) { return '<button type="button" data-k="' + k[0] + '"' + (st.kind === k[0] ? ' class="on"' : '') + '>' + k[1] + '</button>'; }).join('') + '</div>' +
      '<select id="plSort" class="select" aria-label="Sort by">' + [['n', 'Most messages'], ['recent', 'Most recent'], ['first', 'Earliest contact'], ['voice', 'Most time in calls'], ['name', 'Name']].map(function (o) { return '<option value="' + o[0] + '"' + (st.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '</div><div id="plList"></div></section>';

    if (year == null) {
      // trends, measured back from the newest message in the package
      const ref = data.S.all.last;
      const rising = [], drifted = [];
      rows.forEach(function (x) {
        const m = x.ch.msgs;
        const a = lowerBound(m, ref - 2 * YEAR_S), b = lowerBound(m, ref - YEAR_S);
        const recent = m.length - b, prior = b - a;
        if (recent > prior && recent >= 5) rising.push({ ch: x.ch, d: recent - prior, recent: recent, prior: prior });
        if (x.ch.last < ref - YEAR_S && x.n >= 5) drifted.push(x);
      });
      rising.sort(function (p, q) { return q.d - p.d; });
      h += '<div class="grid" style="margin-top:16px">';
      // who held the top spot, month by month
      const mKeys = Array.from(S.byMonth.keys());
      const m0 = Math.min.apply(null, mKeys), m1 = Math.max.apply(null, mKeys);
      const runs = [], reign = new Map();
      for (let mo = m0; mo <= m1 && m1 - m0 < 600; mo++) {
        const R = VH.monthRange(mo);
        const top = VH.rangeCounts(R.from, R.to, ['dm', 'group'])[0];
        if (!top) continue;
        U.inc(reign, top.ch.id);
        const lastRun = runs[runs.length - 1];
        if (lastRun && lastRun.ch === top.ch) { lastRun.to = mo; lastRun.len++; } else runs.push({ ch: top.ch, from: mo, to: mo, len: 1 });
      }
      if (runs.length > 1) {
        let bar = '<div class="eras">';
        runs.forEach(function (x) {
          const inf = UI.chInfo(x.ch);
          bar += '<a href="' + esc(inf.href) + '" style="flex:' + x.len + ' 1 0;--c:' + U.colorFor(inf.av.key) + '" data-tip="' + esc(inf.title + '\n' + U.monthStr(x.from) + (x.to > x.from ? ' – ' + U.monthStr(x.to) : '') + ' · ' + U.plural(x.len, 'month')) + '">' + (x.len >= 4 ? esc(inf.title) : '') + '</a>';
        });
        bar += '</div><div class="row dim" style="justify-content:space-between;font-size:12px;margin:6px 0 14px"><span>' + esc(U.monthStr(m0)) + '</span><span>' + esc(U.monthStr(m1)) + '</span></div>';
        h += UI.card('Your number one, month by month', bar + UI.rank(U.top(reign, 6).map(function (x) {
          const it = VH.chItem(data.chById.get(x[0]), x[1], 0);
          it.display = U.plural(x[1], 'month');
          return it;
        })), { cls: 'c12', sub: 'the person or group you messaged most in each month · below: who held the top spot longest' });
      }
      h += UI.card('On the rise', UI.rank(rising.slice(0, 6).map(function (x) {
        const it = VH.chItem(x.ch, x.d, 0, U.num(x.recent) + ' in the last 12 months, ' + U.num(x.prior) + ' the 12 before');
        it.display = '+' + U.num(x.d);
        it.color = 'var(--s6)';
        return it;
      }), { empty: 'Nobody you messaged more in the last 12 months than the 12 before.' }), { cls: 'c6', sub: 'who you talk to more than a year ago' });
      h += UI.card('Drifted apart', UI.rank(drifted.slice(0, 6).map(function (x) {
        const it = VH.chItem(x.ch, x.n, 0, 'last message ' + U.date(x.ch.last) + ' · quiet for ' + U.span(x.ch.last, ref));
        it.color = 'var(--s7)';
        return it;
      }), { empty: 'Nobody: everyone you talked to a lot, you still talk to.' }), { cls: 'c6', sub: 'big conversations with nothing in over a year' });
      h += '</div>';
    }

    if (silent.length && year == null) {
      h += '<section class="card reveal" style="margin-top:16px"><div class="card-h"><h3>Friends you have never messaged</h3><span class="sub">on your friends list, but no direct messages from you in this package</span></div><div class="chips">' +
        silent.slice(0, 200).map(function (r) { return '<span class="chip">' + esc(r.display || r.username || 'Unknown') + (r.username && r.username !== r.display ? ' <small>@' + esc(r.username) + '</small>' : '') + '</span>'; }).join('') + '</div></section>';
    }

    return {
      title: 'People', html: h,
      mount: function (root) {
        const listEl = root.querySelector('#plList');
        let limit = 150;
        function draw() {
          const q = st.q.trim().toLowerCase();
          let list = rows.filter(function (x) {
            if (st.kind !== 'all' && x.ch.kind !== st.kind) return false;
            if (q && x.ch.name.toLowerCase().indexOf(q) < 0 && (x.ch.username || '').toLowerCase().indexOf(q) < 0) return false;
            return true;
          });
          if (st.sort === 'recent') list.sort(function (a, b) { return b.ch.last - a.ch.last; });
          else if (st.sort === 'first') list.sort(function (a, b) { return a.ch.first - b.ch.first; });
          else if (st.sort === 'voice') list = list.filter(function (x) { return x.voice > 0; }).sort(function (a, b) { return b.voice - a.voice; });
          else if (st.sort === 'name') list.sort(function (a, b) { return a.ch.name.localeCompare(b.ch.name); });
          const byVoice = st.sort === 'voice';
          const items = list.slice(0, limit).map(function (x) {
            const i = UI.chInfo(x.ch);
            const range = U.date(x.ch.first) + ' → ' + U.date(x.ch.last);
            return {
              label: i.title, href: i.href, av: i.av,
              sub: (x.ch.kind === 'group' ? 'Group · ' : (x.ch.username && x.ch.username !== x.ch.name ? '@' + x.ch.username + ' · ' : '')) + range + (x.voice && !byVoice ? ' · ' + U.dur(x.voice) + ' in calls' : ''),
              value: byVoice ? x.voice : x.n,
              display: byVoice ? U.dur(x.voice) : U.num(x.n),
              sub2: byVoice ? U.num(x.n) + ' msgs' : U.pctStr(x.n, dmTotal),
              color: byVoice ? 'var(--s3)' : ''
            };
          });
          let html = UI.rank(items, { empty: byVoice ? 'No calls found' + (data.activity ? '' : ' (this needs the Activity part of the package)') + '.' : 'Nobody matches that filter.' });
          if (list.length > limit) html += '<div style="text-align:center;margin-top:12px"><button type="button" class="btn ghost small" id="plMore">Show all ' + U.num(list.length) + '</button></div>';
          listEl.innerHTML = html;
          const more = listEl.querySelector('#plMore');
          if (more) more.addEventListener('click', function () { limit = Infinity; draw(); });
        }
        draw();
        root.querySelector('#plQ').addEventListener('input', U.debounce(function (e) { st.q = e.target.value; draw(); }, 120));
        root.querySelector('#plSort').addEventListener('change', function (e) { st.sort = e.target.value; draw(); });
        root.querySelector('#plKind').addEventListener('click', function (e) {
          const b = e.target.closest('button[data-k]');
          if (!b) return;
          st.kind = b.getAttribute('data-k');
          root.querySelectorAll('#plKind button').forEach(function (x) { x.classList.toggle('on', x === b); });
          draw();
        });
      }
    };
  };

  /* =========================================== shared body for person/server */
  function detailBody(S, o) {
    const year = DR.state.year;
    const d = ST.derive(S);
    const words = ST.top(S, 'wordsMap', 24);
    const emojis = ST.top(S, 'emojis', 14);
    const custom = ST.top(S, 'custom', 6);
    let h = '';
    h += UI.card('Messages over time', '<div class="chart" id="dtChart"></div>', { cls: 'c8', sub: year == null ? 'per month' : 'per month in ' + year });

    let yt = '<table class="table"><thead><tr><th>Year</th><th class="r">Messages</th><th class="r">Rank</th></tr></thead><tbody>';
    o.yearRows.forEach(function (r) {
      yt += '<tr><td>' + r.year + '</td><td class="r">' + U.num(r.n) + '</td><td class="r">' + (r.rank ? '<span class="badge' + (r.rank <= 3 ? ' blue' : '') + '">#' + r.rank + '</span>' : '—') + '</td></tr>';
    });
    yt += '</tbody></table>';
    h += UI.card('Year by year', '<div class="tablewrap" style="max-height:260px;overflow:auto">' + yt + '</div>', { cls: 'c4', sub: o.rankNote });

    h += UI.card('By hour of day', '<div class="chart short" id="dtHours"></div>', { cls: 'c6' });
    h += UI.card('By day of week', '<div class="chart short" id="dtDows"></div>', { cls: 'c6' });

    if (words.length) {
      h += UI.card('Words you use here', '<div class="chips">' + words.map(function (w) {
        return '<a class="chip" href="' + esc(VH.searchHref({ q: w[0], where: o.where })) + '">' + esc(w[0]) + ' <small>' + U.compact(w[1]) + '</small></a>';
      }).join('') + '</div>', { cls: 'c6', sub: 'click one to see the messages' });
    }
    if (emojis.length || custom.length) {
      let g = '<div class="emoji-grid">';
      emojis.forEach(function (e) { g += '<div data-tip="' + esc(U.num(e[1]) + ' times') + '"><span>' + esc(e[0]) + '</span><small>' + U.compact(e[1]) + '</small></div>'; });
      g += '</div>';
      if (custom.length) g += '<div class="chips" style="margin-top:12px">' + custom.map(function (c) { return '<span class="chip"><span class="cemoji">:' + esc(c[0]) + ':</span> <small>' + U.compact(c[1]) + '</small></span>'; }).join('') + '</div>';
      h += UI.card('Emoji you use here', g, { cls: 'c6' });
    }

    if (o.extra) h += o.extra;
    const p = VH.persona(d);
    if (o.lately) h += UI.fact({ icon: 'activity', k: 'Lately', v: esc(o.lately.v), s: esc(o.lately.s), cls: 'c12' });
    h += UI.fact({ icon: 'trophy', k: 'Busiest day', v: esc(U.dayStr(d.busiestDay.day, true)), s: U.num(d.busiestDay.n) + ' messages', href: VH.searchHref({ from: VH.dayIso(d.busiestDay.day), to: VH.dayIso(d.busiestDay.day), where: o.where }) });
    if (d.busiestHour) h += UI.fact({ icon: 'zap', k: 'Busiest single hour', v: U.num(d.busiestHour.n) + ' messages', s: esc(VH.hourKeyStr(d.busiestHour.key)), href: VH.dayHref(Math.floor(d.busiestHour.key / 24), d.busiestHour.key % 24) });
    h += UI.fact({ emoji: p.emoji, k: 'Rhythm', v: esc(p.name), s: 'peaks around ' + esc(U.hourStr(d.peakHour)) + ', mostly on ' + U.DOWS_LONG[d.peakDow] + 's' });
    h += UI.fact({ icon: 'flame', k: 'Longest streak', v: U.plural(d.streak.len, 'day') + ' in a row', s: esc(U.dayStr(d.streak.start)) + ' → ' + esc(U.dayStr(d.streak.end)) });
    if (S.marathon) h += UI.fact({ icon: 'message', k: 'Longest sitting', v: esc(U.dur(S.marathon.d)) + ' non-stop', s: U.num(S.marathon.n) + ' messages on ' + esc(U.date(S.marathon.s)) + (o.multi ? ' in ' + esc(UI.chInfo(S.marathon.ch).title) : ''), href: '#/c/' + encodeURIComponent(S.marathon.ch.id) + '?at=' + VH.lowerBound(S.marathon.ch.msgs, S.marathon.s) });
    if (d.longestBreak) h += UI.fact({ icon: 'moon', k: 'Longest silence', v: U.plural(d.longestBreak.len, 'day'), s: esc(U.dayStr(d.longestBreak.from)) + ' → ' + esc(U.dayStr(d.longestBreak.to)) });

    if (S.firstMsg) {
      const F = S.firstMsg;
      h += UI.card(year == null ? 'The first thing you said' : 'Your first message of ' + year,
        '<div class="quote">' + UI.msgBody(F.m) + '</div><div class="quote-meta">' + esc(U.dateTime(F.m.t)) + (o.multi ? ' · ' + esc(UI.chFull(F.ch)) : '') + ' · <a href="#/c/' + encodeURIComponent(F.ch.id) + '?at=' + F.ch.msgs.indexOf(F.m) + '">open →</a></div>', { cls: 'c6' });
    }
    if (S.longest && S.longestLen > 0) {
      const L = S.longest;
      h += UI.card('Your longest message', '<div class="quote">' + UI.msgBody(L.m) + '</div><div class="quote-meta">' + U.num(L.m.c.length) + ' characters · ' + esc(U.dateTime(L.m.t)) + (o.multi ? ' · ' + esc(UI.chFull(L.ch)) : '') + ' · <a href="#/c/' + encodeURIComponent(L.ch.id) + '?at=' + L.ch.msgs.indexOf(L.m) + '">open →</a></div>', { cls: 'c6' });
    }
    return h;
  }
  function detailMount(root, S) {
    const year = DR.state.year;
    const d = ST.derive(S);
    const order = [1, 2, 3, 4, 5, 6, 0];
    const hrs = [];
    for (let i = 0; i < 24; i++) hrs.push(U.hourStr(i));
    VH.drawSeries(root.querySelector('#dtChart'), VH.series(S.byMonth, year), year, { unit: 'messages', label: 'Messages per month' });
    C.bars(root.querySelector('#dtHours'), hrs, d.hours, { unit: 'messages', maxTicks: 8, label: 'Messages by hour of day' });
    C.bars(root.querySelector('#dtDows'), order.map(function (i) { return U.DOWS[i]; }), order.map(function (i) { return d.dows[i]; }), { unit: 'messages', titles: order.map(function (i) { return U.DOWS_LONG[i]; }), label: 'Messages by day of week' });
  }
  function emptyYear(what) {
    return '<div class="card reveal">' + UI.empty('🫥', 'Nothing from ' + DR.state.year, 'You did not send any messages ' + what + ' that year.') +
      '<div style="text-align:center;margin-top:-18px;padding-bottom:20px"><button type="button" class="btn small" id="allTimeBtn">Show all time</button></div></div>';
  }
  function bindAllTime(root) {
    const b = root.querySelector('#allTimeBtn');
    if (b) b.addEventListener('click', function () { DR.setYear(null); });
  }

  /* ===================================================== conversation detail */
  const PAGE = 100;
  V.c = async function (r) {
    const data = DR.data, year = DR.state.year;
    const ch = data.chById.get(r.arg);
    if (!ch) return notFound('That conversation');
    const S = await ST.scopeOf('c:' + ch.id, [ch], year);
    const G = ST.scope(data, year);
    const info = UI.chInfo(ch);
    const isGuild = ch.kind === 'guild';
    const kinds = isGuild ? ['guild'] : [ch.kind];
    const peers = VH.channelsIn(G, kinds);
    const rank = peers.findIndex(function (x) { return x.ch === ch; }) + 1;
    const kindTotal = G.byKind[ch.kind];
    const v = ST.voice(data, year);
    const vSecs = v.byChannel.get(ch.id) || 0;
    const vSessions = v.sessions.filter(function (s) { return s.ch === ch.id; });
    const rel = ch.peerId ? data.relationships.find(function (x) { return x.id === ch.peerId; }) : null;
    const note = ch.peerId && typeof data.notes[ch.peerId] === 'string' ? data.notes[ch.peerId] : '';
    const nounPlural = ch.kind === 'dm' ? 'people' : ch.kind === 'group' ? 'group chats' : 'channels';
    let callSeries = null;

    let h = '<a class="back" href="' + (isGuild ? '#/s/' + encodeURIComponent(ch.guildId) : '#/people') + '">' + UI.icon('back') + (isGuild ? esc(ch.guildName) : 'People') + '</a>';
    h += '<div class="dhead reveal">' + UI.avatar(info.av.name, info.av.key, 'lg' + (info.av.sq ? ' sq' : '')) + '<div><h2>' + esc(info.title) + '</h2><div class="meta">';
    if (ch.kind === 'dm') {
      if (ch.username && ch.username !== ch.name) h += '<span>@' + esc(ch.username) + '</span>';
      if (rel && rel.type === 'friend') h += '<span class="badge blue">Friend</span>';
      if (rel && rel.type === 'blocked') h += '<span class="badge">Blocked</span>';
      if (ch.deleted) h += '<span class="badge">Deleted account</span>';
      else if (!rel) h += '<span class="badge">Not on your friends list</span>';
      if (ch.peerId) h += '<span class="dim">ID ' + esc(ch.peerId) + '</span>';
    } else if (ch.kind === 'group') {
      h += '<span class="badge blue">Group chat</span>';
      if (ch.members.length) h += '<span>' + (ch.members.length + 1) + ' people</span>';
    } else {
      h += '<span class="badge blue">' + (ch.isThread ? 'Thread' : 'Channel') + '</span><a href="#/s/' + encodeURIComponent(ch.guildId) + '">in ' + esc(ch.guildName) + '</a>';
    }
    if (ch.created) h += '<span class="dim">opened ' + esc(U.date(ch.created)) + '</span>';
    h += '</div></div></div>';
    if (note) h += '<div class="card reveal" style="margin-bottom:16px"><div class="card-h"><h3>Your note about them</h3></div><div class="quote">' + esc(note) + '</div></div>';
    if (ch.kind === 'group' && ch.members.length) {
      h += '<div class="chips reveal" style="margin-bottom:16px">' + ch.members.map(function (id) {
        const nm = data.nameOf(id);
        const dm = data.channels.find(function (c) { return c.kind === 'dm' && c.peerId === id; });
        return dm ? '<a class="chip" href="#/c/' + encodeURIComponent(dm.id) + '">' + esc(nm || dm.name) + '</a>' : '<span class="chip">' + esc(nm || 'user …' + id.slice(-4)) + '</span>';
      }).join('') + '</div>';
    }

    if (!S.n) {
      h += emptyYear('here');
    } else {
      const d = ST.derive(S);
      h += '<div class="grid">';
      h += UI.tile({ icon: 'message', label: 'Messages you sent', value: UI.cu(S.n), sub: (rank ? '#' + rank + ' of ' + U.num(peers.length) + ' ' + nounPlural : '') + ' · ' + U.pctStr(S.n, kindTotal) + ' of that total', cls: 'c4' });
      h += UI.tile({ icon: 'calendar', label: 'First message', value: esc(U.date(ch.first)), sub: esc(U.span(ch.first, Date.now() / 1000)) + ' ago', cls: 'c4' });
      h += UI.tile({ icon: 'clock', label: 'Latest message', value: esc(U.date(ch.last)), sub: 'spanning ' + esc(U.span(ch.first, ch.last)), cls: 'c4' });
      h += UI.tile({ icon: 'flame', label: 'Active days', value: UI.cu(d.activeDays), sub: U.dec(d.perActiveDay, 1) + ' messages on an active day', cls: 'c4' });
      h += UI.tile({ icon: 'type', label: 'Words per message', value: UI.cu(d.avgWords, 'dec'), sub: U.num(S.words) + ' words in total', cls: 'c4' });
      h += UI.tile({
        icon: 'phone', label: isGuild ? 'Time in voice here' : 'Time in calls', value: vSecs ? UI.cu(vSecs, 'hours') : '—',
        sub: vSecs ? U.plural(vSessions.length, 'call') + ', longest ' + esc(U.dur(Math.max.apply(null, vSessions.map(function (s) { return s.d; })))) : (data.activity ? 'no calls logged' : 'needs the Activity part of the package'), cls: 'c4'
      });

      const yearRows = Array.from(ch.byYear.keys()).sort(function (a, b) { return b - a; }).map(function (y) {
        const list = VH.channelsIn(data.S.years.get(y), kinds);
        return { year: y, n: ch.byYear.get(y), rank: list.findIndex(function (x) { return x.ch === ch; }) + 1 };
      });
      let lately = null;
      if (year == null) {
        const ref = data.S.all.last, D90 = 90 * 86400, m = ch.msgs;
        const b = lowerBound(m, ref - D90), a = lowerBound(m, ref - 2 * D90);
        const recent = m.length - b, prior = b - a;
        if (ch.last < ref - 2 * D90) lately = { v: 'Quiet for ' + U.span(ch.last, ref), s: 'nothing since ' + U.date(ch.last) };
        else if (!prior) lately = { v: recent + (recent === 1 ? ' message' : ' messages') + ' in 90 days', s: 'after a quiet spell before that' };
        else {
          const chg = (recent - prior) / prior;
          lately = { v: (chg >= 0 ? 'Up ' : 'Down ') + Math.abs(Math.round(chg * 100)) + '%', s: U.num(recent) + ' messages in the last 90 days, ' + U.num(prior) + ' in the 90 before' };
        }
      }
      let extra = '';
      if (vSessions.length) {
        const byLen = vSessions.slice().sort(function (p, q) { return q.d - p.d; }).slice(0, 8);
        let ct = '<table class="table"><thead><tr><th>#</th><th>Started</th><th class="r">Length</th></tr></thead><tbody>';
        byLen.forEach(function (s2, i) { ct += '<tr><td class="dim">' + (i + 1) + '</td><td><a href="' + VH.dayHref(U.dayNumOfTs(s2.s)) + '">' + esc(U.dateTime(s2.s)) + '</a></td><td class="r"><b>' + esc(U.dur(s2.d)) + '</b></td></tr>'; });
        ct += '</tbody></table>';
        const vm = new Map();
        vSessions.forEach(function (s2) { const dt = new Date(s2.s * 1000); U.inc(vm, dt.getFullYear() * 12 + dt.getMonth(), s2.d); });
        extra += UI.card(isGuild ? 'Hours in voice here' : 'Hours on call', '<div class="chart short" id="dtCalls"></div>', { cls: 'c6', sub: 'per month · ' + U.plural(vSessions.length, 'call') + ' between ' + esc(U.date(vSessions[0].s)) + ' and ' + esc(U.date(vSessions[vSessions.length - 1].s)) });
        extra += UI.card('Longest calls', '<div class="tablewrap">' + ct + '</div>', { cls: 'c6', sub: 'average ' + esc(U.dur(vSecs / vSessions.length)), right: '<a class="btn ghost small" href="#/voice?ch=' + encodeURIComponent(ch.id) + '">Every call</a>' });
        callSeries = VH.series(vm, year);
        callSeries.values = callSeries.values.map(function (x) { return Math.round(x / 360) / 10; });
      }
      h += detailBody(S, { yearRows: yearRows, rankNote: 'rank among ' + nounPlural, where: 'c:' + ch.id, multi: false, lately: lately, extra: extra });
      h += '</div>';
    }

    // message browser (always all time)
    h += '<section class="card reveal" style="margin-top:16px" id="browser"><div class="card-h"><h3>Messages you sent here</h3><span class="sub" id="mbRange"></span></div>' +
      '<div class="toolbar">' +
      '<button type="button" class="btn small" id="mbFirst">⏮ First</button><button type="button" class="btn small" id="mbPrev">◀ Older</button>' +
      '<button type="button" class="btn small" id="mbNext">Newer ▶</button><button type="button" class="btn small" id="mbLast">Latest ⏭</button>' +
      '<label class="row muted" style="gap:6px">Jump to <input type="date" class="input" id="mbDate" style="padding:6px 10px"></label>' +
      '<span class="spacer"></span>' +
      '<form id="mbSearch" class="row"><input class="input" type="search" id="mbQ" placeholder="Search in this conversation…" aria-label="Search in this conversation"></form>' +
      '</div><div class="msgs" id="mbList"></div></section>';

    return {
      title: info.title, html: h, nav: isGuild ? 'servers' : 'people',
      mount: function (root) {
        bindAllTime(root);
        if (S.n) detailMount(root, S);
        if (callSeries && root.querySelector('#dtCalls')) {
          VH.drawSeries(root.querySelector('#dtCalls'), callSeries, year, { unit: 'hours', fmt: function (x) { return U.dec(x, 1); }, axisFmt: function (x) { return U.dec(x, 1); }, color: C.COLORS.s3, label: 'Hours on call per month' });
        }
        const msgs = ch.msgs;
        const listEl = root.querySelector('#mbList');
        const rangeEl = root.querySelector('#mbRange');
        const at = r.query.at != null && r.query.at !== '' ? Math.max(0, Math.min(msgs.length - 1, parseInt(r.query.at, 10) || 0)) : -1;
        let pos;
        if (at >= 0) pos = Math.max(0, at - 30);
        else if (year != null) pos = Math.min(lowerBound(msgs, Math.floor(new Date(year, 0, 1).getTime() / 1000)), Math.max(0, msgs.length - PAGE));
        else pos = Math.max(0, msgs.length - PAGE);

        function draw(scroll) {
          const end = Math.min(msgs.length, pos + PAGE);
          let html = '';
          let lastDay = -1;
          for (let i = pos; i < end; i++) {
            const m = msgs[i];
            const day = U.dayNumOfTs(m.t);
            if (day !== lastDay) { html += '<div class="daysep">' + esc(U.dayStr(day, true)) + '</div>'; lastDay = day; }
            html += '<div class="msg' + (i === at ? ' focus' : '') + '" id="m-' + i + '"><time>' + esc(U.time(m.t)) + '</time><div class="body">' + UI.msgBody(m) + '</div></div>';
          }
          listEl.innerHTML = html || '<div class="empty"><p>No messages.</p></div>';
          rangeEl.textContent = msgs.length ? U.num(pos + 1) + '–' + U.num(end) + ' of ' + U.num(msgs.length) + ' · oldest first' : '';
          root.querySelector('#mbFirst').disabled = root.querySelector('#mbPrev').disabled = pos <= 0;
          root.querySelector('#mbNext').disabled = root.querySelector('#mbLast').disabled = end >= msgs.length;
          if (scroll) {
            const target = scroll === 'focus' ? root.querySelector('#m-' + at) : root.querySelector('#browser');
            if (target) target.scrollIntoView({ block: scroll === 'focus' ? 'center' : 'start' });
          }
        }
        draw(at >= 0 ? 'focus' : null);
        root.querySelector('#mbFirst').addEventListener('click', function () { pos = 0; draw('top'); });
        root.querySelector('#mbPrev').addEventListener('click', function () { pos = Math.max(0, pos - PAGE); draw('top'); });
        root.querySelector('#mbNext').addEventListener('click', function () { pos = Math.min(Math.max(0, msgs.length - 1), pos + PAGE); draw('top'); });
        root.querySelector('#mbLast').addEventListener('click', function () { pos = Math.max(0, msgs.length - PAGE); draw('top'); });
        root.querySelector('#mbDate').addEventListener('change', function (e) {
          const t = isoToLocalSec(e.target.value);
          if (!t) return;
          pos = Math.min(lowerBound(msgs, t), Math.max(0, msgs.length - 1));
          draw('top');
        });
        root.querySelector('#mbSearch').addEventListener('submit', function (e) {
          e.preventDefault();
          location.hash = VH.searchHref({ q: root.querySelector('#mbQ').value.trim(), where: 'c:' + ch.id });
        });
      }
    };
  };

  /* ================================================================= servers */
  V.servers = function () {
    const data = DR.data, year = DR.state.year;
    const S = ST.scope(data, year);
    if (!S.n) return VH.noData('Servers');
    const v = ST.voice(data, year);
    const guilds = VH.guildsIn(S);
    const chans = VH.channelsIn(S, ['guild']);
    const lurk = Object.keys(data.serverIndex).filter(function (id) { return !data.guilds.has(id) && typeof data.serverIndex[id] === 'string'; }).map(function (id) { return data.serverIndex[id]; });

    let h = '<div class="grid">';
    h += UI.tile({ icon: 'server', label: 'Servers you talked in', value: UI.cu(guilds.length), sub: esc(VH.scopeWord()) });
    h += UI.tile({ icon: 'hash', label: 'Channels you posted in', value: UI.cu(chans.length), sub: guilds.length ? U.dec(chans.length / guilds.length, 1) + ' per server' : '' });
    h += UI.tile({ icon: 'message', label: 'Messages in servers', value: UI.cu(S.byKind.guild, 'compact'), sub: U.pctStr(S.byKind.guild, S.n) + ' of everything you sent' });
    h += UI.tile({ icon: 'mic', label: 'Time in server voice', value: v.guildTotal ? UI.cu(v.guildTotal, 'hours') : '—', sub: v.guildTotal ? 'across ' + U.plural(v.byGuild.size, 'server') : (data.activity ? 'none logged' : 'needs the Activity part of the package') });
    h += UI.card('Servers', UI.rank(guilds.map(function (x) {
      const it = VH.guildItem(x, S.byKind.guild);
      const vs = v.byGuild.get(x.g.id);
      it.sub = U.plural(x.chans, 'channel') + ' · ' + U.date(x.g.first) + ' → ' + U.date(x.g.last) + (vs ? ' · ' + U.dur(vs) + ' in voice' : '');
      return it;
    }), { empty: 'No server messages in this period.' }), { cls: 'c7', sub: 'by messages you sent' });
    h += UI.card('Top channels', UI.rank(chans.slice(0, 15).map(function (x) { return VH.chItem(x.ch, x.n, S.byKind.guild); }), { empty: 'No server messages in this period.' }), { cls: 'c5', sub: 'across all servers' });
    if (lurk.length && year == null) {
      h += UI.card('Servers where you only lurk', '<div class="chips">' + lurk.slice(0, 300).map(function (n) { return '<span class="chip">' + esc(n) + '</span>'; }).join('') + '</div>', { cls: 'c12', sub: U.plural(lurk.length, 'server') + ' you are in without ever sending a message' });
    }
    h += '</div>';
    return { title: 'Servers', html: h };
  };

  V.s = async function (r) {
    const data = DR.data, year = DR.state.year;
    const G = data.guilds.get(r.arg);
    if (!G) return notFound('That server');
    const S = await ST.scopeOf('g:' + G.id, G.channels, year);
    const scope = ST.scope(data, year);
    const all = VH.guildsIn(scope);
    const rank = all.findIndex(function (x) { return x.g === G; }) + 1;
    const v = ST.voice(data, year);
    const vSecs = v.byGuild.get(G.id) || 0;
    const chans = VH.channelsIn(S, ['guild']);

    let h = '<a class="back" href="#/servers">' + UI.icon('back') + 'Servers</a>';
    h += '<div class="dhead reveal">' + UI.avatar(G.name, G.id, 'lg sq') + '<div><h2>' + esc(G.name) + '</h2><div class="meta"><span class="badge blue">Server</span>' +
      (data.serverIndex[G.id] ? '<span>still a member</span>' : '<span class="dim">not in your current server list</span>') +
      (/^\d+$/.test(G.id) ? '<span class="dim">ID ' + esc(G.id) + '</span>' : '') + '</div></div></div>';
    if (!S.n) {
      h += emptyYear('in this server');
    } else {
      const d = ST.derive(S);
      h += '<div class="grid">';
      h += UI.tile({ icon: 'message', label: 'Messages you sent', value: UI.cu(S.n), sub: (rank ? '#' + rank + ' of ' + U.num(all.length) + ' servers · ' : '') + U.pctStr(S.n, scope.byKind.guild) + ' of server messages', cls: 'c4' });
      h += UI.tile({ icon: 'hash', label: 'Channels you posted in', value: UI.cu(chans.length), sub: chans.length ? 'mostly #' + esc(chans[0].ch.name) : '', cls: 'c4' });
      h += UI.tile({ icon: 'calendar', label: 'First message', value: esc(U.date(G.first)), sub: 'latest ' + esc(U.date(G.last)), cls: 'c4' });
      h += UI.tile({ icon: 'flame', label: 'Active days', value: UI.cu(d.activeDays), sub: U.dec(d.perActiveDay, 1) + ' messages on an active day', cls: 'c4' });
      h += UI.tile({ icon: 'type', label: 'Words per message', value: UI.cu(d.avgWords, 'dec'), sub: U.num(S.words) + ' words in total', cls: 'c4' });
      h += UI.tile({ icon: 'mic', label: 'Time in voice', value: vSecs ? UI.cu(vSecs, 'hours') : '—', sub: vSecs ? 'in this server’s voice channels' : (data.activity ? 'none logged' : 'needs the Activity part of the package'), cls: 'c4' });
      h += UI.card('Channels', UI.rank(chans.map(function (x) { return { label: '#' + x.ch.name, sub: U.date(x.ch.first) + ' → ' + U.date(x.ch.last), value: x.n, href: '#/c/' + encodeURIComponent(x.ch.id), sub2: U.pctStr(x.n, S.n) }; })), { cls: 'c12', sub: 'click a channel to read what you sent' });
      const byYear = d.byYear;
      const yearRows = Array.from(byYear.keys()).sort(function (a, b) { return b - a; }).map(function (y) {
        const list = year == null ? VH.guildsIn(data.S.years.get(y)) : all;
        return { year: y, n: byYear.get(y), rank: list.findIndex(function (x) { return x.g === G; }) + 1 };
      });
      h += detailBody(S, { yearRows: yearRows, rankNote: 'rank among servers', where: 'g:' + G.id, multi: true });
      h += '</div>';
    }
    return {
      title: G.name, html: h, nav: 'servers',
      mount: function (root) { bindAllTime(root); if (S.n) detailMount(root, S); }
    };
  };

  /* ================================================================== search */
  function parseTerms(q) {
    const m = String(q || '').match(/"[^"]+"|\S+/g) || [];
    return m.map(function (t) { return t.replace(/^"|"$/g, '').toLowerCase(); }).filter(Boolean);
  }

  V.search = function (r) {
    const data = DR.data;
    const P = {
      q: (r.query.q || '').trim(), where: r.query.where || 'all', from: r.query.from || '', to: r.query.to || '',
      link: r.query.link === '1', file: r.query.file === '1', sort: r.query.sort === 'old' ? 'old' : 'new'
    };
    const terms = parseTerms(P.q);
    let specific = '';
    if (P.where.indexOf('c:') === 0) { const ch = data.chById.get(P.where.slice(2)); if (ch) specific = UI.chFull(ch); else P.where = 'all'; }
    else if (P.where.indexOf('g:') === 0) { const g = data.guilds.get(P.where.slice(2)); if (g) specific = g.name + ' (server)'; else P.where = 'all'; }
    else if (['all', 'dm', 'group', 'guild'].indexOf(P.where) < 0) P.where = 'all';

    const opts = [['all', 'Everywhere'], ['dm', 'Direct messages'], ['group', 'Group chats'], ['guild', 'Servers']];
    let sel = opts.map(function (o) { return '<option value="' + o[0] + '"' + (P.where === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
    if (specific) sel += '<option value="' + esc(P.where) + '" selected>Only: ' + esc(specific) + '</option>';
    sel += '<optgroup label="A specific conversation">' + data.channels.slice(0, 60).filter(function (c) { return 'c:' + c.id !== P.where; }).map(function (c) {
      return '<option value="c:' + esc(c.id) + '">' + esc(UI.chFull(c)) + '</option>';
    }).join('') + '</optgroup>';

    let h = '<section class="card reveal"><form id="sForm">' +
      '<div class="toolbar" style="margin-bottom:10px"><input id="sQ" class="input" type="search" style="font-size:16px;padding:12px 14px" placeholder="Search every message you have sent… (use &quot;quotes&quot; for an exact phrase)" value="' + esc(P.q) + '" aria-label="Search messages" autocomplete="off">' +
      '<button class="btn primary" type="submit">Search</button></div>' +
      '<div class="toolbar" style="margin-bottom:0">' +
      '<select id="sWhere" class="select" aria-label="Where to search" style="max-width:260px">' + sel + '</select>' +
      '<label class="row muted" style="gap:6px">From <input id="sFrom" type="date" class="input" style="padding:6px 10px" value="' + esc(P.from) + '"></label>' +
      '<label class="row muted" style="gap:6px">To <input id="sTo" type="date" class="input" style="padding:6px 10px" value="' + esc(P.to) + '"></label>' +
      '<label class="check"><input id="sLink" type="checkbox"' + (P.link ? ' checked' : '') + '> has a link</label>' +
      '<label class="check"><input id="sFile" type="checkbox"' + (P.file ? ' checked' : '') + '> has a file</label>' +
      '<span class="spacer"></span>' +
      '<select id="sSort" class="select" aria-label="Sort order"><option value="new"' + (P.sort === 'new' ? ' selected' : '') + '>Newest first</option><option value="old"' + (P.sort === 'old' ? ' selected' : '') + '>Oldest first</option></select>' +
      '</div></form></section><div id="sOut" style="margin-top:16px"></div>';

    let alive = true;
    return {
      title: 'Search', html: h, hideScope: true,
      unmount: function () { alive = false; },
      mount: function (root) {
        const out = root.querySelector('#sOut');
        function go() {
          location.hash = VH.searchHref({
            q: root.querySelector('#sQ').value.trim(), where: root.querySelector('#sWhere').value === 'all' ? '' : root.querySelector('#sWhere').value,
            from: root.querySelector('#sFrom').value, to: root.querySelector('#sTo').value,
            link: root.querySelector('#sLink').checked ? '1' : '', file: root.querySelector('#sFile').checked ? '1' : '',
            sort: root.querySelector('#sSort').value === 'old' ? 'old' : ''
          });
        }
        root.querySelector('#sForm').addEventListener('submit', function (e) { e.preventDefault(); go(); });
        ['#sWhere', '#sFrom', '#sTo', '#sLink', '#sFile', '#sSort'].forEach(function (id) { root.querySelector(id).addEventListener('change', go); });
        const qEl = root.querySelector('#sQ');
        if (!P.q && !P.from && !P.to && !P.link && !P.file && P.where === 'all') {
          qEl.focus();
          const tw = ST.top(data.S.all, 'wordsMap', 18);
          out.innerHTML = '<div class="card reveal">' + UI.empty('🔎', 'Search ' + U.num(data.totalMessages) + ' messages', 'Type a word or a phrase to see every time you said it, how that changed over the years, and who you said it to. You can also leave the box empty and just pick dates or filters.') +
            (tw.length ? '<div class="chips" style="justify-content:center;padding-bottom:26px">' + tw.map(function (w) { return '<a class="chip" href="' + esc(VH.searchHref({ q: w[0] })) + '">' + esc(w[0]) + '</a>'; }).join('') + '</div>' : '') + '</div>';
          return;
        }
        out.innerHTML = '<div class="skeleton"></div>';
        run();

        async function run() {
          let chans = data.channels;
          if (P.where.indexOf('c:') === 0) chans = [data.chById.get(P.where.slice(2))];
          else if (P.where.indexOf('g:') === 0) chans = data.guilds.get(P.where.slice(2)).channels;
          else if (P.where !== 'all') chans = chans.filter(function (c) { return c.kind === P.where; });
          const fromT = P.from ? isoToLocalSec(P.from) : 0;
          const toT = P.to ? isoToLocalSec(P.to, 1) : 0;
          const hitCh = [], hitIdx = [];
          const byMonth = new Map(), byCh = new Map();
          let last = U.now();
          for (let c = 0; c < chans.length; c++) {
            const ch = chans[c];
            const msgs = ch.msgs;
            const lo = fromT ? lowerBound(msgs, fromT) : 0;
            const hi = toT ? lowerBound(msgs, toT) : msgs.length;
            let n = 0;
            for (let i = lo; i < hi; i++) {
              const m = msgs[i];
              if (P.file && !m.a) continue;
              if (P.link && m.c.indexOf('http') < 0) continue;
              if (terms.length) {
                const lc = m.c.toLowerCase();
                let ok = true;
                for (let k = 0; k < terms.length; k++) if (lc.indexOf(terms[k]) < 0) { ok = false; break; }
                if (!ok) continue;
              }
              hitCh.push(ch);
              hitIdx.push(i);
              n++;
              const dt = new Date(m.t * 1000);
              U.inc(byMonth, dt.getFullYear() * 12 + dt.getMonth());
              if ((i & 2047) === 0 && U.now() - last > 30) { await U.tick(); last = U.now(); if (!alive) return; }
            }
            if (n) byCh.set(ch.id, n);
            if (U.now() - last > 30) { await U.tick(); last = U.now(); if (!alive) return; }
          }
          if (!alive) return;
          const order = hitCh.map(function (_, i) { return i; });
          const dir = P.sort === 'old' ? 1 : -1;
          order.sort(function (a, b) { return dir * (hitCh[a].msgs[hitIdx[a]].t - hitCh[b].msgs[hitIdx[b]].t); });
          render(order, hitCh, hitIdx, byMonth, byCh);
        }

        function render(order, hitCh, hitIdx, byMonth, byCh) {
          const total = order.length;
          if (!total) {
            out.innerHTML = '<div class="card reveal">' + UI.empty('🤷', 'No matches', 'Nothing you sent matches that. Remember the package only holds your own messages, not what other people wrote.') + '</div>';
            return;
          }
          const re = UI.hlRegex(terms);
          const msgAt = function (k) { return hitCh[k].msgs[hitIdx[k]]; };
          let firstK = order[0], lastK = order[0];
          order.forEach(function (k) { if (msgAt(k).t < msgAt(firstK).t) firstK = k; if (msgAt(k).t > msgAt(lastK).t) lastK = k; });
          const peak = U.top(byMonth, 1)[0];
          const series = ST.monthSeries(byMonth);
          const topCh = U.top(byCh, 8);
          let h2 = '<div class="grid">';
          h2 += UI.tile({ icon: 'search', label: terms.length ? 'Messages matching' : 'Messages found', value: UI.cu(total), sub: 'in ' + U.plural(byCh.size, 'conversation') });
          h2 += UI.tile({ icon: 'calendar', label: 'First time', value: esc(U.date(msgAt(firstK).t)), sub: esc(UI.chFull(hitCh[firstK])), href: '#/c/' + encodeURIComponent(hitCh[firstK].id) + '?at=' + hitIdx[firstK] });
          h2 += UI.tile({ icon: 'clock', label: 'Most recent', value: esc(U.date(msgAt(lastK).t)), sub: esc(UI.chFull(hitCh[lastK])), href: '#/c/' + encodeURIComponent(hitCh[lastK].id) + '?at=' + hitIdx[lastK] });
          h2 += UI.tile({ icon: 'trophy', label: 'Peak month', value: esc(U.monthStr(peak[0])), sub: U.num(peak[1]) + ' matches' });
          if (series.values.length > 1) h2 += UI.card('Over time', '<div class="chart short" id="sChart"></div>', { cls: 'c7', sub: 'matches per month' });
          h2 += UI.card('Where', UI.rank(topCh.map(function (x) {
            const ch = data.chById.get(x[0]);
            const it = VH.chItem(ch, x[1], total);
            it.href = VH.searchHref({ q: P.q, where: 'c:' + ch.id, from: P.from, to: P.to, link: P.link ? '1' : '', file: P.file ? '1' : '' });
            return it;
          })), { cls: series.values.length > 1 ? 'c5' : 'c12', sub: 'click to narrow down' });
          h2 += '</div><section class="card reveal" style="margin-top:16px"><div class="card-h"><h3>Messages</h3><span class="sub" id="sCount"></span></div><div id="sRes"></div><div id="sMore" style="text-align:center;margin-top:10px"></div></section>';
          out.innerHTML = h2;
          UI.afterRender(out);
          if (series.values.length > 1) {
            const opt = { unit: 'matches', color: C.COLORS.s2, label: 'Matches per month', titles: series.months.map(function (m) { return U.monthStr(m, true); }) };
            if (series.values.length <= 2) C.bars(out.querySelector('#sChart'), series.labels, series.values, opt);
            else C.line(out.querySelector('#sChart'), series.labels, series.values, opt);
          }
          const resEl = out.querySelector('#sRes'), moreEl = out.querySelector('#sMore'), countEl = out.querySelector('#sCount');
          let shown = 0;
          function more() {
            const end = Math.min(total, shown + 50);
            let html = '';
            for (let j = shown; j < end; j++) {
              const k = order[j];
              const ch = hitCh[k], m = msgAt(k), i = UI.chInfo(ch);
              html += '<div class="res"><div class="where">' + UI.avatar(i.av.name, i.av.key, 'xs' + (i.av.sq ? ' sq' : '')) +
                '<a href="' + esc(i.href) + '"><b>' + esc(i.title) + '</b></a>' + (ch.kind === 'guild' ? '<span>' + esc(ch.guildName) + '</span>' : '') +
                '<span class="dim">' + esc(U.dateTime(m.t)) + '</span><a class="open" href="#/c/' + encodeURIComponent(ch.id) + '?at=' + hitIdx[k] + '">open in conversation →</a></div>' +
                '<div class="body">' + UI.msgBody(m, re) + '</div></div>';
            }
            resEl.insertAdjacentHTML('beforeend', html);
            shown = end;
            countEl.textContent = 'showing ' + U.num(shown) + ' of ' + U.num(total);
            moreEl.innerHTML = shown < total ? '<button type="button" class="btn ghost small" id="sMoreBtn">Show more</button>' : '';
            const b = moreEl.querySelector('#sMoreBtn');
            if (b) b.addEventListener('click', more);
          }
          more();
        }
      }
    };
  };
})();
