/* رسوم بيانية خفيفة بلا مكتبات خارجية.
   كل رسم عنصر <figure class="viz" data-viz="columns|combo|bars|lines|multiples|picker|strip"> يحتوي على
   <script type="application/json"> فيه الإعداد. الإعداد مكتفٍ بذاته: يجوز أن يحمل type و title و sub و note،
   فيكفي window.Viz.render(figure, cfg.type, cfg) لرسمه في أي صفحة.
   {
     "type": "columns", "title": "...", "sub": "...", "note": "...",   // اختياري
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
     "unit": "هكتار", "catLabel": "السنة",
     "grouped": true,                      // columns و bars: السلاسل متجاورة بدل التكديس (bars: "stacked": true للتكديس)
     "targets": {"name": "...", "values": [..]},   // columns: شرطة أفقية لكل فئة على المحور نفسه (متوسط مرجعي مثلاً)
     "tableExtra": [{"name": "...", "values": [..], "decimals": 1, "suffix": "%"}],   // أعمدة تظهر في الجدول فقط
     "labels": "above"                     // bars: اسم الفئة فوق العمود (للأسماء الطويلة)
   }
   النوع combo (أعمدة مع علامات أحداث على المحور الأفقي نفسه، بمقياس رأسي واحد):
     إعداد columns نفسه، مع "events": {"name": "...", "values": [عدد لكل فئة، و0 بلا علامة],
                                        "parts": [{"name": "...", "values": [..]}]}   // parts اختياري: تفصيل يظهر في التلميح والجدول
     والخطوط الرأسية للأحداث تُكتب عندها في "markers": [{"at": 9, "label": "..."}].
   النوع multiples (شبكة رسوم صغيرة بمقياس واحد):
     {"categories": [..], "series": [{"name": "...", "color": "1"}], "events": {"name": "..."}, "panelLabel": "القرية",
      "panels": [{"name": "...", "values": [..], "marks": [..]}]}
   النوع strip (شريط زمني: صف لكل فئة ودائرة لكل سجل):
     {"categories": [أسماء الصفوف], "span": عدد الأيام, "xticks": [{"at": يوم, "label": "..."}], "series": [{"name": "...", "color": "3"}],
      "points": [[صف, يوم, عدد, فهرس السلسلة, "نص التاريخ"]], "sizeName": "...", "table": {"cols": [..], "rows": [[..]]}}
   النوع picker (قائمة اختيار تعيد رسم combo واحد)، والخيار قد يحمل محوره الخاص (categories و tickLabels و ticks):
     {"categories": [..], "series": [{"name": "...", "color": "1"}], "events": {"name": "..."}, "pickLabel": "القرية",
      "groups": ["..."], "stats": ["..."], "selected": "id",
      "options": [{"id": "...", "name": "...", "g": 0, "v": [[فهرس, قيمة]], "e": [[فهرس, عدد]], "s": [..]}]}
   الرسوم التفاعلية تستدعي window.Viz.render(figure, type, cfg, handlers)، و window.Viz.skeleton(name) يبني هيكلاً فارغاً،
   و window.Viz.png(figure) يعيد Promise برابط data: لصورة PNG (العنوان والمفتاح والرسم والمصدر).
   جدول بلا رسم: <figure class="viz viz--table" data-view="none"> وفيه زر .viz__toggle و .viz__table.
   النص الوارد من البيانات يُدرج دائماً عبر textContent. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var SYNC = {};
  /* لغة الصفحة: الإنجليزية تقلب اتجاه الأعمدة الأفقية ومحاذاة النصوص، وتبدّل نصوص الواجهة */
  var EN = document.documentElement.lang === "en";
  var L = EN ? {
    na: "n/a", category: "Category", total: "Total", chart: "Chart", highlighted: "Highlighted", otherYears: "Other years", others: "Others",
    showChart: "Show chart", showTable: "Show table", hideTable: "Hide table", save: "Save image",
    ariaCols: ". Use the right and left arrow keys to move between columns, or show the table.",
    ariaBars: ". Use the up and down arrow keys to move between categories, or show the table.",
    ariaLines: ". Use the right and left arrow keys to move, or show the table."
  } : {
    na: "غير متاح", category: "الفئة", total: "المجموع", chart: "رسم بياني", highlighted: "مُبرز", otherYears: "بقية السنوات", others: "الباقي",
    showChart: "عرض الرسم", showTable: "عرض الجدول", hideTable: "إخفاء الجدول", save: "تنزيل صورة",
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
  var COLORS = { "1": "var(--viz-1)", "2": "var(--viz-2)", "3": "var(--viz-3)", "4": "var(--viz-4)", "5": "var(--viz-5)",
    muted: "var(--viz-muted)", ink: "var(--ink)" };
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
  function hbarPath(xRight, y, w, hgt, square) {
    var r = square ? 0 : Math.min(4, hgt / 2, w);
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

  function diamond(cx, cy, r) {
    return "M" + cx + "," + (cy - r) + "L" + (cx + r) + "," + cy + "L" + cx + "," + (cy + r) + "L" + (cx - r) + "," + cy + "Z";
  }
  /* علامات الأحداث في combo: events كائن {name, values}. القائمة [{at, label}] تبقى خطوطاً رأسية كما كانت */
  function marksOf(cfg) { return cfg.marks || (cfg.events && !Array.isArray(cfg.events) ? cfg.events : null); }
  function linesOf(cfg) { return Array.isArray(cfg.events) ? cfg.events : (cfg.markers || null); }
  function intFmt(n) { return (n === null || n === undefined) ? "" : Math.round(n).toLocaleString("en-US"); }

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
      if (it[2] === "dash" || it[2] === "target") key.style.borderTopColor = it[1]; else key.style.background = it[1];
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
    var S = cfg.series, X = extraCols(cfg);
    var table = h("table", null, null, tw), thead = h("thead", null, null, table), trh = h("tr", null, null, thead);
    h("th", null, cfg.catLabel || L.category, trh);
    S.forEach(function (s) { h("th", "num", single ? (cfg.valueName || s.name) : s.name, trh); });
    if (totals) h("th", "num", L.total, trh);
    X.forEach(function (x) { h("th", x.text ? null : "num", x.name, trh); });
    var tb = h("tbody", null, null, table);
    cfg.categories.forEach(function (c, i) {
      var tr = h("tr", null, null, tb);
      h("th", null, (cfg.tableLabels && cfg.tableLabels[i]) || c, tr).setAttribute("scope", "row");
      S.forEach(function (s) { h("td", "num", fmt(s.values[i]), tr); });
      if (totals) h("td", "num", fmt(totals[i]), tr);
      X.forEach(function (x) { h("td", x.text ? null : "num", x.fmt(x.values[i]), tr); });
    });
  }
  /* أعمدة إضافية في الجدول: الشرطات المرجعية، وعلامات الأحداث وتفصيلها، وما يرد في tableExtra */
  function extraCols(cfg) {
    var X = [], mk = marksOf(cfg);
    function add(name, values, o) {
      o = o || {};
      var f = makeFmt({ decimals: o.decimals === undefined ? cfg.decimals : o.decimals, suffix: o.suffix || "" });
      X.push({ name: name, values: values || [], text: !!o.text, fmt: function (v) {
        if (typeof v === "string") return v;
        if (v === null || v === undefined) return o.text ? "" : L.na;
        return f(v);
      } });
    }
    if (cfg.targets) add(cfg.targets.name, cfg.targets.values);
    if (mk) {
      add(mk.name, mk.values, { decimals: 0 });
      (mk.parts || []).forEach(function (p) { add(p.name, p.values, { decimals: 0 }); });
    }
    (cfg.tableExtra || []).forEach(function (x) { add(x.name, x.values, x); });
    return X;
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

  /* ------------------------------------------------------------ أعمدة رأسية (مفردة أو مكدَّسة أو متجاورة)، ومعها combo */
  var LANE = 34;                                             // ارتفاع شريط علامات الأحداث فوق الأعمدة
  function buildColumns(fig, cfg, on) {
    var plot = fig.querySelector(".viz__plot");
    clear(plot);
    var tip = tipBox(plot), fmt = makeFmt(cfg);
    var cats = cfg.categories, S = cfg.series, n = cats.length;
    var single = S.length === 1, grouped = !!cfg.grouped && !single;
    var marks = marksOf(cfg), evs = linesOf(cfg), targets = cfg.targets || null;
    var markColor = colorVar((marks && marks.color) || "ink");
    var hl = {};
    (cfg.highlight || []).forEach(function (i) { hl[i] = true; });
    var totals = cats.map(function (_, i) {
      return S.reduce(function (a, s) { return a + (s.values[i] || 0); }, 0);
    });
    var tops = grouped ? cats.map(function (_, i) {
      return S.reduce(function (a, s) { return Math.max(a, s.values[i] || 0); }, 0);
    }) : totals;
    var maxV = Math.max.apply(null, tops.concat(cfg.ref ? [cfg.ref.value] : [])
      .concat(targets ? targets.values.map(function (v) { return v || 0; }) : []).concat([0]));
    var active = -1, svg = null, cols = [];
    var sel = cfg.selected;

    function segColor(si, i) {
      if (single && cfg.highlight) return hl[i] ? "var(--viz-1)" : "var(--viz-muted)";
      return colorVar(S[si].color);
    }
    function showTip(i) {
      var rows = S.map(function (s, si) { return [single ? (cfg.valueName || s.name) : s.name, fmt(s.values[i]), segColor(si, i)]; });
      if (!single && !grouped) rows.push([L.total, fmt(totals[i])]);
      if (targets) rows.push([targets.name, fmt(targets.values[i])]);
      if (marks) {
        rows.push([marks.name, intFmt(marks.values[i] || 0)]);
        (marks.parts || []).forEach(function (p) { if (p.values[i]) rows.push([p.name, intFmt(p.values[i]), p.color ? colorVar(p.color) : null]); });
      }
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
      var H = (cfg.compact ? (W < 480 ? 130 : 150) : (W < 480 ? 230 : 280)) + (marks ? LANE : 0);
      /* تسميات الخطوط الزمنية: كل تسمية في أول صف لا تتراكب فيه مع غيرها، فيزيد عدد الصفوف حين تضيق الشاشة */
      var evPlace = [], evRows = [];
      if (evs) {
        var band0 = (W - 46 - 8) / n;
        evs.forEach(function (e) {
          var ex0 = 46 + (e.at + 0.5) * band0, wEst = String(e.label).length * 5.8 + 6;
          var right = ex0 < W * 0.55;
          if (right && ex0 + 5 + wEst > W && ex0 - 5 - wEst >= 0) right = false;
          else if (!right && ex0 - 5 - wEst < 0 && ex0 + 5 + wEst <= W) right = true;
          var x0 = right ? ex0 + 5 : ex0 - 5 - wEst, x1 = x0 + wEst, r = 0;
          while (evRows[r] && evRows[r].some(function (p) { return x0 < p[1] + 4 && x1 > p[0] - 4; })) r++;
          (evRows[r] = evRows[r] || []).push([x0, x1]);
          evPlace.push({ right: right, row: r });
        });
      }
      H += Math.max(0, evRows.length - 2) * 13;
      var m = { t: 22 + (evs ? Math.max(5, evRows.length * 13 - 8) : 0) + (marks ? LANE : 0), r: 8, b: 30, l: 46 };
      var iw = W - m.l - m.r, ih = H - m.t - m.b;
      var yMax = niceMax(maxV * (marks ? 1.14 : 1.04));     // مع العلامات: فسحة فوق أعلى عمود لتسمية القيمة
      if (cfg.integer) yMax = Math.max(2, Math.ceil(yMax));
      var step = tickStep(yMax, cfg.integer);
      var band = iw / n;
      var bw = Math.max(2, Math.min(24, band - (band > 8 ? 2 : 1)));
      var k = grouped ? S.length : 1;
      var gw = grouped ? Math.max(k * 2, Math.min(k * 16 + (k - 1) * 2, band - (band > 14 ? 6 : 2))) : bw;
      var gg = grouped && gw / k >= 6 ? 2 : 1;
      var sw = grouped ? Math.max(1.5, (gw - (k - 1) * gg) / k) : bw;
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
      var laneY = m.t - LANE + 20;                           // مركز العلامات
      if (marks) el("line", { class: "viz-lane", x1: m.l, x2: W - m.r, y1: m.t - 3, y2: m.t - 3 }, svg);

      var labelEvery = 1;
      if (!cfg.ticks) {
        var maxLabels = Math.floor(iw / 44);
        labelEvery = Math.max(1, Math.ceil(n / maxLabels));
      }
      var tickSet = null;
      if (cfg.ticks) tickSet = thinTicks(cfg.ticks, iw, cfg.tickLabels || cats, cfg.tickAnchor);

      var maxI = tops.indexOf(Math.max.apply(null, tops));
      var lastCount = -1e9;
      cats.forEach(function (c, i) {
        var x0 = m.l + i * band, cx = x0 + band / 2, bx = cx - bw / 2;
        var g = el("g", { class: "viz-col" + (sel && (i < sel[0] || i > sel[1]) ? " is-dim" : "") }, svg);
        var acc = 0, top = y(0);
        S.forEach(function (s, si) {
          var val = s.values[i] || 0;
          if (val <= 0) return;
          var p;
          if (grouped) {
            var gy = y(val);
            p = el("path", { class: "viz-bar", d: barPath(cx - gw / 2 + si * (sw + gg), gy, sw, Math.max(1, y(0) - gy), true) }, g);
            if (gy < top) top = gy;
          } else {
            var y1 = y(acc + val), y0 = y(acc);
            var gap = (si > 0 && acc > 0) ? 2 : 0;
            var isTop = true;
            for (var q = si + 1; q < S.length; q++) if ((S[q].values[i] || 0) > 0) isTop = false;
            p = el("path", { class: "viz-bar", d: barPath(bx, y1, bw, Math.max(1, y0 - y1 - gap), isTop) }, g);
            acc += val; top = y1;
          }
          p.style.fill = segColor(si, i);
        });
        if (targets && targets.values[i] !== null && targets.values[i] !== undefined) {
          var ty = y(targets.values[i]);
          el("line", { class: "viz-target", x1: cx - gw / 2 - 3, x2: cx + gw / 2 + 3, y1: ty, y2: ty }, g);
        }
        var showLabel = tickSet ? tickSet[i] : (i % labelEvery === 0);
        if (showLabel) {
          var tx = el("text", { x: cx, y: H - m.b + 18, "text-anchor": "middle" }, svg);
          tx.textContent = (cfg.tickLabels && cfg.tickLabels[i]) || c;
        }
        /* تسمية مباشرة انتقائية: القيمة القصوى والأعمدة المُبرزة فقط */
        var direct = !cfg.compact && ((i === maxI) || (single && hl[i] && n <= 20));
        if (direct && tops[i] > 0) {
          var vt = el("text", { class: "viz-val", x: cx, y: top - 6, "text-anchor": "middle" }, svg);
          vt.textContent = fmt(tops[i]);
        }
        /* علامة الحدث: معيّن في الشريط العلوي، وخيط رفيع يصله بعمود الفئة نفسها، وعدده حين يتسع المكان */
        var cnt = marks ? (marks.values[i] || 0) : 0;
        if (cnt > 0) {
          var r = Math.max(3, Math.min(5.5, band * 0.42));
          el("line", { class: "viz-stem", x1: cx, x2: cx, y1: laneY + r + 1, y2: Math.max(laneY + r + 1, top - (direct && tops[i] > 0 ? 20 : 3)) }, g);
          el("path", { class: "viz-mark", d: diamond(cx, laneY, r) }, g).style.fill = markColor;
          if ((cnt > 1 || band >= 16) && cx - lastCount >= 15) {
            var ct = el("text", { class: "viz-val viz-count", x: cx, y: laneY - r - 4, "text-anchor": "middle" }, g);
            ct.textContent = intFmt(cnt);
            lastCount = cx;
          }
        }
        var hit = el("rect", { class: "viz-hit" + (on && on.pick ? " viz-hit--pick" : ""), x: x0, y: m.t - (marks ? LANE : 0), width: band, height: ih + 4 + (marks ? LANE : 0) }, g);
        hit.addEventListener("pointerenter", function () { setActive(i); });
        hit.addEventListener("pointermove", function () { if (active !== i) setActive(i); });
        if (on && on.pick) hit.addEventListener("click", function () { on.pick(i); });
        cols.push({ g: g, cx: cx, top: cnt > 0 ? laneY - 8 : top });
      });

      if (cfg.ref) {
        var ry = y(cfg.ref.value);
        el("line", { class: "viz-ref", x1: m.l, x2: W - m.r, y1: ry, y2: ry }, svg);
      }
      if (evs) {
        var lift = marks ? LANE : 0;
        evs.forEach(function (e, q) {
          var ex = m.l + (e.at + 0.5) * band;
          var onRight = evPlace[q].right, erow = evPlace[q].row;
          el("line", { class: "viz-event", x1: ex, x2: ex, y1: m.t - lift - 6 - erow * 13, y2: m.t + ih }, svg);
          var et = el("text", { class: "viz-event-label", x: ex + (onRight ? 5 : -5), y: m.t - lift - 12 - erow * 13, "text-anchor": onRight === EN ? "start" : "end", direction: EN ? "ltr" : "rtl" }, svg);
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

    /* مفتاح الألوان: لسلسلتين فأكثر، أو لحالة الإبراز، أو حين ترافق السلسلةَ علامات أو شرطات مرجعية */
    var items = [];
    if (single && cfg.highlight) {
      items.push([cfg.highlightName || L.highlighted, "var(--viz-1)"]);
      items.push([cfg.restName || L.otherYears, "var(--viz-muted)"]);
    } else if (!single) {
      S.forEach(function (s) { items.push([s.name, colorVar(s.color)]); });
    } else if (marks || targets) {
      items.push([cfg.valueName || S[0].name, colorVar(S[0].color)]);
    }
    if (targets) items.push([targets.name, "var(--ink)", "target"]);
    if (marks) items.push([marks.name, markColor, "mark"]);
    legendItems(fig, items, cfg, fmt);
    dataTable(fig, cfg, fmt, single, single || grouped ? null : totals);
    render();
    watch(fig, plot, render);
    return render;
  }

  /* ------------------------------------------------------------ أعمدة أفقية (فئات بأسماء طويلة): سلسلة واحدة، أو سلاسل متجاورة أو مكدَّسة */
  function buildBars(fig, cfg, on) {
    var plot = fig.querySelector(".viz__plot");
    clear(plot);
    var tip = tipBox(plot), fmt = makeFmt(cfg);
    var cats = cfg.categories, S = cfg.series, s0 = S[0], n = cats.length;
    var multi = S.length > 1, stacked = multi && !!cfg.stacked, k = multi && !stacked ? S.length : 1;
    var hl = {};
    (cfg.highlight || []).forEach(function (i) { hl[i] = true; });
    var totals = cats.map(function (_, i) {
      return S.reduce(function (a, s) { return a + (s.values[i] || 0); }, 0);
    });
    var all = [0];
    if (stacked) all = all.concat(totals);
    else (multi ? S : [s0]).forEach(function (s) { s.values.forEach(function (v) { all.push(v || 0); }); });
    var maxV = Math.max.apply(null, all);
    var active = -1, svg = null, rows = [];
    function barColor(i, si) {
      if (multi) return colorVar(S[si].color);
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
        var list = multi ? S.map(function (s, si) { return [s.name, fmt(s.values[i]), barColor(i, si)]; })
          : [[cfg.valueName || s0.name, fmt(s0.values[i]), barColor(i, 0)]];
        if (stacked) list.push([L.total, fmt(totals[i])]);
        if (extra) list.push(extra);
        tip.show(cats[i], list, cfg.unit, rows[i].cx, rows[i].y);
      } else tip.hide();
    }
    function render() {
      if (svg) plot.removeChild(svg);
      rows = [];
      var W = Math.max(280, plot.clientWidth);
      var above = cfg.labels === "above";
      var labW = above ? 10 : Math.min(190, Math.max(96, W * 0.34));
      var bh = k > 1 ? 11 : 18, bg = 2, headH = above ? 20 : 0;
      var rowH = headH + (k > 1 ? k * bh + (k - 1) * bg + 10 : 26);
      var m = EN ? { t: 6, r: 44, b: 26, l: labW } : { t: 6, r: labW, b: 26, l: 44 };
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
        var y0 = m.t + i * rowH, by = y0 + headH + (k > 1 ? 5 : 4);
        var g = el("g", { class: "viz-col" }, svg);
        var wEnd = 0;
        function valLabel(w, yy, text, small) {
          var vt = el("text", { class: "viz-val" + (small ? " viz-val--sm" : ""), x: xr + sgn * (w + 6), y: yy, "text-anchor": EN ? "start" : "end" }, g);
          vt.textContent = text;
        }
        if (stacked) {
          var acc = 0;
          S.forEach(function (s, si) {
            var val = s.values[i] || 0;
            if (val <= 0) return;
            var a0 = (acc / xMax) * iw, w = (val / xMax) * iw, gap = acc > 0 ? 2 : 0, last = true;
            for (var q = si + 1; q < S.length; q++) if ((S[q].values[i] || 0) > 0) last = false;
            var p = el("path", { class: "viz-bar", d: hbarPath(xr + sgn * (a0 + gap), by, Math.max(1, w - gap), 18, !last) }, g);
            p.style.fill = barColor(i, si);
            acc += val;
          });
          wEnd = (acc / xMax) * iw;
          valLabel(wEnd, by + 13, fmt(totals[i]));
        } else {
          (multi ? S : [s0]).forEach(function (s, si) {
            var val = s.values[i];
            if (val === null || val === undefined) { if (multi) return; val = 0; }
            var w = (Math.max(0, val) / xMax) * iw, yy = by + si * (bh + bg);
            if (val > 0) {
              var p = el("path", { class: "viz-bar", d: hbarPath(xr, yy, Math.max(1, w), bh) }, g);
              p.style.fill = barColor(i, si);
            }
            valLabel(w, yy + bh / 2 + 4, fmt(val), k > 1);
            if (w > wEnd) wEnd = w;
          });
        }
        var lab = above
          ? el("text", { class: "viz-cat", x: xr, y: y0 + 15, "text-anchor": "start", direction: EN ? "ltr" : "rtl" }, g)
          : el("text", { class: "viz-cat", x: xr - sgn * 8, y: y0 + rowH / 2 + 4, "text-anchor": "end", direction: EN ? "ltr" : "rtl" }, g);
        lab.textContent = c;
        var hit = el("rect", { class: "viz-hit" + (on && on.pick ? " viz-hit--pick" : ""), x: 0, y: y0, width: W, height: rowH }, g);
        hit.addEventListener("pointerenter", function () { setActive(i); });
        if (on && on.pick) hit.addEventListener("click", function () { on.pick(i); });
        rows.push({ g: g, cx: xr + sgn * wEnd / 2, y: y0 + headH });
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
    if (multi) {
      S.forEach(function (s) { items.push([s.name, colorVar(s.color)]); });
    } else if (cfg.highlight) {
      items.push([cfg.highlightName || L.highlighted, "var(--viz-1)"]);
      items.push([cfg.restName || L.others, "var(--viz-muted)"]);
    } else if (cfg.legend) {
      cfg.legend.forEach(function (it) { items.push([it[0], colorVar(it[1])]); });
    }
    legendItems(fig, items, cfg, fmt);
    dataTable(fig, cfg, fmt, !multi, stacked ? totals : null);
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

  /* ------------------------------------------------------------ شبكة رسوم صغيرة بمقياس رأسي واحد (رسم واحد SVG، فيُحفظ صورةً كاملاً) */
  function buildMultiples(fig, cfg) {
    var plot = fig.querySelector(".viz__plot");
    clear(plot);
    var tip = tipBox(plot), fmt = makeFmt(cfg);
    var cats = cfg.categories, P = cfg.panels || [], n = cats.length;
    var s0 = (cfg.series && cfg.series[0]) || { name: "", color: "1" };
    var mk = marksOf(cfg), markColor = colorVar((mk && mk.color) || "ink");
    var maxV = 0;
    P.forEach(function (p) { p.values.forEach(function (v) { if (v > maxV) maxV = v; }); });
    var svg = null, activeG = null;
    function render() {
      if (svg) plot.removeChild(svg);
      var W = Math.max(280, plot.clientWidth);
      var ncol = Math.max(2, Math.floor(W / 176)), pw = W / ncol;
      var TH = 20, LN = mk ? 18 : 0, PH = 70, XH = 16, GAP = 16, HEAD = 13;
      var ph = TH + LN + PH + XH + GAP;
      var H = Math.ceil(P.length / ncol) * ph;
      var yMax = niceMax(maxV * 1.04);
      svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img" });
      svg.setAttribute("aria-label", (cfg.title || L.chart));
      plot.insertBefore(svg, tip.node);
      P.forEach(function (p, pi) {
        var c = pi % ncol, r = Math.floor(pi / ncol);
        var px = EN ? c * pw : W - (c + 1) * pw, py = r * ph;
        var x0 = px + 10, iw = pw - 20, band = iw / n, bw = Math.max(2, Math.min(16, band - 3));
        var base = py + TH + LN + PH;
        var g = el("g", { class: "viz-panel" }, svg);
        var name = el("text", { class: "viz-cat viz-panel-title", x: EN ? x0 : x0 + iw, y: py + 14, "text-anchor": "start", direction: EN ? "ltr" : "rtl" }, g);
        name.textContent = p.name;
        el("line", { class: "viz-axis", x1: x0, x2: x0 + iw, y1: base, y2: base }, g);
        var pmax = Math.max.apply(null, p.values.concat([0])), pmi = p.values.indexOf(pmax);
        cats.forEach(function (cname, i) {
          var cx = x0 + (i + 0.5) * band, val = p.values[i] || 0;
          var hh = (val / yMax) * (PH - HEAD), top = base - hh;
          var cg = el("g", { class: "viz-col" }, g);
          if (val > 0) el("path", { class: "viz-bar", d: barPath(cx - bw / 2, top, bw, Math.max(1, hh), true) }, cg).style.fill = colorVar(s0.color);
          if (i === pmi && pmax > 0) {
            var vt = el("text", { class: "viz-val viz-val--sm", x: cx, y: top - 4, "text-anchor": "middle" }, cg);
            vt.textContent = fmt(val);
          }
          var cnt = mk && p.marks ? (p.marks[i] || 0) : 0;
          if (cnt > 0) {
            var ly = py + TH + 8;
            el("path", { class: "viz-mark", d: diamond(cx, ly, 4) }, cg).style.fill = markColor;
            if (cnt > 1 && band >= 18) {
              var ct = el("text", { class: "viz-val viz-count", x: cx + 6, y: ly + 4, "text-anchor": "start" }, cg);
              ct.textContent = intFmt(cnt);
            }
          }
          if (i === 0 || i === n - 1) {
            var tx = el("text", { class: "viz-tick-sm", x: cx, y: base + 13, "text-anchor": "middle" }, cg);
            tx.textContent = (cfg.tickLabels && cfg.tickLabels[i]) || cname;
          }
          var hit = el("rect", { class: "viz-hit", x: x0 + i * band, y: py + TH, width: band, height: LN + PH + 4 }, cg);
          hit.addEventListener("pointerenter", function () {
            if (activeG) activeG.classList.remove("is-active");
            activeG = cg; cg.classList.add("is-active");
            var rows = [[s0.name, fmt(val), colorVar(s0.color)]];
            if (mk) rows.push([mk.name, intFmt(cnt)]);
            tip.show(p.name + (EN ? ", " : "، ") + cname, rows, cfg.unit, cx, py + TH);
          });
        });
      });
      svg.addEventListener("pointerleave", function () { if (activeG) activeG.classList.remove("is-active"); activeG = null; tip.hide(); });
    }
    var items = [[s0.name, colorVar(s0.color)]];
    if (mk) items.push([mk.name, markColor, "mark"]);
    legendItems(fig, items, cfg, fmt);
    /* الجدول: صف لكل لوحة وعمود لكل فئة، ثم أعمدة العلامات للفئات التي فيها علامة واحدة على الأقل */
    var tw = fig.querySelector(".viz__table");
    if (tw) {
      clear(tw);
      var mcols = [];
      if (mk) cats.forEach(function (_, i) { if (P.some(function (p) { return p.marks && p.marks[i] > 0; })) mcols.push(i); });
      var table = h("table", null, null, tw), trh = h("tr", null, null, h("thead", null, null, table));
      h("th", null, cfg.panelLabel || L.category, trh);
      cats.forEach(function (c) { h("th", "num", c, trh); });
      mcols.forEach(function (i) { h("th", "num", mk.name + (EN ? ", " : "، ") + cats[i], trh); });
      var tb = h("tbody", null, null, table);
      P.forEach(function (p) {
        var tr = h("tr", null, null, tb);
        h("th", null, p.name, tr).setAttribute("scope", "row");
        cats.forEach(function (_, i) { h("td", "num", fmt(p.values[i] || 0), tr); });
        mcols.forEach(function (i) { h("td", "num", intFmt((p.marks && p.marks[i]) || 0), tr); });
      });
    }
    render();
    watch(fig, plot, render);
    return render;
  }

  /* ------------------------------------------------------------ قائمة اختيار تعيد رسم combo واحد (قرية واحدة في كل مرة) */
  function buildPicker(fig, cfg, on) {
    var O = cfg.options || [], n = cfg.categories.length, inner = null;
    var OWN = ["categories", "tickLabels", "ticks", "markers"];   // خيار يحمل محوره الخاص (فترة زمنية) بدل المحور المشترك
    var bar = fig.querySelector(".viz__pick");
    if (!bar) {
      bar = h("div", "viz__pick");
      fig.insertBefore(bar, fig.querySelector(".viz__legend") || fig.querySelector(".viz__plot"));
    }
    clear(bar);
    var lab = h("label", null, null, bar);
    h("span", null, cfg.pickLabel || "", lab);
    var pick = h("select", null, null, lab);
    (cfg.groups && cfg.groups.length ? cfg.groups : [null]).forEach(function (gname, gi) {
      var parent = pick;
      if (gname) { parent = h("optgroup", null, null, pick); parent.label = gname; }
      O.forEach(function (o, oi) {
        if (gname && o.g !== gi) return;
        h("option", null, o.name, parent).value = String(oi);
      });
    });
    var stats = h("dl", "viz__stats", null, bar);
    var sf = makeFmt({ decimals: 1 });
    function dense(pairs) {
      var a = [];
      for (var i = 0; i < n; i++) a.push(0);
      (pairs || []).forEach(function (p) { a[p[0]] = p[1]; });
      return a;
    }
    var titleEl = fig.querySelector(".viz__title");
    function draw(oi) {
      var o = O[oi];
      if (!o) return;
      clear(stats);
      (cfg.stats || []).forEach(function (name, si) {
        var d = h("div", null, null, stats);
        h("dt", null, name, d);
        h("dd", null, o.s && o.s[si] !== null && o.s[si] !== undefined ? sf(o.s[si]) : L.na, d);
      });
      var c = {};
      for (var key in cfg) if (Object.prototype.hasOwnProperty.call(cfg, key) && key !== "options" && key !== "groups" && key !== "stats" && key !== "selected") c[key] = cfg[key];
      if (o.categories) { OWN.forEach(function (k2) { c[k2] = o[k2]; }); n = o.categories.length; }
      c.series = [{ name: cfg.series[0].name, color: cfg.series[0].color, values: dense(o.v) }];
      var mk = marksOf(cfg);
      if (mk) { c.marks = { name: mk.name, color: mk.color, values: dense(o.e) }; c.events = linesOf(cfg) || undefined; }
      if (titleEl && cfg.title) titleEl.textContent = cfg.title + ": " + o.name;
      fig.setAttribute("data-pick", o.id || "");
      inner = buildColumns(fig, c, on);
    }
    pick.addEventListener("change", function () { draw(+pick.value); });
    var start = 0;
    O.forEach(function (o, oi) { if (o.id === cfg.selected) start = oi; });
    pick.value = String(start);
    draw(start);
    return function () { if (inner) inner(); };
  }

  /* ------------------------------------------------------------ شريط زمني: صف لكل فئة، ودائرة لكل سجل في تاريخه بمساحة تتبع العدد */
  function buildStrip(fig, cfg) {
    var plot = fig.querySelector(".viz__plot");
    clear(plot);
    var tip = tipBox(plot), fmt = makeFmt(cfg);
    var rows = cfg.categories, P = cfg.points || [], S = cfg.series || [], span = cfg.span || 1;
    var maxSize = 1;
    P.forEach(function (p) { if (p[2] > maxSize) maxSize = p[2]; });
    var svg = null, activeDot = null;
    function render() {
      if (svg) plot.removeChild(svg);
      var W = Math.max(280, plot.clientWidth);
      var labW = Math.min(150, Math.max(84, W * 0.27));
      var rowH = 22, m = EN ? { t: 10, r: 12, b: 28, l: labW } : { t: 10, r: labW, b: 28, l: 12 };
      var H = m.t + rows.length * rowH + m.b, iw = W - m.l - m.r;
      var x = function (d) { return m.l + ((d + 0.5) / span) * iw; };
      svg = el("svg", { width: W, height: H, viewBox: "0 0 " + W + " " + H, role: "img" });
      svg.setAttribute("aria-label", cfg.title || L.chart);
      plot.insertBefore(svg, tip.node);
      var ticks = cfg.xticks || [], every = Math.max(1, Math.ceil(ticks.length / Math.max(1, Math.floor(iw / 46))));
      ticks.forEach(function (t, k) {
        var gx = m.l + (t.at / span) * iw;
        el("line", { class: "viz-grid", x1: gx, x2: gx, y1: m.t, y2: H - m.b }, svg);
        if (k % every === 0) el("text", { x: gx + 2, y: H - m.b + 16, "text-anchor": "start" }, svg).textContent = t.label;
      });
      rows.forEach(function (name, i) {
        var cy = m.t + i * rowH + rowH / 2;
        el("line", { class: "viz-rowline", x1: m.l, x2: W - m.r, y1: cy, y2: cy }, svg);
        var lab = el("text", { class: "viz-cat", x: EN ? m.l - 8 : W - m.r + 8, y: cy + 4, "text-anchor": "end", direction: EN ? "ltr" : "rtl" }, svg);
        lab.textContent = name;
      });
      P.forEach(function (p) {
        var s = S[p[3]] || { name: "", color: "1" };
        var c = el("circle", { class: "viz-bubble", cx: x(p[1]), cy: m.t + p[0] * rowH + rowH / 2, r: (9 * Math.sqrt(p[2] / maxSize)).toFixed(1) }, svg);
        c.style.fill = colorVar(s.color);
        c.addEventListener("pointerenter", function () {
          if (activeDot) activeDot.classList.remove("is-active");
          activeDot = c; c.classList.add("is-active");
          tip.show(rows[p[0]] + (EN ? ", " : "، ") + p[4], [[cfg.sizeName || "", intFmt(p[2])], [s.name, "", colorVar(s.color)]], null, x(p[1]), m.t + p[0] * rowH);
        });
      });
      svg.addEventListener("pointerleave", function () { if (activeDot) activeDot.classList.remove("is-active"); activeDot = null; tip.hide(); });
    }
    legendItems(fig, S.map(function (s) { return [s.name, colorVar(s.color)]; }), cfg, fmt);
    /* الجدول: صف لكل فئة وعمود لكل شهر (مجاميع لا سجلات مفردة) */
    var tw = fig.querySelector(".viz__table");
    if (tw && cfg.table) {
      clear(tw);
      var table = h("table", null, null, tw), trh = h("tr", null, null, h("thead", null, null, table));
      h("th", null, cfg.catLabel || L.category, trh);
      cfg.table.cols.forEach(function (c) { h("th", "num", c, trh); });
      h("th", "num", L.total, trh);
      var tb = h("tbody", null, null, table);
      rows.forEach(function (name, i) {
        var tr = h("tr", null, null, tb), sum = 0;
        h("th", null, name, tr).setAttribute("scope", "row");
        (cfg.table.rows[i] || []).forEach(function (v) { sum += v || 0; h("td", "num", v ? intFmt(v) : "", tr); });
        h("td", "num", intFmt(sum), tr);
      });
    }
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
  function toCanvas(fig) {
    var svg = fig.querySelector(".viz__plot svg");
    if (!svg) return Promise.reject(new Error("no chart"));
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
      var line = key && /--line|--dash|--target/.test(key.className);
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
    var data = new XMLSerializer().serializeToString(clone);
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(new Blob([data], { type: "image/svg+xml;charset=utf-8" }));
      img.onload = function () {
        ctx.drawImage(img, pad, headH, W, H);
        URL.revokeObjectURL(url);
        ctx.fillStyle = "#6b655c"; ctx.font = "11.5px " + font;
        var ny = headH + H + 18;
        noteLines.forEach(function (l) { ctx.fillText(l, edge, ny); ny += 17; });
        resolve(canvas);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image")); };
      img.src = url;
    });
  }
  /* صورة PNG للرسم كما يظهر (بألوان الوضع الفاتح): رابط data: يصلح للإدراج في ملف Word أو صفحة */
  function png(fig) {
    return toCanvas(fig).then(function (canvas) { return canvas.toDataURL("image/png"); });
  }
  function exportPng(fig) {
    toCanvas(fig).then(function (canvas) {
      canvas.toBlob(function (blob) {
        if (!blob) return;
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = (fig.getAttribute("data-name") || "chart") + ".png";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      }, "image/png");
    }).catch(function () {});
  }

  /* ------------------------------------------------------------ التهيئة */
  var BUILD = { columns: buildColumns, combo: buildColumns, bars: buildBars, lines: buildLines, multiples: buildMultiples, picker: buildPicker, strip: buildStrip };
  function wire(fig) {
    if (fig.__wired) return;
    fig.__wired = true;
    var btn = fig.querySelector(".viz__toggle");
    var only = fig.classList.contains("viz--table");         // جدول بلا رسم: الزر يفتحه ويطويه
    if (btn) {
      btn.addEventListener("click", function () {
        var toTable = fig.getAttribute("data-view") !== "table";
        fig.setAttribute("data-view", toTable ? "table" : (only ? "none" : "chart"));
        btn.textContent = toTable ? (only ? L.hideTable : L.showChart) : L.showTable;
        btn.setAttribute("aria-pressed", toTable ? "true" : "false");
        if (!toTable && fig.__render) fig.__render();
      });
    }
    var save = fig.querySelector(".viz__save");
    if (save) save.addEventListener("click", function () { exportPng(fig); });
  }
  function renderFig(fig, type, cfg, on) {
    if (cfg && !BUILD[type] && BUILD[cfg.type]) type = cfg.type;
    if (!cfg || !cfg.categories || !BUILD[type]) return;
    if (!fig.getAttribute("data-view")) fig.setAttribute("data-view", "chart");
    var title = fig.querySelector(".viz__title");
    if (title && cfg.title) title.textContent = cfg.title;
    var sub = fig.querySelector(".viz__sub");
    if (!sub && cfg.sub && title && title.parentNode) sub = h("p", "viz__sub", null, title.parentNode);
    if (sub && cfg.sub !== undefined) { sub.textContent = cfg.sub; sub.hidden = !cfg.sub; }
    var note = fig.querySelector(".viz__note");
    if (!note && cfg.note) { note = h("p", "viz__note"); fig.insertBefore(note, fig.querySelector("script")); }
    if (note && cfg.note !== undefined) { note.textContent = cfg.note; note.hidden = !cfg.note; }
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
  window.Viz = { render: renderFig, skeleton: skeleton, png: png };

  function init() {
    var figs = document.querySelectorAll("figure.viz[data-viz]");
    Array.prototype.forEach.call(figs, function (fig) {
      if (fig.__wired) return;
      var src = fig.querySelector('script[type="application/json"]');
      if (!src) return;
      var cfg;
      try { cfg = JSON.parse(src.textContent); } catch (e) { return; }
      renderFig(fig, cfg.type || fig.getAttribute("data-viz"), cfg);
    });
    /* جداول بلا رسم (السجلات): مطوية حتى يُضغط الزر */
    Array.prototype.forEach.call(document.querySelectorAll("figure.viz.viz--table"), wire);

    /* رابط داخلي إلى عنصر داخل جدول مطوي (مصدر في سجل المصادر مثلاً): يُفتح الجدول أولاً ثم ينتقل المتصفح إليه */
    if (!document.__vizHash) {
      document.__vizHash = true;
      document.addEventListener("click", function (ev) {
        var a = ev.target && ev.target.closest ? ev.target.closest('a[href^="#"]') : null;
        var id = a ? a.getAttribute("href").slice(1) : "";
        var target = id ? document.getElementById(id) : null;
        var fig = target && target.closest ? target.closest("figure.viz--table") : null;
        if (!fig) return;
        target.hidden = false;
        if (fig.getAttribute("data-view") === "none") {
          var btn = fig.querySelector(".viz__toggle");
          if (btn) btn.click();
        }
      });
    }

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
