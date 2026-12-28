/* Recall — app shell: landing page, loading flow, navigation and routing. */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = DR.util, UI = DR.ui, C = DR.charts;
  const esc = U.esc;
  const $ = function (id) { return document.getElementById(id); };

  DR.state = { year: null };
  DR.data = null;

  const NAV = [
    ['overview', 'Overview', 'home'], ['recap', 'Recap', 'spark'], ['timeline', 'Timeline', 'calendar'], ['habits', 'Habits', 'clock'],
    ['people', 'People', 'users'], ['servers', 'Servers', 'server'], ['words', 'Words & emoji', 'type'],
    ['voice', 'Calls & voice', 'mic'], ['activity', 'Activity & account', 'activity'], ['search', 'Search', 'search']
  ];

  /* ------------------------------------------------------------- landing */
  function showError(msg) {
    const el = $('landingError');
    el.textContent = msg;
    el.hidden = false;
  }
  function show(which) {
    $('landing').hidden = which !== 'landing';
    $('loading').hidden = which !== 'loading';
    $('app').hidden = which !== 'app';
    document.body.classList.toggle('in-app', which === 'app');
  }

  const STEPS = [['open', 'Opening the package'], ['messages', 'Reading your messages'], ['stats', 'Crunching the numbers'], ['activity', 'Reading the activity log']];
  let loading = false;

  async function load(getSource) {
    if (loading) return;
    loading = true;
    $('landingError').hidden = true;
    const ctl = { skipActivity: false };
    const stepsEl = $('loadSteps'), bar = $('loadBar'), detail = $('loadDetail'), skip = $('skipActivity');
    stepsEl.innerHTML = STEPS.map(function (s) { return '<li data-s="' + s[0] + '">' + s[1] + '</li>'; }).join('');
    skip.hidden = true;
    bar.style.width = '0%';
    detail.textContent = '';
    show('loading');
    function step(name) {
      let seen = false;
      stepsEl.querySelectorAll('li').forEach(function (li) {
        const cur = li.getAttribute('data-s') === name;
        if (cur) seen = true;
        li.className = cur ? 'active' : seen ? '' : 'done';
      });
    }
    function progress(phase, frac, text) {
      const p = phase === 'scan' || phase === 'account' ? 'open' : phase;
      step(p);
      bar.style.width = (p === 'open' ? 4 : Math.max(2, Math.round((frac || 0) * 100))) + '%';
      if (text != null) detail.textContent = text;
    }
    skip.onclick = function () { ctl.skipActivity = true; skip.disabled = true; detail.textContent = 'Finishing up…'; };

    try {
      progress('scan', 0, 'Looking inside…');
      await U.tick();
      const source = await getSource();
      const data = await DR.parsePackage(source, progress, ctl);
      await DR.stats.build(data, progress);
      if (data.eventFiles.length) {
        skip.disabled = false;
        skip.hidden = false;
        progress('activity', 0, 'This is the big one. It can take a while for large packages.');
        await DR.parseActivity(data, progress, ctl);
        skip.hidden = true;
      }
      stepsEl.querySelectorAll('li').forEach(function (li) { li.className = 'done'; });
      bar.style.width = '100%';
      DR.data = data;
      start();
    } catch (e) {
      console.error(e);
      show('landing');
      showError(e && e.message ? e.message : 'Something went wrong while reading that package.');
    } finally {
      loading = false;
    }
  }
  DR.load = load;
  DR.loadFile = function (file) { return load(function () { return DR.source.fromZip(file); }); };
  DR.loadDemo = function () { return load(async function () { return DR.source.fromVirtual(DR.demo.build(), 'demo data'); }); };

  function initLanding() {
    const drop = $('drop'), zipInput = $('zipInput'), dirInput = $('dirInput');
    $('pickZip').addEventListener('click', function (e) { e.stopPropagation(); zipInput.click(); });
    $('pickFolder').addEventListener('click', function (e) { e.stopPropagation(); dirInput.click(); });
    drop.addEventListener('click', function () { zipInput.click(); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zipInput.click(); } });
    zipInput.addEventListener('change', function () {
      const f = zipInput.files && zipInput.files[0];
      zipInput.value = '';
      if (f) load(function () { return DR.source.fromZip(f); });
    });
    dirInput.addEventListener('change', function () {
      const files = Array.from(dirInput.files || []);
      dirInput.value = '';
      if (!files.length) return;
      if (files.length === 1 && /\.zip$/i.test(files[0].name)) load(function () { return DR.source.fromZip(files[0]); });
      else load(async function () { return DR.source.fromFileList(files); });
    });
    $('demoBtn').addEventListener('click', function () { DR.loadDemo(); });

    let depth = 0;
    window.addEventListener('dragenter', function (e) { e.preventDefault(); depth++; if (!$('landing').hidden) drop.classList.add('over'); });
    window.addEventListener('dragleave', function (e) { e.preventDefault(); depth = Math.max(0, depth - 1); if (!depth) drop.classList.remove('over'); });
    window.addEventListener('dragover', function (e) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = $('landing').hidden ? 'none' : 'copy'; });
    window.addEventListener('drop', function (e) {
      e.preventDefault();
      depth = 0;
      drop.classList.remove('over');
      if ($('landing').hidden || !e.dataTransfer) return;
      const resolve = DR.source.captureDrop(e.dataTransfer);
      load(resolve);
    });
  }

  /* ----------------------------------------------------------------- app */
  function start() {
    const data = DR.data;
    DR.state.year = null;
    const people = data.channels.filter(function (c) { return c.kind === 'dm'; }).length;
    $('navLinks').innerHTML = NAV.map(function (n) {
      const count = n[0] === 'people' ? people : n[0] === 'servers' ? data.guilds.size : 0;
      return '<a href="#/' + n[0] + '" data-nav="' + n[0] + '">' + UI.icon(n[2]) + '<span>' + n[1] + '</span>' + (count ? '<span class="count">' + U.compact(count) + '</span>' : '') + '</a>';
    }).join('');
    const u = data.user;
    $('navUser').innerHTML = UI.avatar(u.displayName, u.id || u.displayName, '', u.avatarUrl) +
      '<div class="who"><b>' + esc(u.displayName) + '</b><span>' + U.compact(data.totalMessages) + ' messages · ' + esc(data.meta.label) + '</span></div>';
    drawScopeBar();
    show('app');
    history.replaceState(null, '', '#/overview'); // a freshly loaded package always opens on the overview
    render(false);
    if (data.meta.warnings.length) UI.toast(U.plural(data.meta.warnings.length, 'file') + ' could not be read. Details are at the bottom of “Activity & account”.', 7000);
  }

  function drawScopeBar() {
    const data = DR.data;
    const y = DR.state.year;
    let h = '<button type="button" class="pill' + (y == null ? ' on' : '') + '" data-y="">All time</button>';
    data.years.forEach(function (yr) { h += '<button type="button" class="pill' + (y === yr ? ' on' : '') + '" data-y="' + yr + '">' + yr + '</button>'; });
    $('scopeBar').innerHTML = h;
  }
  DR.setYear = function (y) {
    DR.state.year = y == null ? null : y;
    drawScopeBar();
    render(true);
  };

  function parseHash() {
    let h = location.hash.replace(/^#\/?/, '');
    const query = {};
    const qi = h.indexOf('?');
    if (qi >= 0) {
      try { new URLSearchParams(h.slice(qi + 1)).forEach(function (v, k) { query[k] = v; }); } catch (e) { /* ignore */ }
      h = h.slice(0, qi);
    }
    const parts = h.split('/').filter(Boolean).map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } });
    return { name: parts[0] || 'overview', arg: parts[1] || '', query: query };
  }

  let token = 0;
  let current = null;
  async function render(keepScroll) {
    if (!DR.data) return;
    const my = ++token;
    const r = parseHash();
    const fn = DR.views[r.name] || DR.views.overview;
    const root = $('view');
    if (current && current.unmount) { try { current.unmount(); } catch (e) { /* ignore */ } }
    current = null;
    C.destroyAll();
    let out;
    try {
      out = fn(r);
      if (out && typeof out.then === 'function') {
        const timer = setTimeout(function () { if (my === token) root.innerHTML = '<div class="skeleton"></div><div class="skeleton" style="margin-top:16px;height:280px"></div>'; }, 140);
        try { out = await out; } finally { clearTimeout(timer); }
      }
    } catch (e) {
      console.error(e);
      out = { title: 'Something went wrong', html: '<div class="card">' + UI.empty('⚠️', 'This screen hit a problem', esc(e && e.message ? e.message : String(e))) + '</div>' };
    }
    if (my !== token) return;
    current = out;
    $('pageTitle').textContent = out.title || '';
    document.title = (out.title ? out.title + ' · ' : '') + 'Recall';
    const navName = out.nav || (DR.views[r.name] ? r.name : 'overview');
    document.querySelectorAll('#navLinks a').forEach(function (a) { a.classList.toggle('active', a.getAttribute('data-nav') === navName); });
    $('scopeBar').hidden = !!out.hideScope;
    root.innerHTML = out.html;
    root.removeAttribute('data-stale');
    UI.afterRender(root);
    if (!keepScroll) { $('main').scrollTop = 0; window.scrollTo(0, 0); }
    if (out.mount) {
      try { out.mount(root); } catch (e) { console.error(e); UI.toast('Part of this screen could not be drawn: ' + (e && e.message ? e.message : e)); }
    }
    const qi = $('quickInput');
    if (r.name !== 'search' && document.activeElement !== qi) qi.value = '';
  }
  DR.render = render;

  function initApp() {
    window.addEventListener('hashchange', function () { if (DR.data) render(false); });
    $('scopeBar').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-y]');
      if (!b) return;
      const v = b.getAttribute('data-y');
      DR.setYear(v === '' ? null : +v);
    });
    $('quickSearch').addEventListener('submit', function (e) {
      e.preventDefault();
      const q = $('quickInput').value.trim();
      location.hash = DR.vh.searchHref({ q: q });
      $('quickInput').blur();
    });
    $('reloadBtn').addEventListener('click', function () {
      history.replaceState(null, '', location.pathname + location.search);
      location.reload();
    });
    document.addEventListener('keydown', function (e) {
      if (!DR.data) return;
      const tag = (e.target && e.target.tagName) || '';
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') { e.preventDefault(); $('quickInput').focus(); }
    });
    window.addEventListener('error', function (e) { if (DR.data) UI.toast('Unexpected error: ' + (e && e.message ? e.message : 'unknown')); });
    window.addEventListener('unhandledrejection', function (e) { if (DR.data) UI.toast('Unexpected error: ' + (e && e.reason && e.reason.message ? e.reason.message : 'unknown')); });
  }

  function init() {
    UI.initTooltip();
    initLanding();
    initApp();
    show('landing');
    if (/[?&]demo\b/.test(location.search)) DR.loadDemo();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
