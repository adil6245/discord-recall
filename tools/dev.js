/* Developer helper (not needed to use the app).
 *   node tools/dev.js smoke            parse the demo package in Node and print a summary
 *   node tools/dev.js export <dir>     write the demo package to <dir> as real files (to zip and test with)
 *   node tools/dev.js zip <file.zip>   parse a real zip through the app's own zip reader + parser
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

global.window = global;
for (const f of ['util', 'source', 'parser', 'stats', 'demo']) {
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8'), { filename: f + '.js' });
}
const DR = global.DR;
const U = DR.util;

/** minimal Blob look-alike over a file on disk, so archives over 4 GB can be tested without loading them */
function fdBlob(file) {
  const fd = fs.openSync(file, 'r');
  const size = fs.fstatSync(fd).size;
  function make(start, end) {
    return {
      size: end - start, name: path.basename(file),
      slice: function (a, b) {
        a = Math.max(0, a || 0);
        b = b == null ? end - start : Math.min(end - start, b);
        return make(start + a, start + Math.max(a, b));
      },
      arrayBuffer: async function () {
        const buf = Buffer.alloc(end - start);
        fs.readSync(fd, buf, 0, end - start, start);
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
      },
      stream: function () {
        let pos = start;
        return new ReadableStream({
          pull: function (ctrl) {
            if (pos >= end) { ctrl.close(); return; }
            const n = Math.min(1 << 20, end - pos);
            const buf = Buffer.alloc(n);
            fs.readSync(fd, buf, 0, n, pos);
            pos += n;
            ctrl.enqueue(new Uint8Array(buf));
          }
        });
      }
    };
  }
  return make(0, size);
}

async function summarize(source) {
  const t0 = Date.now();
  const data = await DR.parsePackage(source, function () {}, {});
  await DR.stats.build(data);
  await DR.parseActivity(data, function () {}, {});
  const S = data.S.all;
  const d = DR.stats.derive(S);
  const v = DR.stats.voice(data, null);
  console.log('source        :', source.kind, source.label, source.entries.length, 'files');
  console.log('user          :', data.user.displayName, data.user.username, data.user.id, U.date(data.user.createdAt));
  console.log('messages      :', S.n, 'total', data.totalMessages, 'chars', S.chars, 'words', S.words);
  console.log('channels      :', data.channels.length, JSON.stringify(S.byKind), 'guilds', data.guilds.size);
  console.log('years         :', data.years.join(','), 'first', U.dateTime(S.first), 'last', U.dateTime(S.last));
  console.log('active days   :', d.activeDays, 'streak', d.streak.len, U.dayStr(d.streak.start), '→', U.dayStr(d.streak.end));
  console.log('busiest day   :', U.dayStr(d.busiestDay.day), d.busiestDay.n, 'peak hour', d.peakHour, 'peak dow', d.peakDow);
  console.log('top people    :', data.channels.filter(c => c.kind === 'dm').slice(0, 5).map(c => c.name + '(' + c.username + ')=' + c.count).join(' | '));
  console.log('groups        :', data.channels.filter(c => c.kind === 'group').map(c => c.name + '=' + c.count).join(' | '));
  console.log('guilds        :', Array.from(data.guilds.values()).map(g => g.name + '[' + g.channels.length + ']=' + g.count).join(' | '));
  console.log('top words     :', DR.stats.top(S, 'wordsMap', 8).map(x => x.join('=')).join(' '));
  console.log('top emoji     :', DR.stats.top(S, 'emojis', 8).map(x => x.join('=')).join(' '));
  console.log('custom emoji  :', DR.stats.top(S, 'custom', 4).map(x => x.join('=')).join(' '));
  console.log('domains       :', DR.stats.top(S, 'domains', 4).map(x => x.join('=')).join(' '));
  console.log('counters      :', 'att', S.att, 'links', S.links, 'gifs', S.gifs, 'caps', S.caps, 'laughs', S.laughs, 'q', S.questions, 'mentions', S.mentionN);
  console.log('longest msg   :', S.longestLen, 'chars');
  const A = data.activity;
  if (A) {
    console.log('activity      :', A.lines, 'events', A.counts.size, 'types', 'partial', A.partial, U.date(A.first), '→', U.date(A.last));
    console.log('top events    :', U.top(A.counts, 6).map(x => x.join('=')).join(' '));
    console.log('os / places   :', U.top(A.os, 4).map(x => x.join('=')).join(' '), '/', U.top(A.places, 3).map(x => x.join('=')).join(' '));
    console.log('reactions     :', U.top(A.reactions, 5).map(x => x.join('=')).join(' '));
    console.log('voice         :', v.count, 'sessions', U.dur(v.total), 'dm', U.dur(v.dmTotal), 'guild', U.dur(v.guildTotal), 'longest', v.longest ? U.dur(v.longest.d) : '-');
    console.log('voice top     :', U.top(v.byChannel, 4).map(x => DR.stats.voiceLabel(data, x[0], '').name + '=' + U.dur(x[1])).join(' | '));
  } else console.log('activity      : none');
  console.log('extras        :', 'payments', data.payments.length, 'connections', data.connections.length, 'friends', data.relationships.length, 'games', data.games.count);
  console.log('warnings      :', data.meta.warnings.length, data.meta.warnings.slice(0, 5));
  console.log('time          :', Date.now() - t0, 'ms');
  return data;
}

async function main() {
  const cmd = process.argv[2] || 'smoke';
  if (cmd === 'smoke') {
    await summarize(DR.source.fromVirtual(DR.demo.build(), 'demo'));
  } else if (cmd === 'export') {
    const out = process.argv[3];
    if (!out) throw new Error('usage: export <dir>');
    const lower = process.argv.includes('--old-style');
    const files = DR.demo.build();
    let n = 0;
    files.forEach(function (text, p) {
      if (lower) p = p.replace(/^(Messages|Account|Servers|Activity)\//, function (m) { return m.toLowerCase(); }).replace(/^messages\/c(\d+)\//, 'messages/$1/');
      const full = path.join(out, p);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, text, 'utf8');
      n++;
    });
    console.log('wrote', n, 'files to', out);
  } else if (cmd === 'zip') {
    await summarize(await DR.source.fromZip(fdBlob(process.argv[3])));
  } else if (cmd === 'folder') {
    // same shape as the FileList a folder picker gives the app
    const root = path.resolve(process.argv[3]);
    const files = [];
    (function walk(dir) {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isDirectory()) walk(full);
        else {
          const b = fdBlob(full);
          files.push({
            name: name, size: st.size, webkitRelativePath: path.basename(root) + '/' + path.relative(root, full).split(path.sep).join('/'),
            text: async function () { return Buffer.from(await b.arrayBuffer()).toString('utf8'); },
            stream: function () { return b.stream(); }
          });
        }
      }
    })(root);
    await summarize(DR.source.fromFileList(files));
  } else {
    throw new Error('unknown command ' + cmd);
  }
}
// explicit exit: the app's MessageChannel-based yield keeps Node's event loop alive otherwise
main().then(function () { process.exit(0); }).catch(function (e) { console.error('FAILED:', e); process.exit(1); });
