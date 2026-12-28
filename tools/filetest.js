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
  for (let i = 0; i < 600; i++) { await sleep(100); if (await evalJs('!!(window.DR && DR.data) && !document.getElementById("app").hidden')) { loaded = true; break; } if (await evalJs('!document.getElementById("landingError").hidden')) break; }
  if (!loaded) { console.log('LOAD FAILED:', await evalJs('document.getElementById("landingError").textContent')); }
  else {
    console.log('loaded    :', await evalJs('(function(){ var d = DR.data, v = DR.stats.voice(d, null); return JSON.stringify({ source: d.meta.kind + " " + d.meta.label, files: d.meta.files, messages: d.totalMessages, conversations: d.channels.length, servers: d.guilds.size, user: d.user.displayName, avatar: !!d.user.avatarUrl, events: d.activity && d.activity.lines, voiceSessions: v.count, voiceHours: Math.round(v.total / 3600), warnings: d.meta.warnings.length, hash: location.hash }); })()'));
    // visit every screen
    const sweep = await evalJs('(async function(){ var wait = function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }; var d = DR.data; var routes = ["#/overview","#/timeline","#/habits","#/people","#/servers","#/words","#/voice","#/activity","#/search?q=pizza","#/c/" + d.channels[0].id, "#/s/" + encodeURIComponent(Array.from(d.guilds.keys())[0])]; var out = []; for (var y of [null, d.years[1]]) { DR.setYear(y); for (var r of routes) { location.hash = r; await wait(350); var v = document.getElementById("view"); out.push((y || "all") + " " + r.slice(0, 22) + " -> " + document.getElementById("pageTitle").textContent + " [" + v.querySelectorAll(".card,.tile,.fact").length + " blocks, " + v.querySelectorAll("canvas").length + " charts]" + (/undefined|NaN|\\[object/.test(v.innerText) ? " BAD TEXT" : "") + (document.getElementById("toast").hidden ? "" : " TOAST:" + document.getElementById("toast").textContent)); } } DR.setYear(null); location.hash = "#/overview"; await wait(1500); return out.join("\\n"); })()');
    console.log(sweep);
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
