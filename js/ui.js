/* Recall — shared UI building blocks. Everything returns HTML strings; all user content goes through esc(). */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = DR.util;
  const esc = U.esc;
  const UI = (DR.ui = {});

  /* ---------------------------------------------------------------- icons */
  const ICONS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 010 6.8M18 14.8c2 .7 3.2 2.4 3.6 5.2"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    type: '<path d="M4 7V5h16v2M12 5v14M9 19h6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    message: '<path d="M4 5h16v11H9l-5 4z"/>',
    flame: '<path d="M12 3c.6 3.2 4.5 5 4.5 9.5a4.5 4.5 0 01-9 0c0-1.6.6-2.8 1.3-3.8.4 1 1 1.6 1.9 1.8C10.500 7.600 10.500 5.400 12 3z"/>',
    link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 18l5-5 4 4 3-3 4 4"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500c1 1.200 2.200 1.800 3.500 1.800s2.500-.6 3.500-1.800M9 10h.01M15 10h.01"/>',
    hash: '<path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16"/>',
    spark: '<path d="M12 3l2.200 5.800L20 11l-5.800 2.200L12 19l-2.200-5.800L4 11l5.800-2.200z"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    phone: '<path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 3M16 6h3a3 3 0 01-3 3M12 13v4M8 20h8"/>',
    moon: '<path d="M20 14.500A8 8 0 019.500 4a8 8 0 1010.500 10.500z"/>',
    zap: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
    book: '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h11"/>',
    at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a2.500 2.500 0 005 0v-1a9 9 0 10-3.500 7.100"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c.8-4 4-6 8-6s7.200 2 8 6"/>'
  };
  UI.icon = function (name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  };

  /* -------------------------------------------------------------- pieces */
  /** number that counts up when shown. f: num | compact | dur | hours | dec */
  UI.cu = function (to, f) {
    const fmt = FMT[f || 'num'];
    return '<span data-cu="' + (+to || 0) + '" data-f="' + (f || 'num') + '">' + esc(fmt(+to || 0)) + '</span>';
  };
  const FMT = {
    num: U.num, compact: U.compact, dur: U.dur, hours: U.hoursStr,
    dec: function (v) { return U.dec(v, 1); }
  };

  UI.tile = function (o) {
    const tag = o.href ? 'a' : 'div';
    return '<' + tag + ' class="tile reveal ' + (o.cls || 'c3') + '"' + (o.href ? ' href="' + esc(o.href) + '"' : '') + (o.tip ? ' data-tip="' + esc(o.tip) + '"' : '') + '>' +
      '<div class="label">' + (o.icon ? UI.icon(o.icon) : '') + esc(o.label) + '</div>' +
      '<div class="value">' + o.value + '</div>' +
      (o.sub ? '<div class="sub">' + o.sub + '</div>' : '') +
      '</' + tag + '>';
  };

  UI.fact = function (o) {
    const tag = o.href ? 'a' : 'div';
    return '<' + tag + ' class="fact reveal ' + (o.cls || 'c4') + '"' + (o.href ? ' href="' + esc(o.href) + '"' : '') + '>' +
      '<div class="ico">' + (o.emoji ? esc(o.emoji) : UI.icon(o.icon || 'spark')) + '</div>' +
      '<div><div class="k">' + esc(o.k) + '</div><div class="v">' + o.v + '</div>' + (o.s ? '<div class="s">' + o.s + '</div>' : '') + '</div>' +
      '</' + tag + '>';
  };

  UI.card = function (title, body, o) {
    o = o || {};
    return '<section class="card reveal ' + (o.cls || 'c12') + '">' +
      (title ? '<div class="card-h"><h3>' + esc(title) + '</h3>' + (o.sub ? '<span class="sub">' + o.sub + '</span>' : '') + (o.right ? '<div class="right">' + o.right + '</div>' : '') + '</div>' : '') +
      body + '</section>';
  };

  UI.avatar = function (name, key, cls, img) {
    return '<span class="av ' + (cls || '') + '" style="--c:' + U.colorFor(key || name) + '">' + (img ? '<img src="' + esc(img) + '" alt="">' : esc(U.initials(name))) + '</span>';
  };

  /**
   * ranked list. items: [{ label, sub, value, display, sub2, href, av:{name,key,sq}, color, tip }]
   */
  UI.rank = function (items, o) {
    o = o || {};
    if (!items.length) return '<div class="empty"><p>' + esc(o.empty || 'Nothing here for this period.') + '</p></div>';
    let max = 0;
    for (let i = 0; i < items.length; i++) if (items[i].value > max) max = items[i].value;
    const start = o.start || 0;
    let h = '<div class="rank">';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const tag = it.href ? 'a' : 'div';
      const w = max ? Math.max(0.5, (100 * it.value) / max) : 0;
      h += '<' + tag + ' class="rk' + (it.av ? '' : ' noav') + '"' + (it.href ? ' href="' + esc(it.href) + '"' : '') + (it.tip ? ' data-tip="' + esc(it.tip) + '"' : '') + ' style="--i:' + Math.min(i, 30) + '">' +
        '<span class="idx">' + (start + i + 1) + '</span>' +
        (it.av ? UI.avatar(it.av.name, it.av.key, it.av.sq ? 'sq' : '') : '') +
        '<span class="nm"><b>' + esc(it.label) + '</b>' + (it.sub ? '<span>' + esc(it.sub) + '</span>' : '') + '</span>' +
        '<span class="bar"><b style="--w:' + w.toFixed(1) + '%' + (it.color ? ';--c:' + it.color : '') + '"></b></span>' +
        '<span class="val">' + esc(it.display != null ? it.display : U.num(it.value)) + (it.sub2 ? '<small>' + esc(it.sub2) + '</small>' : '') + '</span>' +
        '</' + tag + '>';
    }
    return h + '</div>';
  };

  /** segmented bar: parts [{label, value, color}]; fmt formats a value for the legend and tooltip */
  UI.seg = function (parts, fmt) {
    fmt = fmt || U.num;
    const total = parts.reduce(function (a, p) { return a + p.value; }, 0);
    if (!total) return '';
    let bar = '<div class="seg" role="img" aria-label="' + esc(parts.map(function (p) { return p.label + ' ' + U.pctStr(p.value, total); }).join(', ')) + '">';
    let leg = '<div class="legend">';
    parts.forEach(function (p) {
      if (p.value > 0) {
        const share = (100 * p.value) / total;
        bar += '<span style="flex:' + p.value + ' 1 0;--c:' + p.color + '" data-tip="' + esc(p.label + '\n' + fmt(p.value) + ' · ' + U.pctStr(p.value, total)) + '">' + (share >= 9 ? U.pctStr(p.value, total) : '') + '</span>';
      }
      leg += '<span><i style="--c:' + p.color + '"></i>' + esc(p.label) + '<b>' + esc(fmt(p.value)) + '</b></span>';
    });
    return bar + '</div>' + leg + '</div>';
  };

  UI.empty = function (big, title, text) {
    return '<div class="empty reveal"><div class="big">' + esc(big) + '</div><h3>' + esc(title) + '</h3><p>' + text + '</p></div>';
  };

  UI.spark = function (values) {
    let max = 0;
    for (let i = 0; i < values.length; i++) if (values[i] > max) max = values[i];
    let h = '<div class="spark" aria-hidden="true">';
    for (let i = 0; i < values.length; i++) h += '<i style="height:' + (max ? Math.max(4, (100 * values[i]) / max) : 4).toFixed(0) + '%"></i>';
    return h + '</div>';
  };

  /* ---------------------------------------------------- channel labelling */
  /** { title, sub, href, av } for any channel */
  UI.chInfo = function (ch) {
    const href = '#/c/' + encodeURIComponent(ch.id);
    if (ch.kind === 'dm') return { title: ch.name, sub: ch.username && ch.username !== ch.name ? '@' + ch.username : 'Direct message', href: href, av: { name: ch.name, key: ch.peerId || ch.id } };
    if (ch.kind === 'group') return { title: ch.name, sub: 'Group chat' + (ch.members.length ? ' · ' + (ch.members.length + 1) + ' people' : ''), href: href, av: { name: ch.name, key: ch.id, sq: true } };
    return { title: '#' + ch.name, sub: ch.guildName, href: href, av: { name: ch.guildName, key: ch.guildId, sq: true } };
  };
  UI.chFull = function (ch) {
    const i = UI.chInfo(ch);
    return ch.kind === 'guild' ? i.title + ' · ' + ch.guildName : i.title;
  };

  /* ------------------------------------------------------- message text */
  const TOKEN_RE = /(https?:\/\/[^\s<>]+|<a?:\w+:\d+>|<@!?\d+>|<@&\d+>|<#\d+>)/g;
  function hl(text, re) {
    if (!re || !text) return esc(text);
    const parts = text.split(re);
    let out = '';
    for (let i = 0; i < parts.length; i++) out += i % 2 ? '<mark>' + esc(parts[i]) + '</mark>' : esc(parts[i]);
    return out;
  }
  /** build a highlight regex (single capture group) from search terms; null when none */
  UI.hlRegex = function (terms) {
    const t = (terms || []).filter(Boolean).map(U.reEscape);
    if (!t.length) return null;
    t.sort(function (a, b) { return b.length - a.length; });
    try { return new RegExp('(' + t.join('|') + ')', 'gi'); } catch (e) { return null; }
  };
  /** message text -> safe HTML (links, mentions, custom emoji, optional highlighting) */
  UI.rich = function (text, re) {
    if (!text) return '';
    const D = DR.data;
    const parts = String(text).split(TOKEN_RE);
    let out = '';
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (i % 2 === 0) { out += hl(p, re); continue; }
      if (p.charCodeAt(0) === 104) { // http…
        let url = p, tail = '';
        const m = /[.,;:!?)\]'"]+$/.exec(url);
        if (m) { url = url.slice(0, m.index); tail = m[0]; }
        out += '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + hl(url, re) + '</a>' + esc(tail);
      } else if (p.charAt(1) === '@' && p.charAt(2) !== '&') {
        const id = p.replace(/\D/g, '');
        const nm = D && D.nameOf ? D.nameOf(id) : '';
        out += '<span class="mention">@' + esc(nm || 'user') + '</span>';
      } else if (p.charAt(1) === '@') {
        out += '<span class="mention">@role</span>';
      } else if (p.charAt(1) === '#') {
        const ch = D ? D.chById.get(p.replace(/\D/g, '')) : null;
        out += '<span class="mention">#' + esc(ch ? ch.name : 'channel') + '</span>';
      } else {
        const m = /^<a?:(\w+):/.exec(p);
        out += '<span class="cemoji">:' + esc(m ? m[1] : 'emoji') + ':</span>';
      }
    }
    return out;
  };
  UI.attachments = function (a) {
    if (!a) return '';
    const urls = a.split(/\s+/).filter(Boolean);
    let h = '<div class="att">';
    for (let i = 0; i < urls.length; i++) {
      const u = urls[i];
      let name = u.split('?')[0].split('/').pop() || 'attachment';
      try { name = decodeURIComponent(name); } catch (e) { /* keep raw */ }
      if (/^https?:\/\//i.test(u)) h += '<a class="attlink" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" title="Attachment links from old messages may have expired">📎 ' + esc(name) + '</a>';
      else h += '<span class="attlink">📎 ' + esc(name) + '</span>';
    }
    return h + '</div>';
  };
  UI.msgBody = function (m, re) {
    return (m.c ? UI.rich(m.c, re) : (m.a ? '' : '<span class="empty-msg">(empty message)</span>')) + UI.attachments(m.a);
  };

  /* ------------------------------------------------------------ after-render */
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function countUp(root) {
    const els = root.querySelectorAll('[data-cu]');
    if (!els.length || reduced) return;
    const items = [];
    els.forEach(function (el) {
      const to = +el.getAttribute('data-cu');
      const fmt = FMT[el.getAttribute('data-f')] || U.num;
      if (to > 0) { items.push({ el: el, to: to, fmt: fmt }); el.textContent = fmt(0); }
    });
    if (!items.length) return;
    const t0 = U.now();
    const dur = 1100;
    function frame() {
      const p = Math.min(1, (U.now() - t0) / dur);
      const e = 1 - Math.pow(1 - p, 4);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it.el.isConnected) continue;
        it.el.textContent = it.fmt(p >= 1 ? it.to : it.to * e);
      }
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  UI.countUp = countUp;
  UI.afterRender = function (root) {
    let i = 0;
    root.querySelectorAll('.reveal').forEach(function (el) { el.style.setProperty('--i', Math.min(i++, 16)); });
    countUp(root);
  };

  /* -------------------------------------------------------------- tooltip */
  UI.initTooltip = function () {
    const tip = document.getElementById('tip');
    if (!tip) return;
    let cur = null;
    function place(e) {
      const pad = 14;
      const r = tip.getBoundingClientRect();
      let x = e.clientX + pad, y = e.clientY + pad;
      if (x + r.width > innerWidth - 8) x = e.clientX - r.width - pad;
      if (y + r.height > innerHeight - 8) y = e.clientY - r.height - pad;
      tip.style.left = Math.max(8, x) + 'px';
      tip.style.top = Math.max(8, y) + 'px';
    }
    document.addEventListener('mouseover', function (e) {
      const t = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (t === cur) return;
      cur = t;
      if (!t) { tip.hidden = true; return; }
      tip.textContent = t.getAttribute('data-tip');
      tip.hidden = false;
      place(e);
    });
    document.addEventListener('mousemove', function (e) { if (cur) place(e); });
    document.addEventListener('scroll', function () { cur = null; tip.hidden = true; }, true);
  };

  let toastTimer = 0;
  UI.toast = function (msg, ms) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 5000);
  };
})();
