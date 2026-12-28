/* Recall — charts: thin wrappers over Chart.js plus HTML/SVG heatmaps. */
(function () {
  'use strict';
  const DR = (window.DR = window.DR || {});
  const U = DR.util;
  const C = (DR.charts = {});

  const COLORS = { s1: '#338ced', s2: '#e76624', s3: '#00a888', s4: '#d28e05', s5: '#e24d8b', s6: '#0aac23', s7: '#9887ef', s8: '#eb6263' };
  C.COLORS = COLORS;
  const GRID = '#252833';
  const SURFACE = '#15161d';
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const live = [];

  const hasChart = typeof Chart !== 'undefined';
  if (hasChart) {
    Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
    Chart.defaults.font.size = 12;
    Chart.defaults.color = '#a3a7b7';
    Chart.defaults.borderColor = GRID;
    if (reduced) Chart.defaults.animation = false;
  }

  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  const crosshair = {
    id: 'recallCrosshair',
    afterDatasetsDraw: function (chart) {
      const act = chart.tooltip && chart.tooltip.getActiveElements ? chart.tooltip.getActiveElements() : [];
      if (!act.length) return;
      const x = act[0].element.x;
      const area = chart.chartArea;
      const c = chart.ctx;
      c.save();
      c.beginPath();
      c.moveTo(x, area.top);
      c.lineTo(x, area.bottom);
      c.lineWidth = 1;
      c.strokeStyle = 'rgba(255,255,255,0.22)';
      c.stroke();
      c.restore();
    }
  };

  function tooltip(opts) {
    const fmt = opts.fmt || U.num;
    const unit = opts.unit ? ' ' + opts.unit : '';
    return {
      backgroundColor: '#0c0d12', borderColor: 'rgba(255,255,255,0.14)', borderWidth: 1,
      titleColor: '#eef0f6', bodyColor: '#c9ccd8', padding: 10, cornerRadius: 9, displayColors: false,
      titleFont: { weight: '600' },
      callbacks: {
        title: function (items) { return opts.titles && items.length ? opts.titles[items[0].dataIndex] : (items.length ? items[0].label : ''); },
        label: function (ctx) { return fmt(opts.horizontal ? ctx.parsed.x : ctx.parsed.y) + unit; }
      }
    };
  }

  function mount(el, config) {
    if (!el) return null;
    if (!hasChart) { el.innerHTML = '<div class="empty"><p>Charts could not be loaded (vendor/chart.umd.min.js is missing).</p></div>'; return null; }
    el.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    if (config._label) canvas.setAttribute('aria-label', config._label);
    delete config._label;
    el.appendChild(canvas);
    const chart = new Chart(canvas, config);
    live.push(chart);
    return chart;
  }
  C.destroyAll = function () {
    while (live.length) { try { live.pop().destroy(); } catch (e) { /* ignore */ } }
  };

  function yTicks(opts) {
    const f = opts.axisFmt || U.compact;
    return { callback: function (v) { return f(v); }, maxTicksLimit: 6, padding: 6 };
  }

  /** line/area chart for a time series */
  C.line = function (el, labels, values, opts) {
    opts = opts || {};
    const color = opts.color || COLORS.s1;
    return mount(el, {
      _label: opts.label || 'Line chart',
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          data: values, borderColor: color, borderWidth: 2, tension: 0.32, pointRadius: values.length <= 1 ? 4 : 0, pointHoverRadius: 5,
          pointBackgroundColor: color, pointHoverBackgroundColor: color, pointHoverBorderColor: SURFACE, pointHoverBorderWidth: 2,
          borderJoinStyle: 'round', borderCapStyle: 'round', fill: true,
          backgroundColor: function (ctx) {
            const area = ctx.chart.chartArea;
            if (!area) return rgba(color, 0.1);
            const g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
            g.addColorStop(0, rgba(color, 0.3));
            g.addColorStop(1, rgba(color, 0));
            return g;
          }
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: reduced ? false : { duration: 900, easing: 'easeOutQuart' },
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: tooltip(opts) },
        scales: {
          x: { grid: { display: false }, border: { color: '#3a3d4b' }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: opts.maxTicks || 9, padding: 4 } },
          y: { beginAtZero: true, grid: { color: GRID }, border: { display: false }, ticks: yTicks(opts) }
        },
        onHover: opts.onClick ? function (evt) { if (evt.native && evt.native.target) evt.native.target.style.cursor = 'pointer'; } : undefined,
        onClick: opts.onClick ? function (evt, els, chart) {
          const pts = chart.getElementsAtEventForMode(evt, 'index', { intersect: false }, false);
          if (pts.length) opts.onClick(pts[0].index);
        } : undefined
      },
      plugins: [crosshair]
    });
  };

  /** column chart (or horizontal bars with opts.horizontal) */
  C.bars = function (el, labels, values, opts) {
    opts = opts || {};
    const color = opts.color || COLORS.s1;
    const horizontal = !!opts.horizontal;
    const valAxis = { beginAtZero: true, grid: { color: GRID }, border: { display: false }, ticks: yTicks(opts) };
    const catAxis = { grid: { display: false }, border: { color: '#3a3d4b' }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: opts.maxTicks || 24, padding: 4 } };
    return mount(el, {
      _label: opts.label || 'Bar chart',
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          data: values, backgroundColor: color, hoverBackgroundColor: rgba(color, 0.78),
          borderRadius: 4, borderSkipped: horizontal ? 'left' : 'bottom', maxBarThickness: 24,
          categoryPercentage: 0.82, barPercentage: 0.9
        }]
      },
      options: {
        indexAxis: horizontal ? 'y' : 'x',
        responsive: true, maintainAspectRatio: false,
        animation: reduced ? false : { duration: 800, easing: 'easeOutQuart' },
        interaction: { mode: 'index', intersect: false, axis: horizontal ? 'y' : 'x' },
        plugins: { legend: { display: false }, tooltip: tooltip(opts) },
        scales: horizontal ? { x: valAxis, y: catAxis } : { x: catAxis, y: valAxis },
        onHover: opts.onClick ? function (evt, els) { if (evt.native && evt.native.target) evt.native.target.style.cursor = els.length ? 'pointer' : 'default'; } : undefined,
        onClick: opts.onClick ? function (evt, els, chart) {
          const pts = chart.getElementsAtEventForMode(evt, 'index', { intersect: false, axis: horizontal ? 'y' : 'x' }, false);
          if (pts.length) opts.onClick(pts[0].index);
        } : undefined
      }
    });
  };

  /* ---------------------------------------------------------- heat scale */
  const RAMP = ['#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7', '#cce3fd'];
  const ZERO = '#1b1d26';
  /** sequential colour for a 0..1 intensity on the dark surface (dim = low, bright = high) */
  C.heatColor = function (t) {
    if (!(t > 0)) return ZERO;
    const g = Math.pow(Math.min(1, t), 0.6);
    return RAMP[Math.min(RAMP.length - 1, Math.floor(g * RAMP.length))];
  };
  /** true when the heat colour for this intensity is light enough to need dark text on top */
  C.heatIsLight = function (t) { return t > 0 && Math.floor(Math.pow(Math.min(1, t), 0.6) * RAMP.length) >= 4; };
  C.heatLegend = function () {
    let h = '<div class="heat-legend"><span>Less</span><i style="background:' + ZERO + '"></i>';
    for (let i = 0; i < RAMP.length; i += 2) h += '<i style="background:' + RAMP[i] + '"></i>';
    return h + '<span>More</span></div>';
  };

  /**
   * hour-of-day x weekday heatmap.
   * arr: 168 values indexed [dow * 24 + hour] with dow 0 = Sunday.
   */
  C.hourDow = function (arr, opts) {
    opts = opts || {};
    const fmt = opts.fmt || function (v) { return U.num(v) + ' ' + (opts.unit || 'messages'); };
    let max = 0;
    for (let i = 0; i < 168; i++) if (arr[i] > max) max = arr[i];
    const order = [1, 2, 3, 4, 5, 6, 0];
    let h = '<div class="heat" role="img" aria-label="' + U.esc(opts.label || 'Activity by hour and weekday') + '"><span></span>';
    for (let hr = 0; hr < 24; hr++) h += '<span class="hl">' + (hr % 3 === 0 ? U.hourStr(hr) : '') + '</span>';
    let n = 0;
    for (let r = 0; r < 7; r++) {
      const d = order[r];
      h += '<span class="dl">' + U.DOWS[d] + '</span>';
      for (let hr = 0; hr < 24; hr++) {
        const v = arr[d * 24 + hr];
        h += '<i style="background:' + C.heatColor(max ? v / max : 0) + ';--i:' + (n++) + '" data-tip="' + U.esc(U.DOWS_LONG[d] + ' ' + U.hourStr(hr) + '\n' + fmt(v)) + '"></i>';
      }
    }
    return h + '</div>' + C.heatLegend();
  };

  /** GitHub-style calendar for one year. byDay: Map(dayNum -> value) */
  C.calendar = function (year, byDay, opts) {
    opts = opts || {};
    const fmt = opts.fmt || function (v) { return U.num(v) + ' ' + (v === 1 ? 'message' : 'messages'); };
    const first = Math.floor(Date.UTC(year, 0, 1) / 86400000);
    const last = Math.floor(Date.UTC(year, 11, 31) / 86400000);
    let max = 0;
    for (let d = first; d <= last; d++) { const v = byDay.get(d) || 0; if (v > max) max = v; }
    const cell = 13, gap = 3, left = 30, top = 18;
    // Monday-first rows
    const dow0 = (new Date(first * 86400000).getUTCDay() + 6) % 7;
    const weeks = Math.ceil((dow0 + (last - first + 1)) / 7);
    const W = left + weeks * (cell + gap);
    const H = top + 7 * (cell + gap);
    let s = '<div class="calwrap"><svg class="cal" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + U.esc('Daily activity in ' + year) + '">';
    ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].forEach(function (lb, i) {
      if (lb) s += '<text x="0" y="' + (top + i * (cell + gap) + 10) + '">' + lb + '</text>';
    });
    let lastMonth = -1;
    for (let d = first; d <= last; d++) {
      const idx = dow0 + (d - first);
      const col = Math.floor(idx / 7);
      const row = idx % 7;
      const dt = new Date(d * 86400000);
      const mo = dt.getUTCMonth();
      if (mo !== lastMonth) {
        // label sits over the first column that mostly belongs to the month
        s += '<text x="' + (left + (row > 3 ? col + 1 : col) * (cell + gap)) + '" y="10">' + U.MONTHS[mo] + '</text>';
        lastMonth = mo;
      }
      const v = byDay.get(d) || 0;
      s += '<rect x="' + (left + col * (cell + gap)) + '" y="' + (top + row * (cell + gap)) + '" width="' + cell + '" height="' + cell + '" rx="3" fill="' + C.heatColor(max ? v / max : 0) + '" data-tip="' + U.esc(U.dayStr(d, true) + '\n' + fmt(v)) + '"' + (opts.dayAttr ? ' data-day="' + d + '"' : '') + '/>';
    }
    return s + '</svg></div>' + C.heatLegend();
  };
})();
