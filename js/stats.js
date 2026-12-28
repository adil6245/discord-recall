/* Recall — statistics engine.
 * A "scope" is one bag of aggregates. There is one for all time, one per year,
 * and on-demand scopes for a single conversation or server.
 */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = DR.util;
  const ST = (DR.stats = {});

  const RE_CUSTOM = /<a?:(\w+):\d+>/g;
  const RE_MENTION = /<@!?(\d+)>/g;
  const RE_OTHER_TAG = /<(?:@&|#)\d+>|<t:-?\d+(?::\w)?>|<\/[^:>]+:\d+>/g;
  const RE_URL = /https?:\/\/[^\s<>]+/g;
  const RE_EMOJI = /[\u{1F1E6}-\u{1F1FF}]{2}|\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*/gu;
  const RE_WORD = /[\p{L}\p{N}][\p{L}\p{N}'\u2019]*/gu;
  const RE_NON_ASCII = /[^\x00-\x7F]/;
  const RE_DIGITS = /^\d+$/;
  const RE_LAUGH = /^(?:l+o+l+|lmf?a+o+|rofl|ha(?:ha)+h?|he(?:he)+|xd+|kek+|lel|ja(?:ja)+|lulz?)$/;
  const RE_GIF = /(^|\.)(tenor\.com|giphy\.com|gfycat\.com)$/;
  const RE_4CAPS = /\p{Lu}[^\p{Ll}]*\p{Lu}[^\p{Ll}]*\p{Lu}[^\p{Ll}]*\p{Lu}/u;
  const STOP = U.STOP;

  function newScope() {
    return {
      n: 0, chars: 0, words: 0, att: 0, links: 0, gifs: 0, emojiN: 0, mentionN: 0, caps: 0, questions: 0, laughs: 0,
      byDay: new Map(), byMonth: new Map(), byHour: new Map(), hourDow: new Uint32Array(168), byChannel: new Map(),
      attKinds: new Map(), marathon: null,
      byKind: { dm: 0, group: 0, guild: 0 },
      wordsMap: new Map(), emojis: new Map(), custom: new Map(), domains: new Map(), mentions: new Map(),
      longest: null, longestLen: 0, first: 0, last: 0, firstMsg: null, lastMsg: null,
      _d: null, _top: {}
    };
  }
  function newAn() {
    return { words: [], emojis: [], custom: [], domains: [], mentions: [], wordCount: 0, links: 0, gifs: 0, caps: 0, question: 0, laughs: 0 };
  }

  function domainOf(url) {
    const m = /^https?:\/\/([^\/?#:\s]+)/i.exec(url);
    return m ? m[1].toLowerCase().replace(/^www\./, '') : '';
  }

  function analyze(text, an) {
    an.words.length = 0; an.emojis.length = 0; an.custom.length = 0; an.domains.length = 0; an.mentions.length = 0;
    an.wordCount = 0; an.links = 0; an.gifs = 0; an.caps = 0; an.question = 0; an.laughs = 0;
    if (!text) return;
    let t = text;
    if (t.indexOf('<') >= 0) {
      t = t.replace(RE_CUSTOM, function (_, name) { an.custom.push(name); return ' '; });
      t = t.replace(RE_MENTION, function (_, id) { an.mentions.push(id); return ' '; });
      t = t.replace(RE_OTHER_TAG, ' ');
    }
    if (t.indexOf('http') >= 0) {
      t = t.replace(RE_URL, function (url) {
        an.links++;
        const d = domainOf(url);
        if (d) { an.domains.push(d); if (RE_GIF.test(d)) an.gifs++; }
        return ' ';
      });
    }
    if (RE_NON_ASCII.test(t)) {
      const em = t.match(RE_EMOJI);
      if (em) for (let i = 0; i < em.length; i++) an.emojis.push(em[i]);
    }
    if (t.indexOf('?') >= 0) an.question = 1;
    const lower = t.toLowerCase();
    if (t.length >= 4 && t !== lower && t === t.toUpperCase() && RE_4CAPS.test(t)) an.caps = 1;
    const w = lower.match(RE_WORD);
    if (w) {
      an.wordCount = w.length;
      for (let i = 0; i < w.length; i++) {
        let tok = w[i];
        if (tok.indexOf('\u2019') >= 0) tok = tok.replace(/\u2019/g, "'");
        if (RE_LAUGH.test(tok)) an.laughs++;
        if (tok.length < 3 || tok.length > 24 || STOP.has(tok) || RE_DIGITS.test(tok)) continue;
        an.words.push(tok);
      }
    }
  }
  ST._analyze = analyze;
  ST._newAn = newAn;

  function dateParts(sec, dp) {
    const d = new Date(sec * 1000);
    const y = d.getFullYear();
    const mo = d.getMonth();
    dp.year = y;
    dp.month = y * 12 + mo;
    dp.day = Math.floor(Date.UTC(y, mo, d.getDate()) / 86400000);
    dp.hour = d.getHours();
    dp.dow = d.getDay();
  }

  function inc(map, k) { map.set(k, (map.get(k) || 0) + 1); }

  const ATT_KINDS = {
    png: 'Images', jpg: 'Images', jpeg: 'Images', webp: 'Images', bmp: 'Images', heic: 'Images', gif: 'GIFs',
    mp4: 'Videos', mov: 'Videos', webm: 'Videos', mkv: 'Videos', avi: 'Videos',
    mp3: 'Audio', ogg: 'Audio', wav: 'Audio', m4a: 'Audio', flac: 'Audio',
    pdf: 'Documents', txt: 'Documents', doc: 'Documents', docx: 'Documents', xlsx: 'Documents', pptx: 'Documents', csv: 'Documents',
    zip: 'Archives', rar: 'Archives', '7z': 'Archives'
  };
  function attKind(url) {
    const m = /\.([a-z0-9]{2,5})(?:[?#]|$)/i.exec(url);
    return (m && ATT_KINDS[m[1].toLowerCase()]) || 'Other files';
  }

  /* A "marathon" is one sitting in one conversation: messages no more than 10 minutes apart. */
  const RUN_GAP = 600;
  function runClose(tr, scopes) {
    if (tr.ch && tr.n >= 5) {
      const d = tr.prev - tr.start;
      for (let i = 0; i < scopes.length; i++) {
        const s = scopes[i];
        if (s && (!s.marathon || d > s.marathon.d)) s.marathon = { ch: tr.ch, s: tr.start, d: d, n: tr.n };
      }
    }
    tr.ch = null;
  }

  function addTo(s, m, ch, an, dp) {
    s.n++;
    s.chars += m.c.length;
    s.words += an.wordCount;
    if (m.a) {
      const parts = m.a.split(/\s+/);
      s.att += parts.length;
      for (let k = 0; k < parts.length; k++) inc(s.attKinds, attKind(parts[k]));
    }
    s.links += an.links;
    s.gifs += an.gifs;
    s.caps += an.caps;
    s.questions += an.question;
    s.laughs += an.laughs;
    s.emojiN += an.emojis.length + an.custom.length;
    s.mentionN += an.mentions.length;
    inc(s.byDay, dp.day);
    inc(s.byHour, dp.day * 24 + dp.hour);
    inc(s.byMonth, dp.month);
    s.hourDow[dp.dow * 24 + dp.hour]++;
    inc(s.byChannel, ch.id);
    s.byKind[ch.kind]++;
    let i;
    for (i = 0; i < an.words.length; i++) inc(s.wordsMap, an.words[i]);
    for (i = 0; i < an.emojis.length; i++) inc(s.emojis, an.emojis[i]);
    for (i = 0; i < an.custom.length; i++) inc(s.custom, an.custom[i]);
    for (i = 0; i < an.domains.length; i++) inc(s.domains, an.domains[i]);
    for (i = 0; i < an.mentions.length; i++) inc(s.mentions, an.mentions[i]);
    if (m.c.length > s.longestLen) { s.longestLen = m.c.length; s.longest = { m: m, ch: ch }; }
    if (!s.first || m.t < s.first) { s.first = m.t; s.firstMsg = { m: m, ch: ch }; }
    if (m.t >= s.last) { s.last = m.t; s.lastMsg = { m: m, ch: ch }; }
  }

  /** One pass over every message: all-time scope, one scope per year, per-channel year counts. */
  ST.build = async function (data, progress) {
    progress = progress || function () {};
    const S = { all: newScope(), years: new Map() };
    const an = newAn();
    const dp = {};
    const total = data.totalMessages || 1;
    let done = 0;
    let last = U.now();
    const tr = { ch: null, start: 0, prev: 0, n: 0, ys: null };
    for (let c = 0; c < data.channels.length; c++) {
      const ch = data.channels[c];
      ch.byYear = new Map();
      const msgs = ch.msgs;
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        dateParts(m.t, dp);
        analyze(m.c, an);
        addTo(S.all, m, ch, an, dp);
        let ys = S.years.get(dp.year);
        if (!ys) { ys = newScope(); ys.year = dp.year; S.years.set(dp.year, ys); }
        addTo(ys, m, ch, an, dp);
        if (tr.ch === ch && m.t - tr.prev <= RUN_GAP) { tr.prev = m.t; tr.n++; }
        else { runClose(tr, [S.all, tr.ys]); tr.ch = ch; tr.start = m.t; tr.prev = m.t; tr.n = 1; tr.ys = ys; }
        inc(ch.byYear, dp.year);
        done++;
        if ((done & 511) === 0 && U.now() - last > 30) {
          progress('stats', done / total, U.num(done) + ' of ' + U.num(total) + ' messages analysed');
          await U.tick();
          last = U.now();
        }
      }
    }
    runClose(tr, [S.all, tr.ys]);
    progress('stats', 1, U.num(done) + ' messages analysed');
    data.S = S;
    data.years = Array.from(S.years.keys()).sort(function (a, b) { return a - b; });
    cache.clear();
    voiceCache.clear();
    return S;
  };

  ST.scope = function (data, year) {
    if (year == null) return data.S.all;
    return data.S.years.get(year) || newScope();
  };

  /* on-demand scope for a set of channels (a person, a group, a server), optionally one year */
  const cache = new Map();
  ST.scopeOf = async function (key, channels, year) {
    const k = key + '|' + (year == null ? 'all' : year);
    if (cache.has(k)) return cache.get(k);
    const s = newScope();
    const an = newAn();
    const dp = {};
    let last = U.now();
    let done = 0;
    const tr = { ch: null, start: 0, prev: 0, n: 0 };
    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];
      const msgs = ch.msgs;
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        dateParts(m.t, dp);
        if (year != null && dp.year !== year) continue;
        analyze(m.c, an);
        addTo(s, m, ch, an, dp);
        if (tr.ch === ch && m.t - tr.prev <= RUN_GAP) { tr.prev = m.t; tr.n++; }
        else { runClose(tr, [s]); tr.ch = ch; tr.start = m.t; tr.prev = m.t; tr.n = 1; }
        if ((++done & 511) === 0 && U.now() - last > 30) { await U.tick(); last = U.now(); }
      }
    }
    runClose(tr, [s]);
    if (cache.size >= 16) cache.delete(cache.keys().next().value);
    cache.set(k, s);
    return s;
  };

  /** Derived figures for a scope (cached on the scope). */
  ST.derive = function (s) {
    if (s._d) return s._d;
    const days = Array.from(s.byDay.keys()).sort(function (a, b) { return a - b; });
    let best = 0, bestEnd = 0, run = 0, prev = -10;
    for (let i = 0; i < days.length; i++) {
      run = days[i] === prev + 1 ? run + 1 : 1;
      if (run > best) { best = run; bestEnd = days[i]; }
      prev = days[i];
    }
    let gap = null;
    for (let i = 1; i < days.length; i++) {
      const g = days[i] - days[i - 1] - 1;
      if (g > 0 && (!gap || g > gap.len)) gap = { len: g, from: days[i - 1] + 1, to: days[i] - 1 };
    }
    let busy = null;
    s.byDay.forEach(function (n, d) { if (!busy || n > busy.n) busy = { day: d, n: n }; });
    let busyHour = null;
    s.byHour.forEach(function (n, hk) { if (!busyHour || n > busyHour.n) busyHour = { key: hk, n: n }; });
    let busyMonth = null;
    s.byMonth.forEach(function (n, mo) { if (!busyMonth || n > busyMonth.n) busyMonth = { month: mo, n: n }; });
    const hours = new Array(24).fill(0);
    const dows = new Array(7).fill(0);
    for (let i = 0; i < 168; i++) { hours[i % 24] += s.hourDow[i]; dows[(i / 24) | 0] += s.hourDow[i]; }
    let night = 0;
    for (let h = 0; h < 5; h++) night += hours[h];
    const moy = new Array(12).fill(0);
    s.byMonth.forEach(function (n, mo) { moy[mo % 12] += n; });
    const byYear = new Map();
    s.byMonth.forEach(function (n, mo) { U.inc(byYear, Math.floor(mo / 12), n); });
    s._d = {
      days: days, activeDays: days.length,
      streak: { len: best, start: bestEnd - best + 1, end: bestEnd },
      busiestDay: busy, busiestMonth: busyMonth, busiestHour: busyHour, longestBreak: gap,
      hours: hours, dows: dows, moy: moy, byYear: byYear,
      peakHour: U.argmax(hours), peakDow: U.argmax(dows),
      nightShare: s.n ? night / s.n : 0,
      weekendShare: s.n ? (dows[0] + dows[6]) / s.n : 0,
      firstDay: days.length ? days[0] : 0, lastDay: days.length ? days[days.length - 1] : 0,
      perActiveDay: days.length ? s.n / days.length : 0,
      avgLen: s.n ? s.chars / s.n : 0, avgWords: s.n ? s.words / s.n : 0
    };
    return s._d;
  };

  /** top-N of one of the scope's maps, sorted once and cached */
  ST.top = function (s, field, n) {
    if (!s._top[field]) s._top[field] = U.top(s[field]);
    return n ? s._top[field].slice(0, n) : s._top[field];
  };

  /** continuous month series {labels, values, months} from a byMonth map (gaps filled with 0) */
  ST.monthSeries = function (byMonth, fromMonth, toMonth) {
    const keys = Array.from(byMonth.keys());
    const out = { labels: [], values: [], months: [] };
    if (!keys.length && fromMonth == null) return out;
    let lo = fromMonth != null ? fromMonth : Infinity;
    let hi = toMonth != null ? toMonth : -Infinity;
    if (fromMonth == null) for (let i = 0; i < keys.length; i++) { if (keys[i] < lo) lo = keys[i]; if (keys[i] > hi) hi = keys[i]; }
    for (let mo = lo; mo <= hi; mo++) {
      out.months.push(mo);
      out.labels.push(U.monthStr(mo));
      out.values.push(byMonth.get(mo) || 0);
    }
    return out;
  };

  /** dates when cumulative message count crossed round numbers */
  ST.milestones = function (s) {
    const d = ST.derive(s);
    const marks = [1, 100, 1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000, 2000000, 5000000];
    const out = [];
    let cum = 0, mi = 0;
    for (let i = 0; i < d.days.length && mi < marks.length; i++) {
      cum += s.byDay.get(d.days[i]);
      while (mi < marks.length && cum >= marks[mi]) { out.push({ n: marks[mi], day: d.days[i] }); mi++; }
    }
    return out;
  };

  /* ---------------------------------------------------------------- voice */
  const voiceCache = new Map();
  ST.voice = function (data, year) {
    const k = year == null ? 'all' : year;
    if (voiceCache.has(k)) return voiceCache.get(k);
    const A = data.activity;
    const v = {
      has: !!(A && A.sessions && A.sessions.length), total: 0, count: 0, longest: null, sessions: [],
      byChannel: new Map(), byGuild: new Map(), byMonth: new Map(), hourDow: new Float64Array(168),
      dmTotal: 0, guildTotal: 0, countByChannel: new Map(), byDay: new Map()
    };
    if (v.has) {
      for (let i = 0; i < A.sessions.length; i++) {
        const s = A.sessions[i];
        const d = new Date(s.s * 1000);
        if (year != null && d.getFullYear() !== year) continue;
        v.sessions.push(s);
        v.total += s.d;
        v.count++;
        if (!v.longest || s.d > v.longest.d) v.longest = s;
        U.inc(v.byChannel, s.ch, s.d);
        U.inc(v.countByChannel, s.ch, 1);
        const ch = data.chById.get(s.ch);
        const gid = s.g || (ch && ch.kind === 'guild' ? ch.guildId : '');
        if (gid) { U.inc(v.byGuild, gid, s.d); v.guildTotal += s.d; } else v.dmTotal += s.d;
        U.inc(v.byMonth, d.getFullYear() * 12 + d.getMonth(), s.d);
        U.inc(v.byDay, U.dayNum(d), s.d);
        // spread the session across the hours it covers
        let t = s.s, left = s.d;
        while (left > 0) {
          const dd = new Date(t * 1000);
          const toNext = 3600 - (dd.getMinutes() * 60 + dd.getSeconds());
          const part = Math.min(left, toNext);
          v.hourDow[dd.getDay() * 24 + dd.getHours()] += part;
          t += part;
          left -= part;
        }
      }
    }
    voiceCache.set(k, v);
    return v;
  };

  /** label for a voice session's channel */
  ST.voiceLabel = function (data, chId, gId) {
    const ch = data.chById.get(chId);
    if (ch) {
      if (ch.kind === 'dm') return { name: ch.name, sub: 'Direct call', ch: ch };
      if (ch.kind === 'group') return { name: ch.name, sub: 'Group call', ch: ch };
      return { name: '#' + ch.name, sub: ch.guildName, ch: ch };
    }
    const gname = gId ? ST.guildName(data, gId) : '';
    if (gId) return { name: 'Voice channel …' + String(chId).slice(-4), sub: gname, ch: null };
    return { name: 'Call …' + String(chId).slice(-4), sub: 'Direct or group call (no messages sent there)', ch: null };
  };
  ST.guildName = function (data, gid) {
    const G = data.guilds.get(gid);
    if (G) return G.name;
    const nm = data.serverIndex[gid];
    return typeof nm === 'string' && nm ? nm : 'Server …' + String(gid).slice(-4);
  };

  /** game launches seen in the activity log, for the scope */
  ST.games = function (data, year) {
    const A = data.activity;
    if (!A || !A.games) return new Map();
    if (year == null) return A.games;
    return (A.gamesByYear && A.gamesByYear.get(year)) || new Map();
  };

  /* activity event counts for the scope */
  ST.events = function (data, year) {
    const A = data.activity;
    if (!A) return new Map();
    if (year == null) return A.counts;
    return A.byYear.get(year) || new Map();
  };
})();
