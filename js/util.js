/* Recall — shared utilities. Classic script (no modules) so the app runs from file:// */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = (DR.util = {});

  /* ---------- HTML escaping ---------- */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  U.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  };

  /* ---------- numbers ---------- */
  U.num = function (n) { return Math.round(n || 0).toLocaleString('en-US'); };
  function trim1(x) { return (Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(1)).replace(/\.0$/, ''); }
  U.compact = function (n) {
    n = n || 0;
    const a = Math.abs(n);
    if (a < 10000) return U.num(n);
    if (a < 1e6) return trim1(n / 1e3) + 'K';
    if (a < 1e9) return trim1(n / 1e6) + 'M';
    return trim1(n / 1e9) + 'B';
  };
  U.pctStr = function (a, b) {
    if (!b || !a) return '0%';
    const p = (100 * a) / b;
    if (p >= 10) return p.toFixed(0) + '%';
    if (p >= 0.1) return p.toFixed(1).replace(/\.0$/, '') + '%';
    return '0.1%';
  };
  U.dec = function (n, d) { return (n || 0).toFixed(d == null ? 1 : d).replace(/\.0+$/, ''); };

  /* ---------- durations (seconds in) ---------- */
  U.dur = function (sec) {
    sec = Math.max(0, Math.round(sec || 0));
    if (sec < 60) return sec + 's';
    const m = Math.floor(sec / 60);
    if (m < 60) return m + 'm';
    const h = Math.floor(m / 60);
    if (h < 48) return h + 'h ' + (m % 60) + 'm';
    const d = Math.floor(h / 24);
    return d + 'd ' + (h % 24) + 'h';
  };
  U.hoursStr = function (sec) {
    const h = (sec || 0) / 3600;
    if (h >= 100) return U.num(h) + ' h';
    if (h >= 1) return U.dec(h, 1) + ' h';
    return Math.round((sec || 0) / 60) + ' min';
  };

  /* ---------- dates ---------- */
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DOWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DOWS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  U.MONTHS = MONTHS; U.MONTHS_LONG = MONTHS_LONG; U.DOWS = DOWS; U.DOWS_LONG = DOWS_LONG;

  const TS_RE = /(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d):(\d\d)(?:\.\d+)?\s*(Z|[+-]\d\d:?\d\d)?/;
  /** Parse a Discord timestamp string to epoch seconds (UTC unless an offset is given). 0 when unparseable. */
  U.parseTs = function (s) {
    if (s == null || s === '') return 0;
    if (typeof s === 'number') return s > 1e11 ? Math.floor(s / 1000) : Math.floor(s);
    const m = TS_RE.exec(s);
    if (!m) {
      const t = Date.parse(s);
      return isNaN(t) ? 0 : Math.floor(t / 1000);
    }
    let ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (m[7] && m[7] !== 'Z') {
      const sign = m[7][0] === '-' ? -1 : 1;
      const hh = +m[7].slice(1, 3);
      const mm = +m[7].slice(-2);
      ms -= sign * (hh * 60 + mm) * 60000;
    }
    return Math.floor(ms / 1000);
  };

  /** Discord snowflake id -> epoch seconds (0 if not a snowflake). */
  U.snowflakeTs = function (id) {
    try {
      if (!/^\d{15,22}$/.test(String(id))) return 0;
      const ms = Number((BigInt(id) >> 22n) + 1420070400000n);
      if (ms < 1420070400000 || ms > 4102444800000) return 0;
      return Math.floor(ms / 1000);
    } catch (e) { return 0; }
  };

  U.date = function (sec) {
    if (!sec) return '—';
    const d = new Date(sec * 1000);
    return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  };
  U.time = function (sec) {
    const d = new Date(sec * 1000);
    let h = d.getHours();
    const ap = h < 12 ? 'am' : 'pm';
    h = h % 12 === 0 ? 12 : h % 12;
    const mi = d.getMinutes();
    return h + ':' + (mi < 10 ? '0' : '') + mi + ' ' + ap;
  };
  U.dateTime = function (sec) { return U.date(sec) + ' · ' + U.time(sec); };
  /** local calendar day number (days since 1970-01-01 of the local date) */
  U.dayNum = function (d) { return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); };
  U.dayNumOfTs = function (sec) { return U.dayNum(new Date(sec * 1000)); };
  U.dayStr = function (n, withDow) {
    const d = new Date(n * 86400000);
    const s = MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
    return withDow ? DOWS[d.getUTCDay()] + ', ' + s : s;
  };
  U.dayYear = function (n) { return new Date(n * 86400000).getUTCFullYear(); };
  U.monthStr = function (idx, long) {
    const m = ((idx % 12) + 12) % 12;
    return (long ? MONTHS_LONG[m] : MONTHS[m]) + ' ' + Math.floor(idx / 12);
  };
  U.hourStr = function (h) {
    const ap = h < 12 ? 'am' : 'pm';
    const hh = h % 12 === 0 ? 12 : h % 12;
    return hh + ap;
  };
  /** human span between two epoch-second values: "3 years, 2 months" */
  U.span = function (a, b) {
    if (!a || !b) return '—';
    const days = Math.max(0, Math.round(Math.abs(b - a) / 86400));
    if (days < 1) return 'less than a day';
    if (days < 31) return days + (days === 1 ? ' day' : ' days');
    const months = Math.floor(days / 30.4375);
    if (months < 12) return months + (months === 1 ? ' month' : ' months');
    const y = Math.floor(months / 12);
    const mo = months % 12;
    return y + (y === 1 ? ' year' : ' years') + (mo ? ', ' + mo + (mo === 1 ? ' month' : ' months') : '');
  };
  U.plural = function (n, one, many) { return U.num(n) + ' ' + (n === 1 ? one : (many || one + 's')); };

  /* ---------- collections ---------- */
  U.inc = function (map, k, by) { map.set(k, (map.get(k) || 0) + (by == null ? 1 : by)); };
  /**
   * A private copy of a string. Substrings and regex captures share memory with the text they were cut
   * from, so keeping one alive keeps the whole source chunk alive. Copy before storing long-term.
   */
  U.own = function (s) { return (' ' + s).slice(1); };
  /** like inc, for keys cut out of a larger text: the key is copied the first time it is stored */
  U.incOwn = function (map, k) {
    const v = map.get(k);
    if (v === undefined) map.set(U.own(k), 1); else map.set(k, v + 1);
  };
  U.top = function (map, n) {
    const arr = Array.from(map);
    arr.sort(function (a, b) { return b[1] - a[1]; });
    return n ? arr.slice(0, n) : arr;
  };
  U.sum = function (arr) { let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i]; return s; };
  U.argmax = function (arr) { let bi = 0; for (let i = 1; i < arr.length; i++) if (arr[i] > arr[bi]) bi = i; return bi; };

  /* ---------- identity helpers ---------- */
  const AV = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
  U.colorFor = function (s) {
    s = String(s);
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return AV[h % AV.length];
  };
  U.initials = function (name) {
    const parts = String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    const a = Array.from(parts[0])[0] || '?';
    const b = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : '';
    return (a + b).toUpperCase();
  };

  /* ---------- cooperative yielding (not throttled in background tabs) ---------- */
  (function () {
    const q = [];
    let port = null;
    try {
      const mc = new MessageChannel();
      mc.port1.onmessage = function () { const r = q.shift(); if (r) r(); };
      port = mc.port2;
    } catch (e) { port = null; }
    U.tick = function () {
      return new Promise(function (res) {
        if (port) { q.push(res); port.postMessage(0); } else { setTimeout(res, 0); }
      });
    };
  })();
  U.now = function () { return (typeof performance !== 'undefined' ? performance.now() : Date.now()); };

  U.debounce = function (fn, ms) {
    let t = 0;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  };
  U.reEscape = function (s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };

  /* ---------- stop words (not counted as "top words") ---------- */
  U.STOP = new Set((
    "a about above after again against all am an and any are aren't as at be because been before being below " +
    "between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each " +
    "few for from further had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself " +
    "him himself his how how's i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't " +
    "my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she she'd " +
    "she'll she's should shouldn't so some such than that that's the their theirs them themselves then there there's " +
    "these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd we'll " +
    "we're we've were weren't what what's when when's where where's which while who who's whom why why's with won't " +
    "would wouldn't you you'd you'll you're you've your yours yourself yourselves " +
    "im ive ill dont doesnt didnt cant wont isnt arent wasnt werent thats theres whats youre youve theyre hes shes lets " +
    "also just like get got one will really even still much well yeah yes yep nah okay ok oh uh um gonna gotta wanna " +
    "thing things know think want going see say said make back now good right way time need then than too did " +
    "http https www com"
  ).split(/\s+/));
})();
