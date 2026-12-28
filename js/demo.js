/* Recall — demo data.
 * Builds a fake Discord data package (same files and formats as a real one) in memory,
 * which then goes through the real parser. Deterministic: same data every time.
 */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});

  function mulberry(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const SELF = '300000000000000001';
  const PEOPLE = ['Nova|nova.exe', 'Milo Park|milopark', 'Juniper|juni', 'Kestrel|kestrel_', 'Tariq A.|tariq', 'Sable|sablecat',
    'Wren|wrenbird', 'Otis|otis_b', 'Liang Wei|liangw', 'Freya|freyja', 'Dmitri|dmitri_k', 'Paloma|paloma', 'Zeke|zeke',
    'Ingrid|ingrid.s', 'Bashir|bash', 'Coco|cocopuff', 'Rafael|rafa', 'Hana|hana_', 'Quill|quill', 'Marlowe|marlowe',
    'Suki|suki', 'Anders|anders', 'Priya N.|priyan', 'Theo|theo', 'Lumi|lumi', 'Joss|joss', 'Kai|kai', 'Beatrix|bea',
    'Emre|emre', 'Odette|odette', 'Finn|finn', 'Yara|yara', 'Gus|gus', 'Noor|noor', 'Vik|vik', 'Elio|elio'];
  const SERVERS = [
    ['Pixel Foundry', ['general', 'art-share', 'off-topic', 'feedback']],
    ['Late Night Coders', ['general', 'help', 'showcase', 'memes']],
    ['Tabletop Tavern', ['general', 'lfg', 'rules-questions']],
    ['Lo-fi Lounge', ['chat', 'music-recs']],
    ['Speedrun Central', ['general', 'routing', 'personal-bests']],
    ['Plant Parents', ['general', 'plant-id']],
    ['Movie Night', ['general', 'picks']]
  ];
  const OPENERS = ['yo', 'hey', 'ok so', 'wait', 'lol', 'honestly', 'ngl', 'bro', 'omg', 'hmm', 'also', 'btw', 'nah', 'yeah', 'true', 'same', 'fr', 'anyway'];
  const BODIES = ['did you see the new patch notes', 'that boss fight took me three hours', 'i can not believe that worked',
    'we should queue up tonight', 'send me the link again', 'the build finally passes', 'who moved my save file',
    'pizza or ramen tonight?', 'this playlist is unreal', 'i am never touching css again', 'brb making coffee',
    'you free this weekend?', 'that movie was way better than expected', 'the dice hate me', 'my plant grew a new leaf',
    'just hit a new personal best', 'what time are we starting?', 'i fell asleep on call again', 'can you review my pull request?',
    'that meme lives in my head now', 'we need a bigger server', 'remember when we stayed up till sunrise',
    'the wifi is dying again', 'one more game then sleep', 'i am so behind on that show', 'good morning', 'good night',
    'gg', 'happy birthday!!', 'thank you so much', 'on my way', 'call?', 'hop in voice', 'look at this', 'no way',
    'that is hilarious', 'i am crying', 'this is the best day', 'why is it always raining', 'need snacks',
    'the speedrun route changed again', 'my keyboard arrived finally', 'tabletop session friday?', 'that soundtrack though',
    'i found the bug, it was a missing semicolon', 'the sunset is ridiculous right now', 'rewatching the whole trilogy',
    'new high score on the arcade cabinet'];
  const EMOJI = ['😂', '😭', '🔥', '💀', '✨', '👍', '❤️', '🙏', '😅', '🎉', '👀', '🤔', '😎', '🥲', '💯', '🫡', '🌱', '🎲', '☕', '🍕'];
  const CUSTOM = ['pepeLaugh', 'catJam', 'kekw', 'monkaS', 'blobDance', 'thisIsFine', 'poggers', 'sadge'];
  const LINKS = ['https://www.youtube.com/watch?v=', 'https://tenor.com/view/', 'https://github.com/example/repo/pull/',
    'https://www.reddit.com/r/gaming/comments/', 'https://open.spotify.com/track/', 'https://twitter.com/user/status/',
    'https://en.wikipedia.org/wiki/', 'https://store.steampowered.com/app/'];
  const GAMES = ['Stardew Valley', 'Hollow Knight', 'Rocket League', 'Minecraft', 'Celeste', 'Hades', 'Terraria', 'Overcooked! 2', 'Portal 2', 'Slay the Spire'];
  const LAUGHS = ['lmao', 'hahaha', 'lol', 'lmfao', 'xD', 'hahahaha'];
  const HOURW = [3, 2, 1, 1, 0.5, 0.5, 1, 2, 3, 4, 4, 5, 6, 6, 6, 7, 8, 9, 10, 12, 14, 14, 11, 6];
  const CITIES = [['Lisbon', 'PT', 70], ['Porto', 'PT', 12], ['Berlin', 'DE', 8], ['London', 'GB', 6], ['Toronto', 'CA', 4]];
  const OSES = [['Windows', 62], ['Android', 28], ['Mac OS X', 6], ['iOS', 4]];

  function build() {
    const rnd = mulberry(20190214);
    const ri = function (a, b) { return a + Math.floor(rnd() * (b - a + 1)); };
    const pick = function (arr) { return arr[Math.floor(rnd() * arr.length)]; };
    const wpick = function (pairs, wi) {
      let tot = 0;
      for (let i = 0; i < pairs.length; i++) tot += pairs[i][wi];
      let r = rnd() * tot;
      for (let i = 0; i < pairs.length; i++) { r -= pairs[i][wi]; if (r <= 0) return pairs[i]; }
      return pairs[pairs.length - 1];
    };
    const hourTot = HOURW.reduce(function (a, b) { return a + b; }, 0);
    const pickHour = function () {
      let r = rnd() * hourTot;
      for (let h = 0; h < 24; h++) { r -= HOURW[h]; if (r <= 0) return h; }
      return 21;
    };
    const p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    let seq = 0;
    const snow = function (ms) { return String(((BigInt(Math.floor(ms)) - 1420070400000n) << 22n) + BigInt((seq++) & 0xfff)); };

    const START = new Date(2019, 1, 1).getTime();
    const END = new Date(2026, 11, 20).getTime();
    const DAY = 86400000;
    const DAYS = Math.floor((END - START) / DAY);

    const files = new Map();
    const index = {};
    const friendIds = PEOPLE.map(function (_, i) { return String(410000000000000000n + BigInt(i) * 7919n * 1000003n); });

    function text(fav) {
      const r = rnd();
      let s;
      if (r < 0.02) s = 'he said "no way", then left\nclassic, honestly';
      else if (r < 0.03) { const parts = []; for (let i = 0; i < 14; i++) parts.push(pick(BODIES)); s = parts.join('. ') + '.'; }
      else if (r < 0.07) s = pick(LAUGHS) + (rnd() < 0.5 ? ' ' + pick(BODIES) : '');
      else {
        const body = rnd() < 0.14 ? fav.body : pick(BODIES);
        s = (rnd() < 0.35 ? pick(OPENERS) + ' ' : '') + body;
      }
      if (rnd() < 0.03) s = s.toUpperCase();
      if (rnd() < 0.3) { const n = ri(1, 3); const e = rnd() < 0.22 ? fav.emoji : pick(EMOJI); s += ' ' + new Array(n + 1).join(e); }
      if (rnd() < 0.06) s += ' <:' + pick(CUSTOM) + ':' + (700000000000000000n + BigInt(ri(1, 9999))) + '>';
      if (rnd() < 0.05) s += ' ' + pick(LINKS) + Math.floor(rnd() * 1e9).toString(36);
      if (rnd() < 0.02) s += ' <@' + pick(friendIds) + '>';
      return s;
    }

    /** generate messages for one channel; returns count */
    function genChannel(chId, opts) {
      const fav = { body: pick(BODIES), emoji: pick(EMOJI) };
      const rows = [];
      const d0 = Math.floor(opts.from * DAYS);
      const d1 = Math.floor(opts.to * DAYS);
      for (let d = d0; d < d1; d++) {
        const base = new Date(START + d * DAY);
        // a little seasonality + weekend lift
        const season = 1 + 0.25 * Math.sin((base.getMonth() / 12) * Math.PI * 2);
        const wk = (base.getDay() === 0 || base.getDay() === 6) ? 1.25 : 1;
        if (rnd() > opts.p * season * wk) continue;
        let n = 1;
        while (rnd() < opts.more && n < 140) n++;
        const h0 = pickHour();
        for (let k = 0; k < n; k++) {
          const h = Math.min(23, Math.max(0, h0 + (rnd() < 0.8 ? 0 : ri(-2, 2))));
          const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, ri(0, 59), ri(0, 59));
          const ms = dt.getTime();
          let c = text(fav);
          let a = '';
          if (rnd() < 0.035) {
            a = 'https://cdn.discordapp.com/attachments/' + chId + '/' + snow(ms) + '/' + pick(['image.png', 'clip.mp4', 'screenshot.jpg', 'notes.txt']);
            if (rnd() < 0.4) c = '';
          }
          rows.push({ ms: ms, id: snow(ms), c: c, a: a });
        }
      }
      if (!rows.length) {
        const ms = START + d0 * DAY + 3600000 * 20;
        rows.push({ ms: ms, id: snow(ms), c: 'hey!', a: '' });
      }
      rows.sort(function (x, y) { return y.ms - x.ms; }); // packages list newest first
      const dir = 'Messages/c' + chId + '/';
      if (opts.csv) {
        const q = function (v) { return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
        const lines = ['ID,Timestamp,Contents,Attachments'];
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const d = new Date(r.ms);
          const ts = d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds()) + '.123000+00:00';
          lines.push(r.id + ',' + ts + ',' + q(r.c) + ',' + q(r.a));
        }
        files.set(dir + 'messages.csv', lines.join('\r\n') + '\r\n');
      } else {
        const parts = [];
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const d = new Date(r.ms);
          const ts = d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()) + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds());
          parts.push('{"ID": ' + r.id + ', "Timestamp": ' + JSON.stringify(ts) + ', "Contents": ' + JSON.stringify(r.c) + ', "Attachments": ' + JSON.stringify(r.a) + '}');
        }
        files.set(dir + 'messages.json', '[' + parts.join(',\n') + ']');
      }
      return rows.length;
    }

    /* ---- direct messages ---- */
    const dmChannels = [];
    const relationships = [];
    for (let i = 0; i < PEOPLE.length; i++) {
      const parts = PEOPLE[i].split('|');
      const display = parts[0], username = parts[1];
      const uid = friendIds[i];
      const chId = String(520000000000000000n + BigInt(i) * 104729n * 999983n);
      const w = 1 / Math.pow(i + 1, 0.9);
      const span = i < 4 ? 0.75 + rnd() * 0.2 : 0.08 + rnd() * 0.5;
      const from = i < 4 ? rnd() * (0.97 - span) : rnd() * (1 - span);
      const csv = i % 3 === 1;
      genChannel(chId, { from: from, to: Math.min(1, from + span), p: Math.min(0.62, 0.7 * w + 0.015), more: Math.min(0.9, 0.62 + 0.27 * w), csv: csv });
      files.set('Messages/c' + chId + '/channel.json', JSON.stringify(csv
        ? { id: chId, type: 1, recipients: [SELF, uid] }
        : { id: chId, type: 'DM', recipients: [uid, SELF] }));
      if (i === 17) index[chId] = 'Direct Message with Unknown Participant';
      else index[chId] = 'Direct Message with ' + username + (csv ? '#' + (1000 + i * 37) : '#0');
      if (i < 29 && i !== 17) {
        relationships.push({ id: uid, type: i === 22 ? 2 : 1, nickname: null, user: { id: uid, username: username, global_name: display, avatar: null, discriminator: '0' } });
      }
      dmChannels.push({ chId: chId, uid: uid, w: w, from: from, to: Math.min(1, from + span) });
    }
    // two friends who were never messaged
    relationships.push({ id: '410999000000000001', type: 1, nickname: null, user: { id: '410999000000000001', username: 'oldfriend', global_name: 'Old Friend', discriminator: '0' } });
    relationships.push({ id: '410999000000000002', type: 1, nickname: null, user: { id: '410999000000000002', username: 'lurker', global_name: 'The Lurker', discriminator: '0' } });

    /* ---- group chats ---- */
    const groups = [['The Usual Suspects', [0, 1, 2, 5]], [null, [3, 4, 8]], ['Road Trip 2023', [1, 6, 9, 12, 13]]];
    for (let i = 0; i < groups.length; i++) {
      const chId = String(530000000000000000n + BigInt(i) * 15485863n);
      const from = 0.2 + rnd() * 0.4;
      genChannel(chId, { from: from, to: Math.min(1, from + 0.3 + rnd() * 0.2), p: 0.25, more: 0.8, csv: i === 1 });
      const rec = [SELF].concat(groups[i][1].map(function (k) { return friendIds[k]; }));
      const cj = { id: chId, type: i === 1 ? 3 : 'GROUP_DM', recipients: rec };
      if (groups[i][0]) cj.name = groups[i][0];
      files.set('Messages/c' + chId + '/channel.json', JSON.stringify(cj));
      index[chId] = groups[i][0] || null;
      if (i === 1) { // most real group chats carry no name and no member list at all
        files.set('Messages/c' + chId + '/channel.json', JSON.stringify({ id: chId, type: 'GROUP_DM' }));
        index[chId] = 'Unknown channel';
      }
    }

    /* ---- servers ---- */
    const serverIndex = {};
    const guildIds = [];
    for (let i = 0; i < SERVERS.length; i++) {
      const gid = String(610000000000000000n + BigInt(i) * 32452843n);
      guildIds.push(gid);
      const name = SERVERS[i][0];
      if (i !== 5) { // one server was left: not in the servers index
        serverIndex[gid] = name;
        files.set('Servers/' + gid + '/guild.json', JSON.stringify({ id: gid, name: name }));
      }
      const from = rnd() * 0.5;
      const to = i === 5 ? from + 0.25 : Math.min(1, from + 0.35 + rnd() * 0.5);
      const chans = SERVERS[i][1];
      for (let k = 0; k < chans.length; k++) {
        const chId = String(620000000000000000n + BigInt(i * 10 + k) * 49979687n);
        const csv = (i + k) % 4 === 0;
        genChannel(chId, { from: from, to: to, p: (0.34 / (k + 1)) * (1 - i * 0.09), more: 0.72, csv: csv });
        const cj = csv
          ? { id: chId, type: 0, name: chans[k], guild: { id: gid, name: name } }
          : { id: chId, type: 'GUILD_TEXT', name: chans[k], guild: { id: gid, name: name } };
        if (i === 5 && k === 1) delete cj.guild; // exercise the index-label fallback
        files.set('Messages/c' + chId + '/channel.json', JSON.stringify(cj));
        // current packages write "channel, server"; older ones "channel in server"
        index[chId] = csv ? chans[k] + ' in ' + name : chans[k] + ', ' + name;
        if (i === 5 && k === 1) { delete cj.name; index[chId] = 'Unknown channel, ' + name; files.set('Messages/c' + chId + '/channel.json', JSON.stringify(cj)); }
      }
    }

    files.set('Messages/index.json', JSON.stringify(index));
    files.set('Servers/index.json', JSON.stringify(serverIndex));

    /* ---- account ---- */
    const notes = {};
    notes[friendIds[0]] = 'met at the game jam, owes me a coffee';
    notes[friendIds[3]] = 'birthday is in October';
    files.set('Account/user.json', JSON.stringify({
      id: SELF, username: 'demo_user', global_name: 'Demo', discriminator: '0', email: 'demo@example.com',
      relationships: relationships,
      payments: [
        { id: '1', created_at: '2021-03-04T10:00:00+00:00', currency: 'usd', amount: 999, amount_refunded: 0, description: 'Nitro Monthly' },
        { id: '2', created_at: '2022-03-04T10:00:00+00:00', currency: 'usd', amount: 9999, amount_refunded: 0, description: 'Nitro Yearly' },
        { id: '3', created_at: '2023-11-20T10:00:00+00:00', currency: 'usd', amount: 499, amount_refunded: 0, description: 'Server Boost' }
      ],
      connections: [{ type: 'spotify', name: 'demo_user' }, { type: 'github', name: 'demo-user' }, { type: 'steam', name: 'demo' }],
      notes: notes,
      user_activity_application_statistics: [
        { application_id: '1', total_duration: 412000, last_played_at: '2026-10-01T00:00:00+00:00' },
        { application_id: '2', total_duration: 96000, last_played_at: '2025-02-01T00:00:00+00:00' },
        { application_id: '3', total_duration: 15000, last_played_at: '2024-06-01T00:00:00+00:00' }
      ]
    }));

    /* ---- activity log ---- */
    const ev = [];
    const iso = function (ms) { return new Date(ms).toISOString(); };
    function event(type, ms, extra) {
      const city = wpick(CITIES, 2);
      const o = {
        event_type: type, event_id: 'AQEC' + Math.floor(rnd() * 1e12).toString(36), event_source: 'client', user_id: SELF, domain: 'Client',
        client_send_timestamp: '"' + iso(ms + 800) + '"', client_track_timestamp: rnd() < 0.08 ? 'null' : '"' + iso(ms - 300) + '"', timestamp: '"' + iso(ms + 900) + '"',
        os: wpick(OSES, 1)[0], browser: 'Discord Client', city: city[0], country_code: city[1]
      };
      if (extra) for (const k in extra) o[k] = extra[k];
      ev.push([ms, JSON.stringify(o)]);
    }
    for (let d = 0; d < DAYS; d++) {
      const base = START + d * DAY;
      const opens = ri(0, 4);
      for (let k = 0; k < opens; k++) event('app_opened', base + pickHour() * 3600000 + ri(0, 3599) * 1000);
      if (rnd() < 0.7) event('notification_clicked', base + pickHour() * 3600000 + ri(0, 3599) * 1000);
      const reacts = rnd() < 0.5 ? ri(1, 3) : 0;
      for (let k = 0; k < reacts; k++) event('add_reaction', base + pickHour() * 3600000 + ri(0, 3599) * 1000, { emoji_name: pick(EMOJI.concat(CUSTOM)), channel_id: dmChannels[ri(0, 9)].chId });
      if (rnd() < 0.3) event('message_edited', base + pickHour() * 3600000);
      if (rnd() < 0.5) event('channel_opened', base + pickHour() * 3600000);
      if (rnd() < 0.08) event('application_command_used', base + pickHour() * 3600000);
      if (rnd() < 0.04) event('search_started', base + pickHour() * 3600000);
      if (rnd() < 0.006) event('guild_joined', base + pickHour() * 3600000, { guild_id: pick(guildIds) });
      if (rnd() < 0.35) event('launch_game', base + pickHour() * 3600000, { game: pick(GAMES), game_id: '9' + ri(100000, 999999) });
    }
    // voice: DM calls with the closest friends, plus server voice channels
    function voice(chId, gid, dayFrac0, dayFrac1, n) {
      for (let k = 0; k < n; k++) {
        const d = Math.floor((dayFrac0 + rnd() * (dayFrac1 - dayFrac0)) * DAYS);
        const base = new Date(START + d * DAY);
        const st = new Date(base.getFullYear(), base.getMonth(), base.getDate(), ri(17, 23), ri(0, 59), ri(0, 59)).getTime();
        const dur = Math.floor((300 + Math.pow(rnd(), 2.2) * 5 * 3600) * 1000);
        const extra = { channel_id: chId, channel_type: gid ? 2 : 1 };
        if (gid) extra.guild_id = gid;
        if (!gid && rnd() < 0.5) event('start_call', st - 4000, { channel_id: chId });
        // a few sessions lose their join event (the app then falls back to the duration field)
        if (rnd() > 0.04) event('join_voice_channel', st, extra);
        const ex2 = { channel_id: chId, channel_type: gid ? '2' : '1', duration: String(dur) }; // milliseconds, as text
        if (gid) ex2.guild_id = gid;
        event('leave_voice_channel', st + dur, ex2);
      }
    }
    for (let i = 0; i < 10; i++) voice(dmChannels[i].chId, '', dmChannels[i].from, dmChannels[i].to, Math.round(90 / (i + 1)) + 3);
    voice('640000000000000001', guildIds[0], 0.1, 0.95, 60);
    voice('640000000000000002', guildIds[1], 0.3, 0.9, 35);
    voice('640000000000000003', guildIds[2], 0.5, 1, 18);
    ev.sort(function (a, b) { return a[0] - b[0]; });
    files.set('Activity/analytics/events-2026-00000-of-00001.json', ev.map(function (e) { return e[1]; }).join('\n') + '\n');
    // a second folder with duplicate-style events that must be ignored when "analytics" exists
    files.set('Activity/reporting/events-2026-00000-of-00001.json', ev.slice(0, 50).map(function (e) { return e[1]; }).join('\n') + '\n');
    files.set('README.txt', 'This is demo data generated by Recall. It is not a real Discord package.');
    return files;
  }

  DR.demo = { build: build };
})();
