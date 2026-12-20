/* رسوم بيانية خفيفة بلا مكتبات خارجية.
   كل رسم عنصر <figure class="viz" data-viz="columns|bars|lines"> يحتوي على
   <script type="application/json"> فيه الإعداد:
   {
     "categories": ["2012", ...],          // تسميات المحور
     "ticks": [0, 4, 8],                   // اختياري: فهارس التسميات الظاهرة
     "tickLabels": ["1/23", ...],          // اختياري: تسميات مختصرة للمحور
     "series": [{"name": "...", "color": "1|2|3|4|muted", "values": [..], "dash": false}],
     "highlight": [11, 12],                // اختياري (لسلسلة واحدة): الأعمدة المُبرزة
     "highlightName": "...", "restName": "...",
     "ref": {"value": 167, "label": "..."},// اختياري: خط مرجعي
     "events": [{"at": 9, "label": "..."}],// اختياري: علامات أحداث
     "band": [14, 16], "bandLabel": "...", // اختياري: نطاق مظلَّل بين فئتين
     "selected": [10, 20],                 // اختياري: الفئات المختارة (الباقي يبهت)
     "sync": "key",                        // اختياري: رسوم تتشارك المحور نفسه تُبرز العمود نفسه معاً
     "compact": true, "integer": true,     // اختياري: رسم قصير، ومحور بأعداد صحيحة
     "suffix": "%", "decimals": 1,         // اختياري: صيغة الأرقام
     "unit": "هكتار", "catLabel": "السنة"
   }
   الرسوم التفاعلية (المستكشف) تستدعي window.Viz.render(figure, type, cfg, handlers).
   النص الوارد من البيانات يُدرج دائماً عبر textContent. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var SYNC = {};
  /* لغة الصفحة: الإنجليزية تقلب اتجاه الأعمدة الأفقية ومحاذاة النصوص، وتبدّل نصوص الواجهة */
  var EN = document.documentElement.lang === "en";
  var L = EN ? {
    na: "n/a", category: "Category", total: "Total", chart: "Chart", highlighted: "Highlighted", otherYears: "Other years", others: "Others",
    showChart: "Show chart", showTable: "Show table", save: "Save image",
    ariaCols: ". Use the right and left arrow keys to move between columns, or show the table.",
    ariaBars: ". Use the up and down arrow keys to move between categories, or show the table.",
    ariaLines: ". Use the right and left arrow keys to move, or show the table."
  } : {
    na: "غير متاح", category: "الفئة", total: "المجموع", chart: "رسم بياني", highlighted: "مُبرز", otherYears: "بقية السنوات", others: "الباقي",
    showChart: "عرض الرسم", showTable: "عرض الجدول", save: "تنزيل صورة",
    ariaCols: ". استخدم السهمين الأيمن والأيسر للتنقل بين الأعمدة، أو اعرض الجدول.",
    ariaBars: ". استخدم السهمين الأعلى والأسفل للتنقل بين الفئات، أو اعرض الجدول.",
    ariaLines: ". استخدم السهمين الأيمن والأيسر للتنقل، أو اعرض الجدول."
  };
  function makeFmt(cfg) {
    var dec = cfg.decimals || 0, suf = cfg.suffix || "";
    return function (n) {
      if (n === null || n === undefined || isNaN(n)) return L.na;
      var v = dec ? (Math.round(n * Math.pow(10, dec)) / Math.pow(10, dec)).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: dec })
        : Math.round(n).toLocaleString("en-US");
      return v + suf;
    };
  }
  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function h(tag, cls, text, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function clear(n) { while (n && n.firstChild) n.removeChild(n.firstChild); }
  var COLORS = { "1": "var(--viz-1)", "2": "var(--viz-2)", "3": "var(--viz-3)", "4": "var(--viz-4)", muted: "var(--viz-muted)" };
  function colorVar(c) { return COLORS[c] || COLORS["1"]; }
  function niceMax(v) {
    if (v <= 0) return 1;
    var exp = Math.pow(10, Math.floor(Math.log10(v)));
    var f = v / exp;
    var steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    for (var i = 0; i < steps.length; i++) if (f <= steps[i]) return steps[i] * exp;
    return 10 * exp;
  }
  /* يخفّف التسميات المحددة سلفاً حين يضيق العرض، كي لا تتراكب على الهاتف */
  function thinTicks(ticks, iw, labels, anchor) {
    var longest = 1;
    ticks.forEach(function (i) { var t = String(labels[i] === undefined ? "" : labels[i]); if (t.length > longest) longest = t.length; });
    var room = Math.max(1, Math.floor(iw / (longest * 7 + 12)));
    var every = Math.max(1, Math.ceil(ticks.length / room));
    var set = {}, at = ticks.indexOf(anchor), off = at < 0 ? 0 : at % every;
    ticks.forEach(function (i, k) { if (k % every === off) set[i] = true; });
    return set;
  }

  function endName(name) { return String(name).split(" (")[0]; }

  function tickStep(max, integer) {
    var raw = max / 4;
    var exp = Math.pow(10, Math.floor(Math.log10(raw)));
    var f = raw / exp;
    var s = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * exp;
    return integer ? Math.max(1, Math.ceil(s)) : s;
  }
  /* مسار عمود: طرف البيانات مستدير (4px) والقاعدة مربعة */
  function barPath(x, y, w, hgt, roundTop) {
    var r = roundTop ? Math.min(4, w / 2, hgt) : 0;
    if (hgt <= 0) return "";
    return "M" + x + "," + (y + hgt) + "V" + (y + r) +
      (r ? "Q" + x + "," + y + " " + (x + r) + "," + y : "") +
      "H" + (x + w - r) +
      (r ? "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) : "") +
      "V" + (y + hgt) + "Z";
  }
  /* عمود أفقي يمتد من اليمين إلى اليسار: الطرف الأيسر مستدير */
  function hbarPath(xRight, y, w, hgt) {
    var r = Math.min(4, hgt / 2, w);
    if (w <= 0) return "";
    if (EN) {                                              // في الإنجليزية: من اليسار إلى اليمين، والطرف الأيمن مستدير
      var x1 = xRight + w;
      return "M" + xRight + "," + y + "H" + (x1 - r) + "Q" + x1 + "," + y + " " + x1 + "," + (y + r) +
        "V" + (y + hgt - r) + "Q" + x1 + "," + (y + hgt) + " " + (x1 - r) + "," + (y + hgt) + "H" + xRight + "Z";
    }
    var x0 = xRight - w;
    return "M" + xRight + "," + y + "H" + (x0 + r) + "Q" + x0 + "," + y + " " + x0 + "," + (y + r) +
      "V" + (y + hgt - r) + "Q" + x0 + "," + (y + hgt) + " " + (x0 + r) + "," + (y + hgt) + "H" + xRight + "Z";
  }

  function tipBox(plot) {
    var tip = h("div", "viz__tip", null, plot);
    tip.setAttribute("role", "status");
    return {
      node: tip,
      show: function (head, rows, foot, cx, topY) {
        clear(tip);
        h("div", "viz__tip-head", head, tip);
        rows.forEach(function (r) {
          var row = h("div", "viz__tip-row", null, tip);
          var name = h("span", null, null, row);
          if (r[2]) { var key = h("i", null, null, name); key.style.background = r[2]; }
          name.appendChild(document.createTextNode(r[0]));
          h("b", null, r[1], row);
        });
        if (foot) h("div", null, foot, tip).style.opacity = ".75";
        tip.classList.add("is-on");
        var pw = plot.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
        var left = Math.max(0, Math.min(pw - tw, cx - tw / 2));
        var top = topY - th - 10;
        if (top < -th * 0.2) top = topY + 14;
        tip.style.left = left + "px";
        tip.style.top = top + "px";
      },
      hide: function () { tip.classList.remove("is-on"); }
    };
  }
  function legendItems(fig, items, cfg, fmt) {
    var legend = fig.querySelector(".viz__legend");
    if (!legend) return;
    clear(legend);
    items.forEach(function (it) {
      var li = h("li", null, null, legend);
      var key = h("span", "viz__key" + (it[2] ? " viz__key--" + it[2] : ""), null, li);
      if (it[2] === "dash") key.style.borderTopColor = it[1]; else key.style.background = it[1];
      li.appendChild(document.createTextNode(it[0]));
    });
    if (cfg.ref) {
      var li2 = h("li", null, null, legend);
      h("span", "viz__key viz__key--line", null, li2);
      li2.appendChild(document.createTextNode(cfg.ref.label + " (" + fmt(cfg.ref.value) + ")"));
    }
    if (cfg.band && cfg.bandLabel) {
      var li3 = h("li", null, null, legend);
      h("span", "viz__key viz__key--band", null, li3);
      li3.appendChild(document.createTextNode(cfg.bandLabel));
    }
    legend.hidden = !legend.firstChild;
  }
  function dataTable(fig, cfg, fmt, single, totals) {
    var tw = fig.querySelector(".viz__table");
    if (!tw) return;
    clear(tw);
    var S = cfg.series;
    var table = h("table", null, null, tw), thead = h("thead", null, null, table), trh = h("tr", null, null, thead);
    h("th", null, cfg.catLabel || L.category, trh);
    S.forEach(function (s) { h("th", "num", single ? (cfg.valueName || s.name) : s.name, trh); });
    if (totals) h("th", "num", L.total, trh);
    var tb = h("tbody", null, null, table);
    cfg.categories.forEach(function (c, i) {
      var tr = h("tr", null, null, tb);
      h("th", null, (cfg.tableLabels && cfg.tableLabels[i]) || c, tr).setAttribute("scope", "row");
      S.forEach(function (s) { h("td", "num", fmt(s.values[i]), tr); });
      if (totals) h("td", "num", fmt(totals[i]), tr);
    });
  }
  function watch(fig, plot, render) {
    if (fig.__ro) { fig.__ro.disconnect(); fig.__ro = null; }
    var timer = null, lastW = plot.clientWidth;
    if ("ResizeObserver" in window) {
      fig.__ro = new ResizeObserver(function () {
        if (Math.abs(plot.clientWidth - lastW) < 2) return;
        lastW = plot.clientWidth;
        clearTimeout(timer);
        timer = setTimeout(render, 80);
      });
      fig.__ro.observe(plot);
    }
  }

  /* ------------------------------------------------------------ أعمدة رأسية (مفردة أو مكدَّسة) */
  function buildColumns(fig, cfg, on) {
    var plot = fig.querySelector(".viz__plot");
    clear(plot);
    var tip = tipBox(plot), fmt = makeFmt(cfg);
    var cats = cfg.categories, S = cfg.series, n = cats.length;
    var single = S.length === 1;
    var hl = {};
    (cfg.highlight || []).forEach(function (i) { hl[i] = true; });
    var totals = cats.map(function (_, i) {
      return S.reduce(function (a, s) { return a + (s.values[i] || 0); }, 0);
    });
    var maxV = Math.max.apply(null, totals.concat(cfg.ref ? [cfg.ref.value] : []).concat([0]));
    var active = -1, svg = null, cols = [];
    var sel = cfg.selected;

    function segColor(si, i) {
      if (single && cfg.highlight) return hl[i] ? "var(--viz-1)" : "var(--viz-muted)";
      return colorVar(S[si].color);
    }
    function showTip(i) {
      var rows = S.map(function (s, si) { return [single ? (cfg.valueName || s.name) : s.name, fmt(s.values[i]), segColor(si, i)]; });
      if (!single) rows.push([L.total, fmt(totals[i])]);
      tip.show((cfg.catPrefix || "") + cats[i], rows, cfg.unit, cols[i].cx, cols[i].top);
    }
    function setActive(i, fromSync) {
      if (active >= 0 && cols[active]) cols[active].g.classList.remove("is-active");
      active = i;
      if (i >= 0 && cols[i]) { cols[i].g.classList.add("is-active"); showTip(i); } else tip.hide();
      if (cfg.sync && !fromSync) (SYNC[cfg.sync] || []).forEach(function (o) { if (o.fig !== fig && o.fig.isConnected) o.set(i, true); });
    }
    if (cfg.sync) {
      SYNC[cfg.sync] = (SYNC[cfg.sync] || []).filter(function (o) { return o.fig !== fig && o.fig.isConnected; });
      SYNC[cfg.sync].push({ fig: fig, set: setActive });
    }

    function render() {
      if (svg) plot.removeChild(svg);
      cols = [];
      var W = Math.max(280, plot.clientWidth);
      var H = cfg.compact ? (W < 480 ? 130 : 150) : (W < 480 ? 230 : 280);
      var m = { t: 22, r: 8, b: 30, l: 46 };
      if (cfg.events) m.t = 40;
      var iw = W - m.l - m.r, ih = H - m.t - m.b;
      var yMax = niceMax(maxV * 1.04);
      if (cfg.integer) yMax = Math.max(2, Math.ceil(yMax));
      var step = tickStep(yMax, cfg.integer);
      var band = iw / n;
      var bw = Math.max(2, Math.min(24, band - (band > 8 ? 2 : 1)));
      var y = function (v) { return m.t + ih - (v / yMax) * ih; };
      svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", tabindex: "0" });
      svg.setAttribute("aria-label", (cfg.title || L.chart) + L.ariaCols);
      plot.insertBefore(svg, tip.node);

      if (cfg.band) {
        el("rect", { class: "viz-band", x: m.l + cfg.band[0] * band, y: m.t, width: (cfg.band[1] - cfg.band[0] + 1) * band, height: ih }, svg);
      }
      if (sel) {
        el("rect", { class: "viz-sel", x: m.l + sel[0] * band, y: m.t, width: Math.max(band, (sel[1] - sel[0] + 1) * band), height: ih }, svg);
      }
      for (var v = 0; v <= yMax + 1e-9; v += step) {
        el("line", { class: v === 0 ? "viz-axis" : "viz-grid", x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, svg);
        var t = el("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }, svg);
        t.textContent = fmt(v);
      }

      var labelEvery = 1;
      if (!cfg.ticks) {
        var maxLabels = Math.floor(iw / 44);
        labelEvery = Math.max(1, Math.ceil(n / maxLabels));
      }
      var tickSet = null;
      if (cfg.ticks) tickSet = thinTicks(cfg.ticks, iw, cfg.tickLabels || cats, cfg.tickAnchor);

      var maxI = totals.indexOf(Math.max.apply(null, totals));
      cats.forEach(function (c, i) {
        var x0 = m.l + i * band, cx = x0 + band / 2, bx = cx - bw / 2;
        var g = el("g", { class: "viz-col" + (sel && (i < sel[0] || i > sel[1]) ? " is-dim" : "") }, svg);
        var acc = 0, top = y(0);
        S.forEach(function (s, si) {
          var val = s.values[i] || 0;
          if (val <= 0) return;
          var y1 = y(acc + val), y0 = y(acc);
          var gap = (si > 0 && acc > 0) ? 2 : 0;
          var isTop = true;
          for (var k = si + 1; k < S.length; k++) if ((S[k].values[i] || 0) > 0) isTop = false;
          var hgt = Math.max(1, y0 - y1 - gap);
          var p = el("path", { class: "viz-bar", d: barPath(bx, y1, bw, hgt, isTop) }, g);
          p.style.fill = segColor(si, i);
          acc += val; top = y1;
        });
        var showLabel = tickSet ? tickSet[i] : (i % labelEvery === 0);
        if (showLabel) {
          var tx = el("text", { x: cx, y: H - m.b + 18, "text-anchor": "middle" }, svg);
          tx.textContent = (cfg.tickLabels && cfg.tickLabels[i]) || c;
        }
        /* تسمية مباشرة انتقائية: القيمة القصوى والأعمدة المُبرزة فقط */
        var direct = !cfg.compact && ((i === maxI) || (single && hl[i] && n <= 20));
        if (direct && totals[i] > 0) {
          var vt = el("text", { class: "viz-val", x: cx, y: top - 6, "text-anchor": "middle" }, svg);
          vt.textContent = fmt(totals[i]);
        }
        var hit = el("rect", { class: "viz-hit" + (on && on.pick ? " viz-hit--pick" : ""), x: x0, y: m.t, width: band, height: ih + 4 }, g);
        hit.addEventListener("pointerenter", function () { setActive(i); });
        hit.addEventListener("pointermove", function () { if (active !== i) setActive(i); });
        if (on && on.pick) hit.addEventListener("click", function () { on.pick(i); });
        cols.push({ g: g, cx: cx, top: top });
      });

      if (cfg.ref) {
        var ry = y(cfg.ref.value);
        el("line", { class: "viz-ref", x1: m.l, x2: W - m.r, y1: ry, y2: ry }, svg);
      }
      if (cfg.events) {
        cfg.events.forEach(function (e, k) {
          var ex = m.l + (e.at + 0.5) * band;
          el("line", { class: "viz-event", x1: ex, x2: ex, y1: m.t - 6, y2: m.t + ih }, svg);
          var onRight = ex < W * 0.55;
          var et = el("text", { class: "viz-event-label", x: ex + (onRight ? 5 : -5), y: m.t - 12 - (k % 2) * 13, "text-anchor": onRight === EN ? "start" : "end", direction: EN ? "ltr" : "rtl" }, svg);
          et.textContent = e.label;
        });
      }
      svg.addEventListener("pointerleave", function () { setActive(-1); });
      svg.addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowRight") { setActive(Math.min(n - 1, active + 1)); ev.preventDefault(); }
        else if (ev.key === "ArrowLeft") { setActive(Math.max(0, active < 0 ? n - 1 : active - 1)); ev.preventDefault(); }
        else if (ev.key === "Enter" && on && on.pick && active >= 0) on.pick(active);
        else if (ev.key === "Escape") setActive(-1);
      });
      svg.addEventListener("focus", function () { if (active < 0) setActive(maxI); });
      svg.addEventListener("blur", function () { setActive(-1); });
    }

    /* مفتاح الألوان: لسلسلتين فأكثر، أو لحالة الإبراز */
    var items = [];
    if (single && cfg.highlight) {
      items.push([cfg.highlightName || L.highlighted, "var(--viz-1)"]);
      items.push([cfg.restName || L.otherYears, "var(--viz-muted)"]);
    } else if (!single) {
      S.forEach(function (s) { items.push([s.name, colorVar(s.color)]); });
    }
    legendItems(fig, items, cfg, fmt);
    dataTable(fig, cfg, fmt, single, single ? null : totals);
    render();
    watch(fig, plot, render);
    return render;
  }

  /* ------------------------------------------------------------ أعمدة أفقية (فئات بأسماء طويلة) */
  function buildBars(fig, cfg, on) {
    var plot = fig.querySelector(".viz__plot");
    clear(plot);
    var tip = tipBox(plot), fmt = makeFmt(cfg);
    var cats = cfg.categories, s0 = cfg.series[0], n = cats.length;
    var hl = {};
    (cfg.highlight || []).forEach(function (i) { hl[i] = true; });
    var maxV = Math.max.apply(null, s0.values.concat([0]));
    var active = -1, svg = null, rows = [];
    function barColor(i) {
      if (cfg.colors && cfg.colors[i]) return colorVar(cfg.colors[i]);
      if (cfg.highlight) return hl[i] ? "var(--viz-1)" : "var(--viz-muted)";
      return colorVar(s0.color);
    }
    function setActive(i) {
      if (active >= 0 && rows[active]) rows[active].g.classList.remove("is-active");
      active = i;
      if (i >= 0 && rows[i]) {
        rows[i].g.classList.add("is-active");
        var extra = cfg.tipExtra && cfg.tipExtra[i] ? cfg.tipExtra[i] : null;
        var list = [[cfg.valueName || s0.name, fmt(s0.values[i]), barColor(i)]];
        if (extra) list.push(extra);
        tip.show(cats[i], list, cfg.unit, rows[i].cx, rows[i].y);
      } else tip.hide();
    }
    function render() {
      if (svg) plot.removeChild(svg);
      rows = [];
      var W = Math.max(280, plot.clientWidth);
      var labW = Math.min(190, Math.max(96, W * 0.34));
      var rowH = 26, m = EN ? { t: 6, r: 44, b: 26, l: labW } : { t: 6, r: labW, b: 26, l: 44 };
      var H = m.t + n * rowH + m.b;
      var iw = W - m.l - m.r;
      var xMax = niceMax(maxV * 1.04);
      if (cfg.integer) xMax = Math.max(2, Math.ceil(xMax));
      var step = tickStep(xMax, cfg.integer);
      var xr = EN ? m.l : W - m.r;                        // خط الأساس: عند اليمين بالعربية وعند اليسار بالإنجليزية
      var sgn = EN ? 1 : -1;
      var x = function (v) { return xr + sgn * (v / xMax) * iw; };
      svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", tabindex: "0" });
      svg.setAttribute("aria-label", (cfg.title || L.chart) + L.ariaBars);
      plot.insertBefore(svg, tip.node);
      for (var v = 0; v <= xMax + 1e-9; v += step) {
        el("line", { class: v === 0 ? "viz-axis" : "viz-grid", x1: x(v), x2: x(v), y1: m.t, y2: H - m.b }, svg);
        var t = el("text", { x: x(v), y: H - m.b + 16, "text-anchor": "middle" }, svg);
        t.textContent = fmt(v);
      }
      cats.forEach(function (c, i) {
        var y0 = m.t + i * rowH, bh = rowH - 8, val = s0.values[i] || 0;
        var g = el("g", { class: "viz-col" }, svg);
        var w = (val / xMax) * iw;
        if (val > 0) {
          var p = el("path", { class: "viz-bar", d: hbarPath(xr, y0 + 4, Math.max(1, w), bh) }, g);
          p.style.fill = barColor(i);
        }
        var lab = el("text", { class: "viz-cat", x: xr - sgn * 8, y: y0 + rowH / 2 + 4, "text-anchor": "end", direction: EN ? "ltr" : "rtl" }, g);
        lab.textContent = c;
        var vt = el("text", { class: "viz-val", x: xr + sgn * (w + 6), y: y0 + rowH / 2 + 4, "text-anchor": EN ? "start" : "end" }, g);
        vt.textContent = fmt(val);
        var hit = el("rect", { class: "viz-hit" + (on && on.pick ? " viz-hit--pick" : ""), x: 0, y: y0, width: W, height: rowH }, g);
        hit.addEventListener("pointerenter", function () { setActive(i); });
        if (on && on.pick) hit.addEventListener("click", function () { on.pick(i); });
        rows.push({ g: g, cx: xr + sgn * w / 2, y: y0 });
      });
      svg.addEventListener("pointerleave", function () { setActive(-1); });
      svg.addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowDown") { setActive(Math.min(n - 1, active + 1)); ev.preventDefault(); }
        else if (ev.key === "ArrowUp") { setActive(Math.max(0, active < 0 ? 0 : active - 1)); ev.preventDefault(); }
        else if (ev.key === "Enter" && on && on.pick && active >= 0) on.pick(active);
        else if (ev.key === "Escape") setActive(-1);
      });
      svg.addEventListener("blur", function () { setActive(-1); });
    }
    var items = [];
    if (cfg.highlight) {
      items.push([cfg.highlightName || L.highlighted, "var(--viz-1)"]);
      items.push([cfg.restName || L.others, "var(--viz-muted)"]);
    } else if (cfg.legend) {
      cfg.legend.forEach(function (it) { items.push([it[0], colorVar(it[1])]); });
    }
    legendItems(fig, items, cfg, fmt);
    dataTable(fig, cfg, fmt, true, null);
    render();
    watch(fig, plot, render);
    return render;
  }

  /* ------------------------------------------------------------ خطوط (سلاسل زمنية متعددة) */
  function buildLines(fig, cfg) {
    var plot = fig.querySelector(".viz__plot");
    clear(plot);
    var tip = tipBox(plot), fmt = makeFmt(cfg);
    var cats = cfg.categories, S = cfg.series, n = cats.length;
    var all = [];
    S.forEach(function (s) { s.values.forEach(function (v) { if (v !== null && v !== undefined) all.push(v); }); });
    var maxV = Math.max.apply(null, all.concat([0]));
    var active = -1, svg = null, cross = null, xs = [];
    function setActive(i) {
      active = i;
      if (i < 0 || !cross) { if (cross) cross.setAttribute("visibility", "hidden"); tip.hide(); return; }
      cross.setAttribute("x1", xs[i]); cross.setAttribute("x2", xs[i]); cross.setAttribute("visibility", "visible");
      var rows = [];
      S.forEach(function (s) { if (s.values[i] !== null && s.values[i] !== undefined) rows.push([s.name, fmt(s.values[i]), colorVar(s.color)]); });
      tip.show((cfg.catPrefix || "") + cats[i], rows, cfg.unit, xs[i], 30);
    }
    function render() {
      if (svg) plot.removeChild(svg);
      var W = Math.max(280, plot.clientWidth);
      var H = W < 480 ? 250 : 300;
      var endLab = W >= 520;
      /* هامش يتسع لأطول تسمية عند نهاية الخطوط (الاسم بلا ما بين القوسين) */
      var longest = 1;
      S.forEach(function (s) { var t = endName(s.name); if (t.length > longest) longest = t.length; });
      var m = { t: 16, r: endLab ? Math.min(Math.round(W * 0.34), Math.max(70, 30 + longest * 7)) : 12, b: 30, l: 46 };
      var iw = W - m.l - m.r, ih = H - m.t - m.b;
      var yMax = niceMax(maxV * 1.04), step = tickStep(yMax);
      var x = function (i) { return m.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw); };
      var y = function (v) { return m.t + ih - (v / yMax) * ih; };
      xs = cats.map(function (_, i) { return x(i); });
      svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", tabindex: "0" });
      svg.setAttribute("aria-label", (cfg.title || L.chart) + L.ariaLines);
      plot.insertBefore(svg, tip.node);
      for (var v = 0; v <= yMax + 1e-9; v += step) {
        el("line", { class: v === 0 ? "viz-axis" : "viz-grid", x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, svg);
        var t = el("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }, svg);
        t.textContent = fmt(v);
      }
      var tickSet = null, labelEvery = Math.max(1, Math.ceil(n / Math.floor(iw / 52)));
      if (cfg.ticks) tickSet = thinTicks(cfg.ticks, iw, cfg.tickLabels || cats, cfg.tickAnchor);
      cats.forEach(function (c, i) {
        if (tickSet ? !tickSet[i] : (i % labelEvery !== 0)) return;
        var tx = el("text", { x: x(i), y: H - m.b + 18, "text-anchor": "middle" }, svg);
        tx.textContent = (cfg.tickLabels && cfg.tickLabels[i]) || c;
      });
      cross = el("line", { class: "viz-cross", x1: 0, x2: 0, y1: m.t, y2: m.t + ih, visibility: "hidden" }, svg);
      var ends = [];
      S.forEach(function (s) {
        var d = "", pen = false, last = -1;
        s.values.forEach(function (val, i) {
          if (val === null || val === undefined) { pen = false; return; }
          d += (pen ? "L" : "M") + x(i).toFixed(1) + "," + y(val).toFixed(1);
          pen = true; last = i;
        });
        var p = el("path", { class: "viz-line" + (s.dash ? " viz-line--dash" : ""), d: d }, svg);
        p.style.stroke = colorVar(s.color);
        if (cfg.points) {
          s.values.forEach(function (val, i) {
            if (val === null || val === undefined) return;
            var c = el("circle", { class: "viz-dot", cx: x(i), cy: y(val), r: 4 }, svg);
            c.style.fill = colorVar(s.color);
          });
        }
        if (last >= 0) ends.push({ name: endName(s.name), yv: y(s.values[last]), x: x(last), color: colorVar(s.color) });
      });
      /* تسميات مباشرة عند نهاية كل خط، مع إبعاد المتراكبة عمودياً */
      if (endLab) {
        ends.sort(function (a, b) { return a.yv - b.yv; });
        for (var k = 1; k < ends.length; k++) if (ends[k].yv - ends[k - 1].yv < 14) ends[k].yv = ends[k - 1].yv + 14;
        ends.forEach(function (e) {
          var dot = el("circle", { cx: e.x, cy: e.yv, r: 0 }, svg); dot.style.fill = e.color;
          var mark = el("rect", { x: W - m.r + 6, y: e.yv - 1.5, width: 10, height: 3, rx: 1.5 }, svg);
          mark.style.fill = e.color;
          var tx = el("text", { class: "viz-end", x: W - m.r + 20, y: e.yv + 4, "text-anchor": "start" }, svg);
          tx.textContent = e.name;
        });
      }
      var hit = el("rect", { class: "viz-hit", x: m.l, y: m.t, width: iw, height: ih + 4 }, svg);
      function at(ev) {
        var r = svg.getBoundingClientRect();
        var px = (ev.clientX - r.left) * (W / r.width);
        var i = Math.round(((px - m.l) / iw) * (n - 1));
        return Math.max(0, Math.min(n - 1, i));
      }
      hit.addEventListener("pointermove", function (ev) { var i = at(ev); if (i !== active) setActive(i); });
      svg.addEventListener("pointerleave", function () { setActive(-1); });
      svg.addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowRight") { setActive(Math.min(n - 1, active + 1)); ev.preventDefault(); }
        else if (ev.key === "ArrowLeft") { setActive(Math.max(0, active < 0 ? n - 1 : active - 1)); ev.preventDefault(); }
        else if (ev.key === "Escape") setActive(-1);
      });
      svg.addEventListener("blur", function () { setActive(-1); });
    }
    legendItems(fig, S.map(function (s) { return [s.name, colorVar(s.color), s.dash ? "dash" : "bar"]; }), cfg, fmt);
    dataTable(fig, cfg, fmt, S.length === 1, null);
    render();
    watch(fig, plot, render);
    return render;
  }

  /* ------------------------------------------------------------ تنزيل الرسم صورةً (PNG) لاستخدامه في الورقة */
  var STYLE_PROPS = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "fill-opacity",
    "font-size", "font-weight", "font-family", "visibility"];
  function wrapText(ctx, text, maxW) {
    var words = String(text).split(/\s+/), lines = [], line = "";
    words.forEach(function (w) {
      var t = line ? line + " " + w : w;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
    });
    if (line) lines.push(line);
    return lines;
  }
  function exportPng(fig) {
    var svg = fig.querySelector(".viz__plot svg");
    if (!svg) return;
    fig.classList.add("viz--export");                        // ألوان الوضع الفاتح دائماً في الصورة
    var vb = svg.viewBox.baseVal, W = vb.width, H = vb.height;
    var clone = svg.cloneNode(true);
    var src = svg.querySelectorAll("*"), dst = clone.querySelectorAll("*");
    for (var i = 0; i < src.length; i++) {
      var cs = getComputedStyle(src[i]), st = "";
      for (var k = 0; k < STYLE_PROPS.length; k++) st += STYLE_PROPS[k] + ":" + cs.getPropertyValue(STYLE_PROPS[k]) + ";";
      dst[i].setAttribute("style", st);
      dst[i].removeAttribute("class");
    }
    var legend = [];
    Array.prototype.forEach.call(fig.querySelectorAll(".viz__legend li"), function (li) {
      var key = li.querySelector(".viz__key"), kc = key ? getComputedStyle(key) : null;
      var line = key && /--line|--dash/.test(key.className);
      legend.push({ text: li.textContent.trim(), color: kc ? (line ? kc.borderTopColor : kc.backgroundColor) : "#888", line: line });
    });
    fig.classList.remove("viz--export");
    clone.setAttribute("xmlns", NS); clone.setAttribute("width", W); clone.setAttribute("height", H);
    var title = (fig.querySelector(".viz__title") || {}).textContent || "";
    var sub = (fig.querySelector(".viz__sub") || {}).textContent || "";
    var note = (fig.querySelector(".viz__note") || {}).textContent || "";
    var scale = 2, pad = 18, font = getComputedStyle(document.body).fontFamily;
    var canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
    var CW = W + pad * 2;
    ctx.font = "13px " + font;
    var subLines = sub ? wrapText(ctx, sub, CW - pad * 2) : [];
    ctx.font = "bold 16px " + font;
    var titleLines = wrapText(ctx, title, CW - pad * 2);
    ctx.font = "11.5px " + font;
    var noteLines = note ? wrapText(ctx, note, CW - pad * 2) : [];
    ctx.font = "12.5px " + font;
    var legRows = [[]], lw = 0;
    legend.forEach(function (it) {
      var w = ctx.measureText(it.text).width + 34;
      if (lw + w > CW - pad * 2 && legRows[legRows.length - 1].length) { legRows.push([]); lw = 0; }
      legRows[legRows.length - 1].push({ it: it, w: w }); lw += w;
    });
    if (!legend.length) legRows = [];
    var headH = pad + titleLines.length * 24 + subLines.length * 19 + legRows.length * 22 + 10;
    var footH = noteLines.length * 17 + (noteLines.length ? 12 : 0) + pad;
    canvas.width = CW * scale; canvas.height = (headH + H + footH) * scale;
    ctx.scale(scale, scale);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, CW, headH + H + footH);
    ctx.direction = EN ? "ltr" : "rtl"; ctx.textAlign = EN ? "left" : "right"; ctx.textBaseline = "alphabetic";
    var edge = EN ? pad : CW - pad, dirSign = EN ? 1 : -1;
    var yy = pad + 16;
    ctx.fillStyle = "#1d1b18"; ctx.font = "bold 16px " + font;
    titleLines.forEach(function (l) { ctx.fillText(l, edge, yy); yy += 24; });
    ctx.fillStyle = "#57524a"; ctx.font = "13px " + font; yy -= 4;
    subLines.forEach(function (l) { ctx.fillText(l, edge, yy); yy += 19; });
    ctx.font = "12.5px " + font; yy += 4;
    legRows.forEach(function (row) {
      var xx = edge;
      row.forEach(function (c) {
        var kw = c.it.line ? 18 : 12;
        ctx.fillStyle = c.it.color;
        if (c.it.line) ctx.fillRect(EN ? xx : xx - kw, yy - 5, kw, 2); else ctx.fillRect(EN ? xx : xx - kw, yy - 10, kw, 12);
        ctx.fillStyle = "#57524a";
        ctx.fillText(c.it.text, xx + dirSign * (c.it.line ? 24 : 18), yy);
        xx += dirSign * c.w;
      });
      yy += 22;
    });
    var img = new Image();
    var data = new XMLSerializer().serializeToString(clone);
    var url = URL.createObjectURL(new Blob([data], { type: "image/svg+xml;charset=utf-8" }));
    img.onload = function () {
      ctx.drawImage(img, pad, headH, W, H);
      URL.revokeObjectURL(url);
      ctx.fillStyle = "#6b655c"; ctx.font = "11.5px " + font;
      var ny = headH + H + 18;
      noteLines.forEach(function (l) { ctx.fillText(l, edge, ny); ny += 17; });
      canvas.toBlob(function (blob) {
        if (!blob) return;
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = (fig.getAttribute("data-name") || "chart") + ".png";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      }, "image/png");
    };
    img.onerror = function () { URL.revokeObjectURL(url); };
    img.src = url;
  }

  /* ------------------------------------------------------------ التهيئة */
  var BUILD = { columns: buildColumns, bars: buildBars, lines: buildLines };
  function wire(fig) {
    if (fig.__wired) return;
    fig.__wired = true;
    var btn = fig.querySelector(".viz__toggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var toTable = fig.getAttribute("data-view") !== "table";
        fig.setAttribute("data-view", toTable ? "table" : "chart");
        btn.textContent = toTable ? L.showChart : L.showTable;
        btn.setAttribute("aria-pressed", toTable ? "true" : "false");
        if (!toTable && fig.__render) fig.__render();
      });
    }
    var save = fig.querySelector(".viz__save");
    if (save) save.addEventListener("click", function () { exportPng(fig); });
  }
  function renderFig(fig, type, cfg, on) {
    if (!cfg || !cfg.categories || !BUILD[type]) return;
    if (!fig.getAttribute("data-view")) fig.setAttribute("data-view", "chart");
    var title = fig.querySelector(".viz__title");
    if (title && cfg.title) title.textContent = cfg.title;
    var sub = fig.querySelector(".viz__sub");
    if (sub && cfg.sub !== undefined) { sub.textContent = cfg.sub; sub.hidden = !cfg.sub; }
    wire(fig);
    fig.__render = BUILD[type](fig, cfg, on);
  }
  /* هيكل رسم فارغ يملؤه المستكشف التفاعلي */
  function skeleton(name, extraClass) {
    var fig = h("figure", "viz" + (extraClass ? " " + extraClass : ""));
    fig.setAttribute("data-view", "chart");
    if (name) fig.setAttribute("data-name", name);
    var head = h("div", "viz__head", null, fig), box = h("div", null, null, head);
    h("h3", "viz__title", "", box);
    h("p", "viz__sub", "", box).hidden = true;
    var acts = h("div", "viz__actions", null, head);
    var t = h("button", "viz__toggle", L.showTable, acts); t.type = "button"; t.setAttribute("aria-pressed", "false");
    var s = h("button", "viz__toggle viz__save", L.save, acts); s.type = "button";
    h("ul", "viz__legend", null, fig);
    h("div", "viz__plot", null, fig);
    h("div", "viz__table", null, fig);
    h("p", "viz__note", "", fig);
    return fig;
  }
  window.Viz = { render: renderFig, skeleton: skeleton };

  function init() {
    var figs = document.querySelectorAll("figure.viz[data-viz]");
    Array.prototype.forEach.call(figs, function (fig) {
      if (fig.__wired) return;
      var src = fig.querySelector('script[type="application/json"]');
      if (!src) return;
      var cfg;
      try { cfg = JSON.parse(src.textContent); } catch (e) { return; }
      renderFig(fig, fig.getAttribute("data-viz"), cfg);
    });

    /* فلترة سجل المصادر حسب النوع */
    var row = document.querySelector("[data-filter-row]");
    if (row && !row.__wired) {
      row.__wired = true;
      row.addEventListener("click", function (ev) {
        var b = ev.target.closest("button[data-filter]");
        if (!b) return;
        var f = b.getAttribute("data-filter");
        Array.prototype.forEach.call(row.querySelectorAll("button"), function (x) {
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        Array.prototype.forEach.call(document.querySelectorAll("[data-source-type]"), function (s) {
          s.hidden = !(f === "all" || s.getAttribute("data-source-type") === f);
        });
      });
    }
  }
  // تُستدعى أيضاً بعد فتح صفحة مقفلة (assets/js/evidence.js).
  window.VizInit = init;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
