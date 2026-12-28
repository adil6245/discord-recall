/* Developer check (not needed to use the app): opens index.html straight from disk (file://) in a
 * headless Chrome or Edge with a throw-away profile, puts a real zip on the file input, and reports
 * what the app shows. This is the "double-click index.html and choose the zip" path, automated.
 *
 *   node --experimental-websocket tools/filetest.js <browser.exe> <package.zip> [screenshot.png]
 */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');

const exe = process.argv[2];
const zip = path.resolve(process.argv[3]);
const shot = process.argv[4] ? path.resolve(process.argv[4]) : '';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'recall-test-'));
const fileUrl = 'file:///' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/').replace(/ /g, '%20');

const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
  '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });

function getJson(url) {
  return new Promise(function (res, rej) {
    http.get(url, function (r) { let b = ''; r.on('data', function (c) { b += c; }); r.on('end', function () { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on('error', rej);
  });
}
const sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

async function main() {
  let targets = null;
  for (let i = 0; i < 60 && !targets; i++) { await sleep(250); try { targets = await getJson('http://127.0.0.1:' + port + '/json/list'); } catch (e) { /* not up yet */ } }
  if (!targets) throw new Error('browser did not start');
  const page = targets.find(function (t) { return t.type === 'page'; });
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(function (res, rej) { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const problems = [];
  ws.onmessage = function (ev) {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') problems.push('EXCEPTION ' + (m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push('LOG ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('CONSOLE ' + m.params.args.map(function (a) { return a.value || a.description; }).join(' '));
  };
  const send = function (method, params) { return new Promise(function (res, rej) { const i = ++id; pending.set(i, { res: res, rej: rej }); ws.send(JSON.stringify({ id: i, method: method, params: params || {} })); }); };
  const evalJs = async function (expr) {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    return r.result.value;
  };

  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('DOM.enable');
  await send('Page.navigate', { url: fileUrl });
  for (let i = 0; i < 80; i++) { await sleep(100); if (await evalJs('document.readyState === "complete" && !!(window.DR && DR.load)')) break; }
  const info = await evalJs('JSON.stringify({ href: location.href, protocol: location.protocol, ua: navigator.userAgent.replace(/.*(Chrome|Edg)\\/([\\d.]+).*/, "$1 $2"), chart: typeof Chart, landing: !document.getElementById("landing").hidden })');
  console.log('page      :', info);

  // real file input, real zip
  const doc = await send('DOM.getDocument');
  const node = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#zipInput' });
  await send('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [zip] });
  let loaded = false;
  const tLoad = Date.now();
  for (let i = 0; i < 6000; i++) { await sleep(100); if (await evalJs('!!(window.DR && DR.data) && !document.getElementById("app").hidden')) { loaded = true; break; } if (await evalJs('!document.getElementById("landingError").hidden')) break; }
  if (!loaded) { console.log('LOAD FAILED:', await evalJs('document.getElementById("landingError").textContent')); }
  else {
    // Summary and sweep print counts only: no names, no message text.
    console.log('loaded    :', 'in ' + ((Date.now() - tLoad) / 1000).toFixed(1) + ' s', await evalJs('(function(){ var d = DR.data, v = DR.stats.voice(d, null); return JSON.stringify({ source: d.meta.kind, files: d.meta.files, messages: d.totalMessages, conversations: d.channels.length, servers: d.guilds.size, hasUser: !!d.user.id, avatar: !!d.user.avatarUrl, years: d.years.length, events: d.activity && d.activity.lines, partial: d.activity && d.activity.partial, voiceSessions: v.count, voiceHours: Math.round(v.total / 3600), warnings: d.meta.warnings.length, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, hash: location.hash }); })()'));
    const all = process.env.SWEEP === 'all';
    const sweep = await evalJs('(async function(){' +
      'var wait = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };' +
      'var d = DR.data, view = document.getElementById("view"), title = document.getElementById("pageTitle"), toast = document.getElementById("toast");' +
      // only figures and headings are checked for broken values: message text may legitimately contain such words
      'function bad(){ var t = Array.from(view.querySelectorAll(".tile,.fact,.card-h,.hero,.rk .val,td.r")).map(function(e){ return e.innerText; }).join(" "); return /undefined|NaN|\\[object|Infinity/.test(t); }' +
      'var fixed = ["#/overview","#/timeline","#/habits","#/people","#/servers","#/words","#/voice","#/activity","#/search","#/search?q=the","#/search?link=1","#/search?file=1&where=dm"];' +
      'var bd = DR.stats.derive(d.S.all).busiestDay.day; fixed.push("#/recap", DR.vh.dayHref(bd), DR.vh.dayHref(bd, 21), DR.vh.dayHref(bd + 4000), DR.vh.monthHref(DR.vh.dayRange(bd).month), "#/month/1999-12", "#/voice?ch=" + d.channels[0].id);' +
      'var allDays = DR.stats.derive(d.S.all).days, stepD = Math.max(1, Math.ceil(allDays.length / 300)); var dayRoutes = allDays.filter(function(_, i){ return i % stepD === 0; }).map(function(x){ return DR.vh.dayHref(x); });' +
      'var monthRoutes = Array.from(d.S.all.byMonth.keys()).map(function(m){ return DR.vh.monthHref(m); });' +
      'var convs = d.channels.map(function(c){ return "#/c/" + encodeURIComponent(c.id); });' +
      'var servers = Array.from(d.guilds.keys()).map(function(g){ return "#/s/" + encodeURIComponent(g); });' +
      'var ALL = ' + (all ? 'true' : 'false') + ';' +
      'if (!ALL) { convs = convs.slice(0, 3); servers = servers.slice(0, 2); }' +
      'if (!ALL) { dayRoutes = dayRoutes.slice(0, 5); monthRoutes = monthRoutes.slice(0, 3); }' +
      'var out = { screens: 0, conversations: 0, servers: 0, days: 0, months: 0, problems: [], slowestMs: 0 };' +
      'var scopes = ALL ? [null] : [null, d.years[Math.floor(d.years.length / 2)]];' +
      'for (var si = 0; si < scopes.length; si++) { DR.setYear(scopes[si]); await wait(60);' +
      '  var groups = [["screens", fixed], ["conversations", convs], ["servers", servers], ["days", dayRoutes], ["months", monthRoutes]];' +
      '  for (var gi = 0; gi < groups.length; gi++) { var kind = groups[gi][0], list = groups[gi][1];' +
      '    for (var i = 0; i < list.length; i++) { var t0 = performance.now(); view.setAttribute("data-stale", "1"); location.hash = list[i];' +
      '      for (var k = 0; k < 400; k++) { await wait(15); if (!view.hasAttribute("data-stale") && !view.querySelector(".skeleton")) break; }' +
      '      await wait(kind === "screens" ? 250 : 20); var ms = performance.now() - t0; if (ms > out.slowestMs) out.slowestMs = Math.round(ms);' +
      '      out[kind]++; var tag = kind + " #" + i + (scopes[si] ? " (" + scopes[si] + ")" : "");' +
      '      if (title.textContent === "Something went wrong" || title.textContent === "Not found") out.problems.push(tag + ": " + title.textContent + " " + view.innerText.slice(0, 120));' +
      '      else if (bad()) out.problems.push(tag + ": broken value in figures");' +
      '      if (!toast.hidden && !/could not be read/.test(toast.textContent)) out.problems.push(tag + ": toast " + toast.textContent);' +
      '      if (!view.querySelector(".card,.tile,.recap")) out.problems.push(tag + ": empty screen");' +
      '    } } }' +
      'DR.setYear(null); location.hash = "#/overview"; await wait(800); return JSON.stringify(out); })()');
    console.log('sweep     :', sweep);
    if (shot) {
      const png = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(shot, Buffer.from(png.data, 'base64'));
      console.log('screenshot:', shot);
    }
    // extra screenshots: SHOTS='[["#/people", 600, "out.png"], ...]' (route, scroll offset, file)
    const extra = process.env.SHOTS ? JSON.parse(process.env.SHOTS) : [];
    for (const x of extra) {
      await evalJs('(async function(){ location.hash = ' + JSON.stringify(x[0]) + '; await new Promise(function(r){ setTimeout(r, 1600); }); var m = document.getElementById("main"); m.style.scrollBehavior = "auto"; m.scrollTop = ' + (+x[1] || 0) + '; await new Promise(function(r){ setTimeout(r, 400); }); return 1; })()');
      const png = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.resolve(x[2]), Buffer.from(png.data, 'base64'));
    }
  }
  console.log('problems  :', problems.length ? problems : 'none');
  ws.close();
}

main().catch(function (e) { console.error('FAILED:', e); process.exitCode = 1; }).finally(function () {
  try { proc.kill(); } catch (e) { /* ignore */ }
  setTimeout(function () { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* ignore */ } process.exit(process.exitCode || 0); }, 800);
});
