/* Recall — Discord data package parser.
 *
 * Works from the package's structure rather than exact folder names, so it copes with
 * old packages (messages/123/messages.csv), newer ones (Messages/c123/messages.json),
 * packages nested inside an extra top-level folder, and renamed top-level folders.
 *
 * Important: a Discord package only contains messages YOU sent, never the other side.
 */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = DR.util;

  const GUILD_TYPES = new Set(['0', '2', '4', '5', '10', '11', '12', '13', '15', '16',
    'GUILD_TEXT', 'GUILD_VOICE', 'GUILD_CATEGORY', 'GUILD_ANNOUNCEMENT', 'GUILD_NEWS', 'GUILD_STORE', 'GUILD_DIRECTORY',
    'ANNOUNCEMENT_THREAD', 'PUBLIC_THREAD', 'PRIVATE_THREAD', 'GUILD_NEWS_THREAD', 'GUILD_PUBLIC_THREAD',
    'GUILD_PRIVATE_THREAD', 'GUILD_STAGE_VOICE', 'GUILD_FORUM', 'GUILD_MEDIA']);
  const THREAD_TYPES = new Set(['10', '11', '12', 'ANNOUNCEMENT_THREAD', 'PUBLIC_THREAD', 'PRIVATE_THREAD',
    'GUILD_NEWS_THREAD', 'GUILD_PUBLIC_THREAD', 'GUILD_PRIVATE_THREAD']);
  const VOICE_TYPES = new Set(['2', '13', 'GUILD_VOICE', 'GUILD_STAGE_VOICE']);

  async function readJson(entry, warnings) {
    if (!entry) return null;
    try {
      let t = await entry.text();
      if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
      return JSON.parse(t);
    } catch (e) {
      warnings.push('Could not read ' + entry.path + ' (' + (e && e.message ? e.message : e) + ')');
      return null;
    }
  }

  async function pool(items, n, fn) {
    let i = 0;
    let last = U.now();
    async function worker() {
      while (i < items.length) {
        const it = items[i++];
        await fn(it);
        if (U.now() - last > 30) { await U.tick(); last = U.now(); }
      }
    }
    const ws = [];
    for (let k = 0; k < Math.min(n, items.length); k++) ws.push(worker());
    await Promise.all(ws);
  }

  /* ------------------------------------------------------------ messages */
  function pick(o, a, b, c) {
    if (o[a] != null) return o[a];
    if (b && o[b] != null) return o[b];
    if (c && o[c] != null) return o[c];
    return '';
  }
  function attStr(a) {
    if (!a) return '';
    if (typeof a === 'string') return a.trim();
    if (Array.isArray(a)) {
      return a.map(function (x) { return typeof x === 'string' ? x : (x && (x.url || x.proxy_url || x.filename)) || ''; }).filter(Boolean).join(' ');
    }
    return '';
  }
  function mkMsg(id, tsRaw, contents, att) {
    id = id == null ? '' : String(id);
    let t = U.parseTs(tsRaw);
    if (!t && id) t = U.snowflakeTs(id);
    if (!t) return null;
    return { t: t, c: contents == null ? '' : (typeof contents === 'string' ? contents : String(contents)), a: attStr(att), i: id };
  }

  function parseJsonMessages(text, warnings, path) {
    const out = [];
    if (!text) return out;
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    // message ids are 64-bit numbers; quote them so they survive JSON.parse intact
    text = text.replace(/"ID":\s*(\d+)/g, '"ID":"$1"');
    let arr;
    try { arr = JSON.parse(text); } catch (e) {
      warnings.push('Could not read ' + path + ' (' + e.message + ')');
      return out;
    }
    if (!Array.isArray(arr)) arr = arr && Array.isArray(arr.messages) ? arr.messages : [];
    for (let k = 0; k < arr.length; k++) {
      const m = arr[k];
      if (!m || typeof m !== 'object') continue;
      const rec = mkMsg(pick(m, 'ID', 'id'), pick(m, 'Timestamp', 'timestamp'), pick(m, 'Contents', 'contents', 'content'), pick(m, 'Attachments', 'attachments'));
      if (rec) out.push(rec);
    }
    return out;
  }

  /** RFC 4180 CSV -> array of rows (handles quoted fields with commas, quotes and newlines). */
  function parseCsv(text) {
    const rows = [];
    let row = [];
    const n = text.length;
    let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    while (i < n) {
      let field;
      if (text.charCodeAt(i) === 34) {
        i++;
        let s = '';
        for (;;) {
          const q = text.indexOf('"', i);
          if (q < 0) { s += text.slice(i); i = n; break; }
          s += text.slice(i, q);
          if (text.charCodeAt(q + 1) === 34) { s += '"'; i = q + 2; } else { i = q + 1; break; }
        }
        field = s;
      } else {
        let j = i;
        while (j < n) {
          const c = text.charCodeAt(j);
          if (c === 44 || c === 10 || c === 13) break;
          j++;
        }
        field = text.slice(i, j);
        i = j;
      }
      row.push(field);
      while (i < n) { // skip stray characters after a closing quote
        const c = text.charCodeAt(i);
        if (c === 44 || c === 10 || c === 13) break;
        i++;
      }
      if (i >= n) break;
      const c = text.charCodeAt(i);
      if (c === 44) { i++; if (i >= n) row.push(''); continue; }
      if (c === 13 && text.charCodeAt(i + 1) === 10) i += 2; else i++;
      rows.push(row);
      row = [];
    }
    if (row.length) rows.push(row);
    return rows;
  }
  DR._parseCsv = parseCsv;

  function parseCsvMessages(text) {
    const out = [];
    if (!text) return out;
    const rows = parseCsv(text);
    if (!rows.length) return out;
    let iId = 0, iTs = 1, iC = 2, iA = 3, start = 0;
    const head = rows[0].map(function (h) { return String(h).trim().toLowerCase(); });
    if (head.indexOf('timestamp') >= 0) {
      start = 1;
      iId = head.indexOf('id');
      iTs = head.indexOf('timestamp');
      iC = head.indexOf('contents');
      if (iC < 0) iC = head.indexOf('content');
      iA = head.indexOf('attachments');
    }
    for (let k = start; k < rows.length; k++) {
      const r = rows[k];
      if (r.length < 2) continue;
      const rec = mkMsg(iId >= 0 ? r[iId] : '', r[iTs], iC >= 0 ? r[iC] : '', iA >= 0 ? r[iA] : '');
      if (rec) out.push(rec);
    }
    return out;
  }

  function cmpMsg(a, b) {
    return a.t - b.t || a.i.length - b.i.length || (a.i < b.i ? -1 : a.i > b.i ? 1 : 0);
  }

  function parentDir(dir) { const k = dir.lastIndexOf('/'); return k < 0 ? '' : dir.slice(0, k); }
  function baseName(p) { return p.slice(p.lastIndexOf('/') + 1); }
  function decodeJsonStr(s) {
    if (s.indexOf('\\') < 0) return s;
    try { return JSON.parse('"' + s + '"'); } catch (e) { return s; }
  }

  /* -------------------------------------------------------------- package */
  /**
   * @param source   from DR.source.*
   * @param progress (phase, fraction 0..1, detail)
   * @param ctl      { skipActivity:boolean } — may be flipped while running
   */
  DR.parsePackage = async function (source, progress, ctl) {
    progress = progress || function () {};
    ctl = ctl || {};
    const warnings = [];
    const entries = source.entries;
    const byLower = new Map();
    const chanDirs = new Map();
    const eventDirs = new Map();
    const guildDirs = [];
    let userEntry = null;
    const userCands = [];
    let billingEntry = null;

    progress('scan', 0, U.num(entries.length) + ' files');
    for (let k = 0; k < entries.length; k++) {
      const e = entries[k];
      const lp = e.path.toLowerCase();
      if (lp.indexOf('__macosx/') >= 0) continue;
      byLower.set(lp, e);
      const slash = lp.lastIndexOf('/');
      const dir = slash < 0 ? '' : lp.slice(0, slash);
      const base = lp.slice(slash + 1);
      if (base === 'channel.json' || base === 'messages.json' || base === 'messages.csv') {
        const seg = baseName(dir);
        if (!/^c?\d{5,}$/.test(seg)) continue;
        let o = chanDirs.get(dir);
        if (!o) { o = { dir: dir, seg: seg, channel: null, messages: null, csv: false }; chanDirs.set(dir, o); }
        if (base === 'channel.json') o.channel = e;
        else if (base === 'messages.json') { o.messages = e; o.csv = false; }
        else if (!o.messages) { o.messages = e; o.csv = true; }
      } else if (base === 'user.json') {
        userCands.push(e);
      } else if (base === 'payments.json' && /(^|\/)discord_billing$/.test(dir)) {
        billingEntry = e;
      } else if (base === 'guild.json') {
        guildDirs.push(dir);
      } else if (/^events-.*\.json$/.test(base)) {
        let arr = eventDirs.get(dir);
        if (!arr) { arr = []; eventDirs.set(dir, arr); }
        arr.push(e);
      }
    }

    const list = Array.from(chanDirs.values()).filter(function (o) { return o.messages; });
    if (!list.length) {
      throw new Error(entries.length
        ? 'No messages were found in this ' + (source.kind === 'zip' ? 'zip' : 'folder') + '. Make sure it is the Discord data package (it contains a "Messages" folder), and that "Messages" was ticked when you requested your data.'
        : 'Nothing to read here.');
    }

    // messages root = the most common parent of the channel folders
    const rootVotes = new Map();
    list.forEach(function (o) { U.inc(rootVotes, parentDir(o.dir)); });
    const messagesRoot = U.top(rootVotes, 1)[0][0];
    const indexEntry = byLower.get((messagesRoot ? messagesRoot + '/' : '') + 'index.json');
    // The account file sits in a folder next to the messages folder. Packages can hold other,
    // unrelated user.json files deeper inside (for example under the activity folder).
    const pkgRoot = parentDir(messagesRoot);
    userCands.sort(function (a, b) { return a.path.length - b.path.length; });
    userEntry = userCands.find(function (e) {
      const d = parentDir(e.path.toLowerCase());
      return d !== '' && parentDir(d) === pkgRoot;
    }) || userCands.find(function (e) { return e.path.toLowerCase().split('/').length <= pkgRoot.split('/').filter(Boolean).length + 2; }) || null;

    /* ---- account ---- */
    progress('account', 0, 'Reading your account');
    const uj = (await readJson(userEntry, warnings)) || {};
    const names = new Map(); // user id -> { display, username }
    const relationships = [];
    const relArr = Array.isArray(uj.relationships) ? uj.relationships : [];
    for (let k = 0; k < relArr.length; k++) {
      const r = relArr[k];
      if (!r || typeof r !== 'object') continue;
      const u = r.user && typeof r.user === 'object' ? r.user : {};
      const id = String(r.id || u.id || '');
      if (!id) continue;
      const username = String(u.username || r.username || '');
      const display = String(r.nickname || u.global_name || r.global_name || u.display_name || r.display_name || username || '');
      const t = String(r.type == null ? '' : r.type).toUpperCase();
      const type = (t === '1' || t === 'FRIEND') ? 'friend'
        : (t === '2' || t === 'BLOCKED') ? 'blocked'
        : (t === '3' || t.indexOf('INCOMING') >= 0) ? 'incoming'
        : (t === '4' || t.indexOf('OUTGOING') >= 0) ? 'outgoing' : 'other';
      relationships.push({ id: id, username: username, display: display, type: type });
      if (display || username) names.set(id, { display: display || username, username: username });
    }

    let avatarUrl = '';
    if (userEntry) {
      const udir = parentDir(userEntry.path.toLowerCase());
      const exts = ['png', 'gif', 'jpg', 'jpeg', 'webp'];
      for (let k = 0; k < exts.length && !avatarUrl; k++) {
        const av = byLower.get((udir ? udir + '/' : '') + 'avatar.' + exts[k]);
        if (av && typeof URL !== 'undefined' && URL.createObjectURL) {
          try {
            const b = await av.blob();
            const mime = 'image/' + (exts[k] === 'jpg' ? 'jpeg' : exts[k]);
            avatarUrl = URL.createObjectURL(b.type ? b : new Blob([b], { type: mime }));
          } catch (e) { /* avatar is optional */ }
        }
      }
    }

    /* ---- channels + messages ---- */
    const raw = [];
    let done = 0;
    let totalMessages = 0;
    await pool(list, 6, async function (o) {
      const cj = (await readJson(o.channel, warnings)) || {};
      let text = '';
      try { text = await o.messages.text(); } catch (e) {
        warnings.push('Could not read ' + o.messages.path + ' (' + (e && e.message ? e.message : e) + ')');
      }
      const msgs = o.csv ? parseCsvMessages(text) : parseJsonMessages(text, warnings, o.messages.path);
      msgs.sort(cmpMsg);
      raw.push({ id: String(cj.id || o.seg.replace(/^c/, '')), cj: cj, msgs: msgs });
      done++;
      totalMessages += msgs.length;
      progress('messages', done / list.length, U.num(totalMessages) + ' messages · ' + U.num(done) + ' of ' + U.num(list.length) + ' conversations');
    });

    const index = (await readJson(indexEntry, warnings)) || {};
    let serverIndex = {};
    if (guildDirs.length) {
      const sroot = parentDir(guildDirs[0]);
      serverIndex = (await readJson(byLower.get((sroot ? sroot + '/' : '') + 'index.json'), warnings)) || {};
    } else {
      byLower.forEach(function (e, lp) { if (/(^|\/)servers\/index\.json$/.test(lp)) serverIndex = e; });
      serverIndex = serverIndex && serverIndex.path ? ((await readJson(serverIndex, warnings)) || {}) : {};
    }

    function recipientsOf(cj) {
      if (!Array.isArray(cj.recipients)) return [];
      return cj.recipients.map(function (r) { return String(r && typeof r === 'object' ? (r.id || '') : (r == null ? '' : r)); }).filter(Boolean);
    }

    // who am I? (user.json, else the id that appears in the most DMs)
    let selfId = uj.id ? String(uj.id) : '';
    {
      const freq = new Map();
      raw.forEach(function (c) {
        const rs = recipientsOf(c.cj);
        if (rs.length === 2) rs.forEach(function (r) { U.inc(freq, r); });
      });
      const best = U.top(freq, 1)[0];
      // no account file, or an id that never shows up in any DM: trust the recipient lists instead
      if (best && best[1] >= 2 && (!selfId || !freq.has(selfId))) selfId = best[0];
    }

    function nameOf(id) {
      const k = names.get(id);
      return k ? k.display : 'user …' + String(id).slice(-4);
    }

    const channels = [];
    const guilds = new Map();
    for (let k = 0; k < raw.length; k++) {
      const c = raw[k];
      const cj = c.cj;
      const t = String(cj.type == null ? '' : cj.type).toUpperCase();
      const label = typeof index[c.id] === 'string' ? index[c.id] : '';
      const recips = recipientsOf(cj);
      let kind;
      if (t === '1' || t === 'DM') kind = 'dm';
      else if (t === '3' || t === 'GROUP_DM') kind = 'group';
      else if ((cj.guild && typeof cj.guild === 'object') || GUILD_TYPES.has(t)) kind = 'guild';
      else if (/^direct message with /i.test(label)) kind = 'dm';
      else if (recips.length) kind = recips.length <= 2 ? 'dm' : 'group';
      else kind = 'guild';

      const ch = {
        id: c.id, kind: kind, name: '', username: '', peerId: '', members: [], guildId: '', guildName: '',
        isThread: THREAD_TYPES.has(t), isVoice: VOICE_TYPES.has(t), msgs: c.msgs,
        count: c.msgs.length, first: c.msgs.length ? c.msgs[0].t : 0, last: c.msgs.length ? c.msgs[c.msgs.length - 1].t : 0,
        created: U.snowflakeTs(c.id)
      };

      if (kind === 'dm') {
        const others = recips.filter(function (r) { return r !== selfId; });
        ch.peerId = others[0] || '';
        let nm = '';
        const m = /^direct message with (.+)$/i.exec(label);
        if (m) nm = m[1].trim();
        else if (label && !/^(none|null)$/i.test(label)) {
          // label in another language: the name is the last word when it carries a #tag, else show the label as is
          const t2 = /(\S+#\d{1,4})\s*$/.exec(label);
          nm = t2 ? t2[1] : label.trim();
        }
        nm = nm.replace(/#0{1,4}$/, '');
        if (/^unknown participant$/i.test(nm) || /^(none|null)$/i.test(nm)) nm = '';
        // a deleted account has no id: Discord writes a placeholder such as "Deleted User" instead
        const realId = /^\d+$/.test(ch.peerId);
        const known = realId ? names.get(ch.peerId) : null;
        ch.username = (known && known.username) || nm || '';
        ch.name = (known && known.display) || nm || (realId ? 'Unknown user …' + ch.peerId.slice(-4) : (ch.peerId || 'Unknown user'));
        if (realId && !known && nm) names.set(ch.peerId, { display: nm, username: nm });
        if (!realId) { ch.deleted = !!ch.peerId; ch.peerId = ''; }
      } else if (kind === 'group') {
        const others = recips.filter(function (r) { return r !== selfId; });
        ch.members = others;
        let nm = typeof cj.name === 'string' ? cj.name.trim() : '';
        if (!nm && label && !/^(none|null|unknown channel)$/i.test(label.trim())) nm = label.trim();
        if (!nm) {
          nm = others.length
            ? others.slice(0, 3).map(nameOf).join(', ') + (others.length > 3 ? ' +' + (others.length - 3) : '')
            : 'Group chat …' + c.id.slice(-4);
        }
        ch.name = nm;
      } else {
        const g = cj.guild && typeof cj.guild === 'object' ? cj.guild : null;
        let gid = g && g.id ? String(g.id) : '';
        let gname = (g && typeof g.name === 'string' && g.name) || (gid && typeof serverIndex[gid] === 'string' && serverIndex[gid]) || '';
        let cname = typeof cj.name === 'string' ? cj.name : '';
        // Index labels read "channel, server" in current packages and "channel in server" in older ones.
        // A server you have left keeps its name there ("Unknown channel, Some Server") even though
        // channel.json no longer says anything about it.
        if (label && !/^(none|null)$/i.test(label)) {
          if (cname && label.indexOf(cname + ', ') === 0) {
            if (!gname) gname = label.slice(cname.length + 2);
          } else if (cname && label.indexOf(cname + ' in ') === 0) {
            if (!gname) gname = label.slice(cname.length + 4);
          } else {
            const pc = label.indexOf(', '), pi = label.indexOf(' in ');
            let p = -1, sep = 0;
            if (pc > 0 && (pi < 0 || pc < pi)) { p = pc; sep = 2; } else if (pi > 0) { p = pi; sep = 4; }
            if (p > 0) { if (!cname) cname = label.slice(0, p); if (!gname) gname = label.slice(p + sep); }
            else if (!cname) cname = label;
          }
        }
        gname = String(gname || '').trim();
        if (/^unknown (channel|server)$/i.test(gname)) gname = '';
        if (!cname || /^unknown channel$/i.test(cname)) cname = 'unknown-channel-' + c.id.slice(-4);
        if (!gid) gid = gname ? 'n:' + gname : 'unknown';
        if (!gname) gname = gid === 'unknown' ? 'Unknown servers' : 'Server …' + gid.slice(-4);
        ch.guildId = gid;
        ch.guildName = gname;
        ch.name = cname;
      }
      channels.push(ch);
    }
    // channels whose server is only known by name join the server with that name when it is unambiguous
    const idsByName = new Map();
    function noteGuild(gid, gname) {
      if (!gid || gid === 'unknown' || gid.indexOf('n:') === 0 || !gname) return;
      let set = idsByName.get(gname);
      if (!set) { set = new Set(); idsByName.set(gname, set); }
      set.add(gid);
    }
    channels.forEach(function (ch) { if (ch.kind === 'guild') noteGuild(ch.guildId, ch.guildName); });
    Object.keys(serverIndex || {}).forEach(function (gid) { if (typeof serverIndex[gid] === 'string') noteGuild(gid, serverIndex[gid]); });
    channels.forEach(function (ch) {
      if (ch.kind !== 'guild') return;
      if (ch.guildId.indexOf('n:') === 0) {
        const set = idsByName.get(ch.guildName);
        if (set && set.size === 1) ch.guildId = set.values().next().value;
      }
      let G = guilds.get(ch.guildId);
      if (!G) { G = { id: ch.guildId, name: ch.guildName, channels: [], count: 0, first: 0, last: 0 }; guilds.set(ch.guildId, G); }
      G.channels.push(ch);
      G.count += ch.count;
      if (ch.first && (!G.first || ch.first < G.first)) G.first = ch.first;
      if (ch.last > G.last) G.last = ch.last;
    });
    channels.sort(function (a, b) { return b.count - a.count; });
    guilds.forEach(function (G) { G.channels.sort(function (a, b) { return b.count - a.count; }); });
    const chById = new Map();
    channels.forEach(function (ch) { chById.set(ch.id, ch); });

    /* ---- account extras ---- */
    const payments = [];
    let payRecords = Array.isArray(uj.payments) ? uj.payments : [];
    if (billingEntry) {
      // recent packages keep payments in a separate billing export
      const bj = await readJson(billingEntry, warnings);
      const recs = bj && (Array.isArray(bj.records) ? bj.records : Array.isArray(bj) ? bj : null);
      if (recs && recs.length) payRecords = recs;
    }
    payRecords.forEach(function (p) {
      if (!p || typeof p.amount !== 'number') return;
      if (p.status != null && p.status !== 1 && p.status !== 5 && String(p.status).toUpperCase() !== 'SUCCESSFUL') return; // failed, refunded or pending
      if (String(p.currency || '').toLowerCase() === 'discord_orb') return; // virtual currency, not money
      payments.push({
        t: U.parseTs(p.created_at), amount: (p.amount - (typeof p.amount_refunded === 'number' ? p.amount_refunded : 0)) / 100,
        currency: String(p.currency || '').toUpperCase(), desc: String(p.description || 'Payment')
      });
    });
    payments.sort(function (a, b) { return a.t - b.t; });
    const connections = (Array.isArray(uj.connections) ? uj.connections : []).map(function (c) {
      return c && typeof c === 'object' ? { type: String(c.type || ''), name: String(c.name || '') } : null;
    }).filter(function (c) { return c && c.type; });
    let gameSeconds = 0, gameCount = 0;
    (Array.isArray(uj.user_activity_application_statistics) ? uj.user_activity_application_statistics : []).forEach(function (g) {
      if (g && typeof g.total_duration === 'number' && g.total_duration > 0) { gameSeconds += g.total_duration; gameCount++; }
    });
    const notes = uj.notes && typeof uj.notes === 'object' && !Array.isArray(uj.notes) ? uj.notes : {};

    const username = String(uj.username || '');
    const data = {
      user: {
        id: selfId, username: username,
        displayName: String(uj.global_name || uj.display_name || username || 'You'),
        discriminator: uj.discriminator && String(uj.discriminator) !== '0' && String(uj.discriminator) !== '0000' ? String(uj.discriminator) : '',
        avatarUrl: avatarUrl, createdAt: U.snowflakeTs(selfId)
      },
      names: names, relationships: relationships, notes: notes,
      channels: channels, chById: chById, guilds: guilds,
      serverIndex: serverIndex && typeof serverIndex === 'object' ? serverIndex : {},
      payments: payments, connections: connections, games: { seconds: gameSeconds, count: gameCount },
      totalMessages: totalMessages,
      activity: null,
      eventFiles: pickEventFiles(eventDirs),
      meta: { label: source.label, kind: source.kind, parsedAt: Date.now(), warnings: warnings, files: entries.length }
    };
    data.nameOf = function (id) {
      if (id === selfId) return data.user.displayName;
      const k = names.get(id);
      return k ? k.display : '';
    };
    return data;
  };

  function pickEventFiles(eventDirs) {
    if (!eventDirs.size) return [];
    let chosen = null;
    // "analytics" is the full log; many packages only have "reporting", which carries the same kinds of event
    eventDirs.forEach(function (arr, dir) { if (baseName(dir) === 'analytics') chosen = arr; });
    if (!chosen) eventDirs.forEach(function (arr, dir) { if (baseName(dir) === 'reporting') chosen = arr; });
    if (!chosen) {
      let best = -1;
      eventDirs.forEach(function (arr) {
        let s = 0;
        arr.forEach(function (e) { s += Math.max(1, e.size); });
        if (s > best) { best = s; chosen = arr; }
      });
    }
    return chosen.slice().sort(function (a, b) { return a.path < b.path ? -1 : a.path > b.path ? 1 : 0; });
  }

  /* ------------------------------------------------------------- activity */
  const RE_TYPE = /"event_type":\s*"([^"]+)"/;
  const RE_TS = /"timestamp":\s*"(?:\\")?([^"\\]+)/;
  const RE_TS_CLIENT = /"client_track_timestamp":\s*"(?:\\")?([^"\\]+)/;
  const RE_TS_NUM = /"timestamp":\s*(\d{10,13})\b/;
  const RE_TS_ALT = /"(?:client_send_timestamp|client_track_timestamp|day_pt)":\s*"(?:\\")?([^"\\]+)/;
  const RE_OS = /"os":\s*"([^"]+)"/;
  const RE_CITY = /"city":\s*"([^"]+)"/;
  const RE_CC = /"country_code":\s*"([^"]+)"/;
  const RE_CH = /"channel_id":\s*"?(\d+)/;
  const RE_G = /"guild_id":\s*"?(\d+)/;
  const RE_DUR = /"duration":\s*"?(\d+)/;
  const RE_EMOJI = /"emoji_name":\s*"((?:[^"\\]|\\.)*)"/;
  const RE_GAME = /"game":\s*"((?:[^"\\]|\\.)*)"/;
  const RE_MSGID = /"message_id":\s*"?(\d+)/;

  /**
   * Streams the activity log (it can be gigabytes) and fills data.activity.
   * Resolves early, keeping what was read so far, when ctl.skipActivity becomes true.
   */
  DR.parseActivity = async function (data, progress, ctl) {
    progress = progress || function () {};
    ctl = ctl || {};
    const files = data.eventFiles || [];
    if (!files.length) return null;
    const A = {
      lines: 0, counts: new Map(), byYear: new Map(), byMonth: new Map(), os: new Map(), places: new Map(),
      reactions: new Map(), games: new Map(), gamesByYear: new Map(), sentUnique: 0, first: 0, last: 0, partial: false, sessions: []
    };
    const sentIds = new Set(); // the log repeats some lines; a sent message counts once
    const vev = [];
    let total = 0;
    for (let k = 0; k < files.length; k++) {
      if (files[k].size < 0 && files[k].resolveSize) { try { await files[k].resolveSize(); } catch (e) { /* ignore */ } }
      total += Math.max(0, files[k].size);
    }
    let read = 0;
    let last = U.now();

    function line(s) {
      const m = RE_TYPE.exec(s);
      if (!m) return;
      const type = m[1];
      A.lines++;
      U.incOwn(A.counts, type);
      let tm = RE_TS.exec(s);
      let t = tm ? U.parseTs(tm[1]) : 0;
      if (!t) {
        tm = RE_TS_NUM.exec(s);
        if (tm) t = U.parseTs(+tm[1]);
        else { tm = RE_TS_ALT.exec(s); if (tm) t = U.parseTs(tm[1]); }
      }
      if (t) {
        const d = new Date(t * 1000);
        const y = d.getFullYear();
        let ym = A.byYear.get(y);
        if (!ym) { ym = new Map(); A.byYear.set(y, ym); }
        U.incOwn(ym, type);
        U.inc(A.byMonth, y * 12 + d.getMonth());
        if (!A.first || t < A.first) A.first = t;
        if (t > A.last) A.last = t;
      }
      const om = RE_OS.exec(s);
      if (om) U.incOwn(A.os, decodeJsonStr(om[1]));
      const cm = RE_CITY.exec(s);
      if (cm) {
        const cc = RE_CC.exec(s);
        U.incOwn(A.places, decodeJsonStr(cm[1]) + (cc ? ', ' + cc[1] : ''));
      }
      if (type === 'join_voice_channel' || type === 'leave_voice_channel') {
        // the moment the app recorded the event is closer to the truth than when Discord received it
        const ct = RE_TS_CLIENT.exec(s);
        const vt = (ct && U.parseTs(ct[1])) || t;
        if (vt) {
          const c = RE_CH.exec(s), g = RE_G.exec(s), du = RE_DUR.exec(s);
          vev.push({ t: vt, j: type === 'join_voice_channel', ch: c ? U.own(c[1]) : '', g: g ? U.own(g[1]) : '', d: du ? +du[1] : 0 });
        }
      } else if (type === 'add_reaction') {
        const em = RE_EMOJI.exec(s);
        if (em && em[1]) U.incOwn(A.reactions, decodeJsonStr(em[1]));
      } else if (type === 'send_message') {
        const mi = RE_MSGID.exec(s);
        // ids are compared as plain numbers: the rounding only merges ids from the same millisecond
        const idn = mi ? Number(mi[1]) : 0;
        if (!idn || sentIds.size >= 4000000) A.sentUnique++;
        else if (!sentIds.has(idn)) { sentIds.add(idn); A.sentUnique++; }
      } else if (type === 'launch_game') {
        const gm = RE_GAME.exec(s);
        if (gm && gm[1]) {
          const name = decodeJsonStr(gm[1]);
          U.incOwn(A.games, name);
          if (t) {
            const gy = new Date(t * 1000).getFullYear();
            let gmap = A.gamesByYear.get(gy);
            if (!gmap) { gmap = new Map(); A.gamesByYear.set(gy, gmap); }
            U.incOwn(gmap, name);
          }
        }
      }
    }

    outer:
    for (let k = 0; k < files.length; k++) {
      let reader = null;
      try {
        const stream = (await files[k].stream()).pipeThrough(new TextDecoderStream());
        reader = stream.getReader();
        let carry = '';
        for (;;) {
          const r = await reader.read();
          if (r.done) break;
          if (ctl.skipActivity) { A.partial = true; try { await reader.cancel(); } catch (e) { /* ignore */ } break outer; }
          read += r.value.length;
          const chunk = carry + r.value;
          let start = 0;
          let nl;
          while ((nl = chunk.indexOf('\n', start)) >= 0) {
            if (nl > start) line(chunk.slice(start, nl));
            start = nl + 1;
          }
          carry = chunk.slice(start);
          if (U.now() - last > 40) {
            progress('activity', total ? Math.min(1, read / total) : 0, U.num(A.lines) + ' events read');
            await U.tick();
            last = U.now();
          }
        }
        if (carry) line(carry);
      } catch (e) {
        data.meta.warnings.push('Could not read ' + files[k].path + ' (' + (e && e.message ? e.message : e) + ')');
        A.partial = true;
        if (reader) { try { await reader.cancel(); } catch (e2) { /* ignore */ } }
      }
    }
    progress('activity', 1, U.num(A.lines) + ' events read');
    A.sessions = buildSessions(vev);
    data.activity = A;
    return A;
  };

  /**
   * Voice sessions {s:start sec, d:seconds, ch, g} from join/leave events.
   * A leave event states how long the session lasted (Discord reports milliseconds); that figure is used
   * when present. Otherwise the session runs from the matching join on the same channel to the leave.
   */
  function buildSessions(vev) {
    vev.sort(function (a, b) { return a.t - b.t || (a.j === b.j ? 0 : a.j ? -1 : 1); });
    const MAX_PAIR = 86400, MAX_DUR = 7 * 86400;
    // pass 1: match each leave with the join before it on the same channel
    const open = new Map();
    const ratios = [];
    let withDur = 0;
    for (let k = 0; k < vev.length; k++) {
      const e = vev[k];
      const key = e.ch || '?';
      if (e.j) { open.set(key, e); continue; }
      if (e.d > 0) withDur++;
      let o = open.get(key);
      if (o) open.delete(key);
      else if (!e.ch && open.size) {
        // a leave that does not say which channel: it closes the most recent open session
        let lastKey = null;
        open.forEach(function (v, k2) { if (lastKey === null || v.t >= open.get(lastKey).t) lastKey = k2; });
        o = open.get(lastKey);
        open.delete(lastKey);
        e.ch = o.ch;
      }
      if (o) {
        const d = e.t - o.t;
        if (!e.g) e.g = o.g;
        if (d > 0 && d <= MAX_PAIR) {
          e.p = d;
          if (e.d > 0 && d >= 30) ratios.push(e.d / d);
        }
      }
    }
    // unit of the duration field: confirmed against matched pairs when there are some
    let unit = withDur ? 1000 : 0;
    if (ratios.length >= 3) {
      ratios.sort(function (a, b) { return a - b; });
      const med = ratios[Math.floor(ratios.length / 2)];
      unit = med > 300 && med < 3000 ? 1000 : med > 0.3 && med < 3 ? 1 : 0;
    }
    // pass 2: one session per leave event
    const lastEnd = new Map();
    const sessions = [];
    for (let k = 0; k < vev.length; k++) {
      const e = vev[k];
      if (e.j) continue;
      let d = unit && e.d > 0 ? Math.round(e.d / unit) : 0;
      if (!(d > 0 && d <= MAX_DUR)) d = e.p || 0;
      if (!(d > 0)) continue;
      const key = e.ch || '?';
      const prevEnd = lastEnd.get(key) || 0;
      if (e.t <= prevEnd + 1) continue; // the same leave, repeated in the log
      const start = Math.max(e.t - d, prevEnd); // never overlap the previous session on this channel
      if (e.t - start <= 0) continue;
      sessions.push({ s: start, d: e.t - start, ch: e.ch, g: e.g });
      lastEnd.set(key, e.t);
    }
    sessions.sort(function (a, b) { return a.s - b.s; });
    return sessions;
  }
  DR._buildSessions = buildSessions;
})();
