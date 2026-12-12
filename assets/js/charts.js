/* رسوم بيانية خفيفة بلا مكتبات خارجية.
   كل رسم عنصر <figure class="viz" data-viz="columns"> يحتوي على
   <script type="application/json"> فيه الإعداد:
   {
     "categories": ["2012", ...],          // تسميات المحور الأفقي
     "ticks": [0, 4, 8],                   // اختياري: فهارس التسميات الظاهرة
     "series": [{"name": "...", "color": "1" | "2" | "muted", "values": [..]}],
     "highlight": [11, 12],                // اختياري (لسلسلة واحدة): الأعمدة المُبرزة
     "highlightName": "...", "restName": "...",
     "ref": {"value": 167, "label": "..."},// اختياري: خط مرجعي
     "events": [{"at": 9, "label": "..."}],// اختياري: علامات أحداث
     "unit": "هكتار", "catLabel": "السنة"
   }
   النص الوارد من البيانات يُدرج دائماً عبر textContent. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var fmt = function (n) {
    if (n === null || n === undefined || isNaN(n)) return "غير متاح";
    return Math.round(n).toLocaleString("en-US");
  };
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
  function colorVar(c) {
    if (c === "2") return "var(--viz-2)";
    if (c === "muted") return "var(--viz-muted)";
    return "var(--viz-1)";
  }
  function niceMax(v) {
    if (v <= 0) return 1;
    var exp = Math.pow(10, Math.floor(Math.log10(v)));
    var f = v / exp;
    var steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    for (var i = 0; i < steps.length; i++) if (f <= steps[i]) return steps[i] * exp;
    return 10 * exp;
  }
  function tickStep(max) {
    var raw = max / 4;
    var exp = Math.pow(10, Math.floor(Math.log10(raw)));
    var f = raw / exp;
    var s = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return s * exp;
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

  function buildColumns(fig, cfg) {
    var plot = fig.querySelector(".viz__plot");
    var tip = h("div", "viz__tip", null, plot);
    tip.setAttribute("role", "status");
    var cats = cfg.categories, S = cfg.series, n = cats.length;
    var single = S.length === 1;
    var hl = {};
    (cfg.highlight || []).forEach(function (i) { hl[i] = true; });
    var totals = cats.map(function (_, i) {
      return S.reduce(function (a, s) { return a + (s.values[i] || 0); }, 0);
    });
    var maxV = Math.max.apply(null, totals.concat(cfg.ref ? [cfg.ref.value] : []));
    var active = -1;
    var svg = null, cols = [];

    function segColor(si, i) {
      if (single && cfg.highlight) return hl[i] ? "var(--viz-1)" : "var(--viz-muted)";
      return colorVar(S[si].color);
    }

    function showTip(i, cx, topY) {
      while (tip.firstChild) tip.removeChild(tip.firstChild);
      h("div", "viz__tip-head", (cfg.catPrefix || "") + cats[i], tip);
      S.forEach(function (s, si) {
        var row = h("div", "viz__tip-row", null, tip);
        var name = h("span", null, null, row);
        var key = h("i", null, null, name);
        key.style.background = segColor(si, i);
        name.appendChild(document.createTextNode(single ? (cfg.valueName || s.name) : s.name));
        h("b", null, fmt(s.values[i]), row);
      });
      if (!single) {
        var tr = h("div", "viz__tip-row", null, tip);
        h("span", null, "المجموع", tr);
        h("b", null, fmt(totals[i]), tr);
      }
      if (cfg.unit) h("div", null, cfg.unit, tip).style.opacity = ".75";
      tip.classList.add("is-on");
      var pw = plot.clientWidth, tw = tip.offsetWidth, th = tip.offsetHeight;
      var left = Math.max(0, Math.min(pw - tw, cx - tw / 2));
      var top = topY - th - 10;
      if (top < -th * 0.2) top = topY + 14;
      tip.style.left = left + "px";
      tip.style.top = top + "px";
    }
    function hideTip() { tip.classList.remove("is-on"); }
    function setActive(i) {
      if (active >= 0 && cols[active]) cols[active].g.classList.remove("is-active");
      active = i;
      if (i >= 0 && cols[i]) {
        cols[i].g.classList.add("is-active");
        showTip(i, cols[i].cx, cols[i].top);
      } else hideTip();
    }

    function render() {
      if (svg) plot.removeChild(svg);
      cols = [];
      var W = Math.max(280, plot.clientWidth);
      var H = W < 480 ? 230 : 280;
      var m = { t: 22, r: 8, b: 30, l: 46 };
      if (cfg.events) m.t = 40;
      var iw = W - m.l - m.r, ih = H - m.t - m.b;
      var yMax = niceMax(maxV * 1.04);
      var step = tickStep(yMax);
      var band = iw / n;
      var bw = Math.max(2, Math.min(24, band - (band > 8 ? 2 : 1)));
      var y = function (v) { return m.t + ih - (v / yMax) * ih; };
      svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img", tabindex: "0" });
      svg.setAttribute("aria-label", (cfg.title || "رسم بياني") + ". استخدم السهمين الأيمن والأيسر للتنقل بين الأعمدة، أو اعرض الجدول.");
      plot.insertBefore(svg, tip);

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
      if (cfg.ticks) { tickSet = {}; cfg.ticks.forEach(function (i) { tickSet[i] = true; }); }

      var maxI = totals.indexOf(Math.max.apply(null, totals));
      cats.forEach(function (c, i) {
        var x0 = m.l + i * band, cx = x0 + band / 2, bx = cx - bw / 2;
        var g = el("g", { class: "viz-col" }, svg);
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
        var direct = (i === maxI) || (single && hl[i] && n <= 20);
        if (direct && totals[i] > 0) {
          var vt = el("text", { class: "viz-val", x: cx, y: top - 6, "text-anchor": "middle" }, svg);
          vt.textContent = fmt(totals[i]);
        }
        var hit = el("rect", { class: "viz-hit", x: x0, y: m.t, width: band, height: ih + 4 }, g);
        hit.addEventListener("pointerenter", function () { setActive(i); });
        hit.addEventListener("pointermove", function () { if (active !== i) setActive(i); });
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
          var et = el("text", { class: "viz-event-label", x: ex + (onRight ? 5 : -5), y: m.t - 12 - (k % 2) * 13, "text-anchor": onRight ? "end" : "start", direction: "rtl" }, svg);
          et.textContent = e.label;
        });
      }
      svg.addEventListener("pointerleave", function () { setActive(-1); });
      svg.addEventListener("keydown", function (ev) {
        if (ev.key === "ArrowRight") { setActive(Math.min(n - 1, active + 1)); ev.preventDefault(); }
        else if (ev.key === "ArrowLeft") { setActive(Math.max(0, active < 0 ? n - 1 : active - 1)); ev.preventDefault(); }
        else if (ev.key === "Escape") setActive(-1);
      });
      svg.addEventListener("focus", function () { if (active < 0) setActive(maxI); });
      svg.addEventListener("blur", function () { setActive(-1); });
    }

    /* مفتاح الألوان: لسلسلتين فأكثر، أو لحالة الإبراز */
    var legend = fig.querySelector(".viz__legend");
    if (legend) {
      var items = [];
      if (single && cfg.highlight) {
        items.push([cfg.highlightName || "مُبرز", "var(--viz-1)"]);
        items.push([cfg.restName || "بقية السنوات", "var(--viz-muted)"]);
      } else if (!single) {
        S.forEach(function (s) { items.push([s.name, colorVar(s.color)]); });
      }
      items.forEach(function (it) {
        var li = h("li", null, null, legend);
        var key = h("span", "viz__key", null, li);
        key.style.background = it[1];
        li.appendChild(document.createTextNode(it[0]));
      });
      if (cfg.ref) {
        var li2 = h("li", null, null, legend);
        h("span", "viz__key viz__key--line", null, li2);
        li2.appendChild(document.createTextNode(cfg.ref.label + " (" + fmt(cfg.ref.value) + ")"));
      }
      if (!items.length && !cfg.ref) legend.hidden = true;
    }

    /* الجدول المقابل للرسم */
    var tw = fig.querySelector(".viz__table");
    if (tw) {
      var table = h("table", null, null, tw), thead = h("thead", null, null, table), trh = h("tr", null, null, thead);
      h("th", null, cfg.catLabel || "الفئة", trh);
      S.forEach(function (s) { h("th", "num", single ? (cfg.valueName || s.name) : s.name, trh); });
      if (!single) h("th", "num", "المجموع", trh);
      var tb = h("tbody", null, null, table);
      cats.forEach(function (c, i) {
        var tr = h("tr", null, null, tb);
        h("th", null, (cfg.tableLabels && cfg.tableLabels[i]) || c, tr).setAttribute("scope", "row");
        S.forEach(function (s) { h("td", "num", fmt(s.values[i]), tr); });
        if (!single) h("td", "num", fmt(totals[i]), tr);
      });
    }
    var btn = fig.querySelector(".viz__toggle");
    if (btn) {
      btn.addEventListener("click", function () {
        var toTable = fig.getAttribute("data-view") !== "table";
        fig.setAttribute("data-view", toTable ? "table" : "chart");
        btn.textContent = toTable ? "عرض الرسم" : "عرض الجدول";
        btn.setAttribute("aria-pressed", toTable ? "true" : "false");
        if (!toTable) render();
      });
    }

    render();
    var timer = null, lastW = plot.clientWidth;
    if ("ResizeObserver" in window) {
      new ResizeObserver(function () {
        if (Math.abs(plot.clientWidth - lastW) < 2) return;
        lastW = plot.clientWidth;
        clearTimeout(timer);
        timer = setTimeout(render, 80);
      }).observe(plot);
    }
  }

  function init() {
    var figs = document.querySelectorAll("figure.viz[data-viz]");
    Array.prototype.forEach.call(figs, function (fig) {
      var src = fig.querySelector('script[type="application/json"]');
      if (!src) return;
      var cfg;
      try { cfg = JSON.parse(src.textContent); } catch (e) { return; }
      if (!cfg || !cfg.categories) return;
      fig.setAttribute("data-view", "chart");
      if (fig.getAttribute("data-viz") === "columns") buildColumns(fig, cfg);
    });

    /* فلترة سجل المصادر حسب النوع */
    var row = document.querySelector("[data-filter-row]");
    if (row) {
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
