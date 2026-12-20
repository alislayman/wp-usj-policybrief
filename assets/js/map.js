/* المستكشف التفاعلي في صفحة الأدلة: خريطة بفلاتر وتجميع، ورسوم ومؤشرات تتغير مع الخريطة.
   البيانات في assets/data/map.json ويولّدها scripts/build_stats.py:
   كل نقاط الحرائق في لبنان منذ 2019 (S-NPP و NOAA-20 و MODIS)، مضلّعات EFFIS، سجل حوادث الفوسفور الأبيض.
   كل نص وارد من البيانات يُدرج عبر textContent. */
(function () {
  "use strict";
  /* لغة الصفحة: كل نص ظاهر له صيغتان، والبيانات تحمل الحقل الإنجليزي بجانب العربي (n و n_en ...). */
  var EN = document.documentElement.lang === "en";
  var MONTHS = EN ? ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    : ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
  function tx(o, k) { var v = EN ? o[k + "_en"] : null; return v === undefined || v === null ? o[k] : v; }
  function cap(t) { return EN ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
  var DAY = 86400000;
  var KM_LAT = 110.9, KM_LON = 111.32 * Math.cos(33.25 * Math.PI / 180);   // كما في scripts/build_stats.py
  /* خلفية الخريطة فاتحة دائماً، لذلك تُثبَّت ألوان الوضع الفاتح عليها حتى في الوضع الداكن. */
  var HEX = { "1": "#cf4f1f", "2": "#257de0", "3": "#0f8a6d", "4": "#7b3fa8", muted: "#8d877c" };
  var INK = "#1d1b18", ZONE = "#b7791f", BURNT = "#8a5a2b", MUTED = "#8d877c", BLUE_LINE = "#1f5fbf";
  var TIERS = ["verified", "reported", "team"];
  var TIER = {
    verified: { label: EN ? "Verified by an international organization or UN monitoring" : "تحقُّق منظمة دولية أو رصد أممي", color: "4" },
    reported: { label: EN ? "News agency report or official statement" : "خبر وكالة أو بيان رسمي", color: "2" },
    team: { label: EN ? "Team monitoring (posts by news channels)" : "رصد الفريق (منشورات قنوات إخبارية)", color: "3" }
  };
  var PHASES = EN ? ["Before 8 October 2023", "First war", "Between the two wars", "Since 2 March 2026"]
    : ["قبل 8 تشرين الأول 2023", "الحرب الأولى", "بين الحربين", "منذ 2 آذار 2026"];
  var GROUPS = EN ? ["Inside the Yellow Line zone", "Village belt", "Rest of the south", "Rest of Lebanon"]
    : ["داخل منطقة الخط الأصفر", "حزام القرى المحاذية", "باقي الجنوب", "باقي لبنان"];
  var GROUP_KEYS = ["zone", "belt", "south", "lebanon"];
  var MODES = {
    period: { cats: PHASES, colors: ["muted", "2", "3", "1"] },
    group: { cats: GROUPS, colors: ["1", "3", "2", "muted"] },
    sensor: { cats: ["S-NPP", "NOAA-20", "MODIS"], colors: ["1", "2", "3"] },
    dn: { cats: EN ? ["Daytime detection", "Nighttime detection"] : ["رصد نهاري", "رصد ليلي"], colors: ["1", "2"] }
  };
  var DIM_LABEL = EN ? { year: "year", moy: "month of the year", dist: "district", group: "area", village: "village", sensor: "satellite", dn: "time of detection" }
    : { year: "السنة", moy: "الشهر من السنة", dist: "القضاء", group: "النطاق المكاني", village: "القرية", sensor: "القمر الصناعي", dn: "وقت الرصد" };
  var DEFAULTS = { preset: "since", sensor: "viirs", group: "year", color: "period" };
  var LAYER_DEFAULTS = { zone: true, april: false, pilots: true, villages: false, points: true, burnt: true, inc: true, hrw17: true, pf: false, rings: false, blue: false, belt85: false, teamline: false };

  function placeAr(p) { var m = EN ? {} : (window.PLACE_AR || {}); return m[p] || (p === "N.A." ? "" : p); }
  function dateAr(iso, approx) {
    var p = String(iso).split("-");
    if (p.length < 3) return iso;
    return (approx ? (EN ? "around " : "نحو ") : "") + parseInt(p[2], 10) + " " + MONTHS[parseInt(p[1], 10) - 1] + " " + p[0];
  }
  function n0(v) { return Math.round(v).toLocaleString("en-US"); }
  function n1(v) { return (Math.round(v * 10) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 }); }
  function h(tag, cls, text, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function clear(n) { while (n && n.firstChild) n.removeChild(n.firstChild); }
  function zeros(n) { var a = []; for (var i = 0; i < n; i++) a.push(0); return a; }
  function popup(lines) {
    var box = document.createElement("div");
    lines.forEach(function (l, i) {
      if (l === null || l === undefined || l === "") return;
      var n = document.createElement(i === 0 ? "b" : "div");
      n.textContent = l;
      box.appendChild(n);
      if (i === 0) box.appendChild(document.createElement("br"));
    });
    return box;
  }
  function safeUrl(u) { return typeof u === "string" && /^https:\/\//.test(u) ? u : null; }

  function init() {
    var box = document.getElementById("map");
    if (!box || !window.L || box.__xp) return;
    box.__xp = true;
    var map = L.map(box, { scrollWheelZoom: false }).setView([33.25, 35.42], 10);   /* تقريب بدرجات صحيحة: الكسري يُظهر فواصل بيضاء بين مربعات الخريطة */
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 16,
      attribution: EN ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Zone boundary extracted from the two Israeli army maps published on 19 April and 18 June 2026 · The two pilot zones after AJ Labs (Al Jazeera, CC BY-NC-SA) · Village boundaries: OpenStreetMap via Overture Maps · Fires: NASA FIRMS and EFFIS'
        : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · حدود المنطقة مستخرجة من خريطتَي الجيش الإسرائيلي المنشورتين في 19 نيسان و18 حزيران 2026 · المنطقتان التجريبيتان عن AJ Labs (الجزيرة، CC BY-NC-SA) · حدود القرى: OpenStreetMap عبر Overture Maps · الحرائق: NASA FIRMS و EFFIS'
    }).addTo(map);

    var src = box.getAttribute("data-src");
    var load = window.MAP_DATA ? Promise.resolve(window.MAP_DATA) : window.Protect ? window.Protect.json(src) : fetch(src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    load
      .then(function (d) { build(map, d, document.getElementById("xp") || document.body); })
      .catch(function (e) {
        if (window.console) console.error(e);
        var p = document.createElement("p");
        p.className = "muted";
        p.textContent = EN ? "The map data could not be loaded." : "تعذّر تحميل بيانات الخريطة.";
        box.parentNode.insertBefore(p, box.nextSibling);
      });
  }

  function build(map, d, root) {
    var X = d.x, P = X.pts, N = P.x.length, R = X.radius_km || 3;
    var t0 = X.t0.split("-"), T0 = Date.UTC(+t0[0], +t0[1] - 1, +t0[2]), Y0 = +t0[0];
    function toDay(iso) { var p = String(iso).split("-"); return Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - T0) / DAY); }
    function toIso(day) { return new Date(T0 + day * DAY).toISOString().slice(0, 10); }
    function monthOf(day) { var t = new Date(T0 + day * DAY); return (t.getUTCFullYear() - Y0) * 12 + t.getUTCMonth(); }
    var D1 = toDay("2023-10-08"), D1E = toDay("2024-11-27"), D2 = toDay("2026-03-02"), DBASE = toDay("2023-01-01");
    var LAST = 0;
    Object.keys(X.covered).forEach(function (k) { LAST = Math.max(LAST, toDay(X.covered[k])); });
    var NM = monthOf(LAST) + 1;
    var ZONE_PCT = root.getAttribute("data-zone-pct") || "6";
    var DIST = EN && X.districts_en ? X.districts_en : X.districts, LC = EN && X.lc_en ? X.lc_en : X.lc;
    function distOf(name) { return EN ? name + " district" : "قضاء " + name; }
    function phaseOf(day) { return day < D1 ? 0 : day <= D1E ? 1 : day < D2 ? 2 : 3; }

    /* ---------- تحضير النقاط ---------- */
    var py = new Int16Array(N), pm = new Int16Array(N), pmoy = new Int8Array(N), pmd = new Int16Array(N), pph = new Int8Array(N);
    var mx = new Float64Array(N), my = new Float64Array(N);
    var i;
    for (i = 0; i < N; i++) {
      var t = new Date(T0 + P.d[i] * DAY), yy = t.getUTCFullYear(), mm = t.getUTCMonth();
      py[i] = yy; pm[i] = (yy - Y0) * 12 + mm; pmoy[i] = mm; pmd[i] = mm * 32 + t.getUTCDate(); pph[i] = phaseOf(P.d[i]);
      var s = Math.sin(P.y[i] / 1e4 * Math.PI / 180);
      mx[i] = (P.x[i] / 1e4 + 180) / 360;
      my[i] = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    }
    /* لكل حادثة: النقاط الواقعة ضمن نصف القطر، مع فارق الأيام عن يوم الحادثة (حتى 30 يوماً قبلها وبعدها) */
    var near = X.inc.map(function (inc) {
      var out = [];
      for (var k = 0; k < N; k++) {
        var off = P.d[k] - inc.d;
        if (off < -30 || off > 30) continue;
        var dx = (P.x[k] / 1e4 - inc.lon) * KM_LON, dy = (P.y[k] / 1e4 - inc.lat) * KM_LAT;
        if (dx * dx + dy * dy <= R * R) out.push(k, off);
      }
      return out;
    });

    /* ---------- الحالة ---------- */
    var PRESETS = [
      ["since", EN ? "Since 8 October 2023" : "منذ 8 تشرين الأول 2023", D1, LAST],
      ["all", EN ? "The whole period since 2019" : "كل الفترة منذ 2019", 0, LAST],
      ["base", EN ? "Comparison years: 2020 to 2022" : "سنوات المقارنة: 2020 إلى 2022", toDay("2020-01-01"), toDay("2022-12-31")],
      ["war1", EN ? "First war: 8 October 2023 to 27 November 2024" : "الحرب الأولى: 8 تشرين الأول 2023 إلى 27 تشرين الثاني 2024", D1, D1E],
      ["inter", EN ? "Between the two wars: 28 November 2024 to 1 March 2026" : "بين الحربين: 28 تشرين الثاني 2024 إلى 1 آذار 2026", D1E + 1, D2 - 1],
      ["war2", EN ? "Since 2 March 2026" : "منذ 2 آذار 2026", D2, LAST],
      ["wy_pre", EN ? "Team split: three years before the war (8 October 2020 to 7 October 2023)" : "تقسيم الفريق: ثلاث سنوات قبل الحرب (8 تشرين الأول 2020 إلى 7 تشرين الأول 2023)", toDay("2020-10-08"), toDay("2023-10-07")],
      ["wy1", EN ? "Team split: first war year (from 8 October 2023)" : "تقسيم الفريق: سنة الحرب الأولى (من 8 تشرين الأول 2023)", D1, toDay("2024-10-07")],
      ["wy2", EN ? "Team split: second war year (from 8 October 2024)" : "تقسيم الفريق: سنة الحرب الثانية (من 8 تشرين الأول 2024)", toDay("2024-10-08"), toDay("2025-10-07")],
      ["wy3", EN ? "Team split: third war year (from 8 October 2025)" : "تقسيم الفريق: سنة الحرب الثالثة (من 8 تشرين الأول 2025)", toDay("2025-10-08"), toDay("2026-10-07")],
      ["wy_all", EN ? "Team split: the three war years (through 7 October 2026)" : "تقسيم الفريق: سنوات الحرب الثلاث (حتى 7 تشرين الأول 2026)", D1, toDay("2026-10-07")]
    ];
    var st = {}, layerOn = {};
    function resetState() {
      st = { a: D1, b: LAST, preset: DEFAULTS.preset, sensor: DEFAULTS.sensor, groups: [true, true, true, false], dist: -1, dn: "all",
        tiers: { verified: true, reported: true, team: true }, near: false, nearDays: 2, group: DEFAULTS.group, color: DEFAULTS.color, sel: null };
      Object.keys(LAYER_DEFAULTS).forEach(function (k) { layerOn[k] = LAYER_DEFAULTS[k]; });
    }
    resetState();

    function sensorOk(sv) {
      return st.sensor === "all" || (st.sensor === "viirs" ? sv < 2 : st.sensor === "snpp" ? sv === 0 : st.sensor === "noaa" ? sv === 1 : sv === 2);
    }
    function dnOk(k) { return st.dn === "all" || P.n[k] === (st.dn === "night" ? 1 : 0); }
    function baseOk(k) { return sensorOk(P.s[k]) && st.groups[P.g[k]] && (st.dist < 0 || P.k[k] === st.dist) && dnOk(k); }
    function incOk(inc, usePeriod) {
      return !!st.tiers[inc.tier] && (st.dist < 0 || inc.dist === X.districts[st.dist]) && (!usePeriod || (inc.d >= st.a && inc.d <= st.b));
    }
    function catOf(k) { return st.color === "period" ? pph[k] : st.color === "group" ? P.g[k] : st.color === "sensor" ? P.s[k] : P.n[k]; }
    function incHit(inc) { return (inc.n || 0) > 0 || (inc.bp || 0) > 0; }

    /* ---------- الطبقات ---------- */
    function pane(name, z, passive) {
      var p = map.createPane(name);
      p.style.zIndex = z;
      if (passive) p.style.pointerEvents = "none";
      return p;
    }
    pane("xpBase", 405); pane("xpShapes", 410); var ptsPane = pane("xpPoints", 450, true); pane("xpOver", 460);
    var svgBase = L.svg({ pane: "xpBase" }), cvShapes = L.canvas({ pane: "xpShapes", padding: 0.3 }), svgOver = L.svg({ pane: "xpOver" });
    var layers = {};
    layers.zone = L.geoJSON(d.zone, { renderer: svgBase, style: { color: ZONE, weight: 2.5, fillColor: ZONE, fillOpacity: 0.08 }, interactive: false });
    layers.april = L.geoJSON(d.april, { renderer: svgBase, style: { color: ZONE, weight: 1.5, dashArray: "6 5", fill: false }, interactive: false });
    layers.pilots = L.layerGroup(d.pilots.map(function (g) {
      return L.geoJSON(g, { renderer: svgBase, style: { color: INK, weight: 1.5, dashArray: "2 4", fillOpacity: 0.04, fillColor: INK } })
        .bindPopup(popup(EN ? ["Pilot zone", "One of the zones that the framework agreement provided for handing over to the Lebanese army."]
          : ["منطقة تجريبية", "من المناطق التي نص الاتفاق الإطاري على تسليمها للجيش اللبناني."]));
    }));
    /* طبقات مرجعية من حزمة خرائط الفريق: الخط الأزرق، الحزام الأمني السابق، ومضلّع الفريق للخط الأصفر */
    function refLayer(list, style, lines) {
      return L.layerGroup((list || []).map(function (o) { return L.geoJSON(o.g, { renderer: svgBase, style: style }).bindPopup(popup(lines(o))); }));
    }
    layers.blue = refLayer(d.blue, { color: BLUE_LINE, weight: 2, dashArray: "8 4", fill: false }, function () {
      return EN ? ["The Blue Line", "The withdrawal line identified by the United Nations in 2000.", "From the team’s map package."]
        : ["الخط الأزرق", "خط الانسحاب الذي حددته الأمم المتحدة عام 2000.", "من حزمة خرائط الفريق."];
    });
    layers.belt85 = refLayer(d.belt85, { color: MUTED, weight: 1.5, dashArray: "3 3", fillColor: MUTED, fillOpacity: 0.07 }, function (o) {
      return EN ? [/Jezzine/.test(o.n) ? "The Jezzine pocket (until 1999)" : "The former security belt (1985 to 2000)", "For comparison with the Yellow Line zone.", "From the team’s map package."]
        : [/Jezzine/.test(o.n) ? "جيب جزين (حتى 1999)" : "الحزام الأمني السابق (1985 إلى 2000)", "للمقارنة مع منطقة الخط الأصفر.", "من حزمة خرائط الفريق."];
    });
    layers.teamline = refLayer(d.teamline, { color: INK, weight: 1.5, dashArray: "6 3", fill: false }, function () {
      return EN ? ["The team’s polygon for the Yellow Line (22 June 2026)", "The drawing used in the first version of the team’s files, for comparison with the adopted polygon."]
        : ["مضلّع الفريق للخط الأصفر (22 حزيران 2026)", "الرسم المستخدم في النسخة الأولى من ملفات الفريق، للمقارنة مع المضلّع المعتمد."];
    });

    function villageStyle(v, share) {
      return {
        color: INK, weight: v.pos === "inside" ? 0.8 : 1.5, opacity: v.pos === "inside" ? 0.6 : 0.85,
        dashArray: v.pos === "adjacent" ? "5 4" : null,
        fillColor: HEX["1"], fillOpacity: share === null || share <= 0 ? 0.01 : 0.1 + 0.6 * share
      };
    }
    var vCount = zeros(d.villages.length);
    var vilLayers = d.villages.map(function (v, k) {
      var l = L.geoJSON(v.g, { renderer: cvShapes, style: villageStyle(v, null) });
      l.bindPopup(function () {
        var pos, wp;
        if (EN) {
          pos = v.pos === "inside" ? "Inside the zone"
            : v.pos === "cut" ? "Cut by the line: " + Math.round(v.pz) + "% of its land is inside the zone"
            : "Adjacent to the line from outside";
          wp = v.hrw ? "One of the 17 towns where Human Rights Watch verified the use of white phosphorus"
            : v.wp > 0 ? "White phosphorus incidents attributed to it in the register: " + v.wp
            : "No white phosphorus incidents attributed to it in the register";
          if (v.hrw && v.wp > 0) wp += ", and dated incidents in the register: " + v.wp;
          if (v.wu > 0) wp = (v.hrw || v.wp > 0 ? wp + ", and documentation without a specific day: " + v.wu : "White phosphorus documentation without a specific day: " + v.wu);
          return popup([
            tx(v, "n") + " · " + tx(v, "d"), pos, "Area: " + v.a + " km²",
            "Fire points in the current selection: " + n0(vCount[k]),
            "Fire points in the first war: " + v.hw + " (average for the same period before the war: " + v.hb + ")",
            "Fire points since 2 March 2026: " + (v.h2 || 0) + " (average for the same period before the war: " + (v.hb2 || 0) + ")",
            "Share of its land burnt since October 2023: " + v.bp + "%", wp
          ]);
        }
        pos = v.pos === "inside" ? "داخل المنطقة"
          : v.pos === "cut" ? "يقطعها الخط: " + Math.round(v.pz) + "% من أراضيها داخل المنطقة"
          : "ملاصقة للخط من الخارج";
        wp = v.hrw ? "من البلدات الـ17 التي تحققت هيومن رايتس ووتش من استخدام الفوسفور الأبيض فيها"
          : v.wp > 0 ? "حوادث فوسفور أبيض منسوبة إليها في السجل: " + v.wp
          : "لا حوادث فوسفور أبيض منسوبة إليها في السجل";
        if (v.hrw && v.wp > 0) wp += "، وحوادث مؤرَّخة في السجل: " + v.wp;
        if (v.wu > 0) wp = (v.hrw || v.wp > 0 ? wp + "، وتوثيق بلا يوم محدد: " + v.wu : "توثيق للفوسفور الأبيض بلا يوم محدد: " + v.wu);
        return popup([
          v.n + " · " + v.d, pos, "المساحة: " + v.a + " كلم²",
          "نقاط الحرائق في الاختيار الحالي: " + n0(vCount[k]),
          "نقاط الحرائق في الحرب الأولى: " + v.hw + " (متوسط الفترة نفسها قبل الحرب: " + v.hb + ")",
          "نقاط الحرائق منذ 2 آذار 2026: " + (v.h2 || 0) + " (متوسط الفترة نفسها قبل الحرب: " + (v.hb2 || 0) + ")",
          "احترق من أراضيها منذ تشرين الأول 2023: " + v.bp + "%", wp
        ]);
      });
      return l;
    });
    layers.villages = L.layerGroup(vilLayers);

    var baLayers = X.ba.map(function (b) {
      if (!b.geo) return null;
      var l = L.geoJSON(b.geo, { renderer: cvShapes, style: { color: BURNT, weight: 0.6, fillColor: BURNT, fillOpacity: 0.42 } });
      l.bindPopup(function () {
        return popup([EN ? "Burnt area (EFFIS)" : "مساحة محترقة (EFFIS)", dateAr(toIso(b.d)),
          EN ? n1(b.ha) + " hectares" + (b.fz > 0 ? ", of which " + Math.round(b.fz * 100) + "% inside the zone" : "")
            : n1(b.ha) + " هكتار" + (b.fz > 0 ? "، منها " + Math.round(b.fz * 100) + "% داخل المنطقة" : ""),
          placeAr(b.p) + (b.k >= 0 ? " · " + distOf(DIST[b.k]) : "")]);
      });
      return l;
    });
    layers.burnt = L.layerGroup();

    layers.hrw17 = L.layerGroup(d.hrw17.map(function (m) {
      return L.circleMarker([m.lat, m.lon], { renderer: svgOver, radius: 9, color: INK, weight: 1.25, dashArray: m.airburst ? null : "3 3", fill: false })
        .bindPopup(popup(EN ? [tx(m, "name"), "One of the 17 towns where Human Rights Watch verified the use of white phosphorus up to June 2024.",
          m.airburst ? "Airburst over residential areas." : null]
          : [m.name, "من البلدات الـ17 التي تحققت هيومن رايتس ووتش من استخدام الفوسفور الأبيض فيها حتى حزيران 2024.",
            m.airburst ? "تفجير جوي فوق مناطق سكنية." : null]));
    }));
    layers.rings = L.layerGroup();
    var selRing = L.layerGroup().addTo(map);

    /* الحوادث: معيَّنات بلون مصدر التوثيق. الحوادث التي تتشارك الموقع نفسه تُزاح أفقياً كي تبقى كلها قابلة للنقر. */
    var sameSpot = {};
    X.inc.forEach(function (inc, k) { var key = inc.lon + "," + inc.lat; (sameSpot[key] = sameSpot[key] || []).push(k); });
    var incMarkers = X.inc.map(function (inc, k) {
      var grp = sameSpot[inc.lon + "," + inc.lat], pos = grp.indexOf(k);
      var icon = L.divIcon({ className: "", html: '<span class="xp-inc xp-inc--' + (TIER[inc.tier] ? inc.tier : "reported") + '"></span>', iconSize: [14, 14],
        iconAnchor: [7 - (pos - (grp.length - 1) / 2) * 13, 7] });
      var m = L.marker([inc.lat, inc.lon], { icon: icon, title: tx(inc, "place") + (EN ? ", " : "، ") + dateAr(inc.date, inc.approx),
        alt: (EN ? "White phosphorus incident: " : "حادثة فوسفور أبيض: ") + tx(inc, "place"), riseOnHover: true });
      m.on("click", function () { select(k); });
      m.on("keypress", function (ev) { if (ev.originalEvent && ev.originalEvent.key === "Enter") select(k); });
      return m;
    });
    layers.inc = L.layerGroup();
    layers.pf = L.layerGroup((X.pf || []).map(function (f) {
      var icon = L.divIcon({ className: "", html: '<span class="xp-pf"></span>', iconSize: [14, 14], iconAnchor: [7, 7] });
      return L.marker([f.lat, f.lon], { icon: icon, title: tx(f, "title") }).bindPopup(popup(EN ? [
        tx(f, "title"), tx(f, "what"),
        f.cause === "israeli_fire" ? "The posts attribute the fire to Israeli shelling or illumination flares." : "The posts do not attribute the fire to a cause.",
        "What the satellites detected in the places named: " + n0(f.n) + " thermal detections, " + n0(f.ha) + " hectares burnt."
      ] : [
        f.title, f.what,
        f.cause === "israeli_fire" ? "المنشورات تنسب الحريق إلى قصف أو قنابل مضيئة إسرائيلية." : "المنشورات لا تنسب الحريق إلى سبب.",
        "ما رصدته الأقمار في الأماكن المذكورة: " + n0(f.n) + " نقطة حرارية، " + n0(f.ha) + " هكتار محترق."
      ]));
    }));

    /* ---------- لوحة النقاط (رسم مباشر على canvas) ---------- */
    var cvs = L.DomUtil.create("canvas", "xp-canvas leaflet-zoom-hide", ptsPane), ctx = cvs.getContext("2d");
    var vis = [], visCat = [], raf = 0;
    function draw() {
      raf = 0;
      var size = map.getSize(), dpr = window.devicePixelRatio || 1;
      L.DomUtil.setPosition(cvs, map.containerPointToLayerPoint([0, 0]));
      if (cvs.width !== Math.round(size.x * dpr) || cvs.height !== Math.round(size.y * dpr)) {
        cvs.width = Math.round(size.x * dpr); cvs.height = Math.round(size.y * dpr);
        cvs.style.width = size.x + "px"; cvs.style.height = size.y + "px";
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.x, size.y);
      if (!layerOn.points) return;
      var z = map.getZoom(), scale = 256 * Math.pow(2, z), o = map.getPixelBounds().min;
      var r = z < 9.5 ? 2 : z < 11.5 ? 2.7 : z < 13 ? 3.5 : 4.5;
      var mode = MODES[st.color];
      for (var c = 0; c < mode.cats.length; c++) {
        ctx.beginPath();
        for (var k = 0; k < vis.length; k++) {
          if (visCat[k] !== c) continue;
          var x = mx[vis[k]] * scale - o.x, y = my[vis[k]] * scale - o.y;
          if (x < -6 || y < -6 || x > size.x + 6 || y > size.y + 6) continue;
          ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832);
        }
        ctx.globalAlpha = 0.8; ctx.fillStyle = HEX[mode.colors[c]]; ctx.fill();
        if (r > 3) { ctx.globalAlpha = 0.9; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    }
    function schedule() { if (!raf) raf = window.requestAnimationFrame(draw); }
    map.on("move zoomend resize viewreset", schedule);
    map.on("click", function (ev) {
      map.scrollWheelZoom.enable();
      if (!layerOn.points || !vis.length) return;
      var scale = 256 * Math.pow(2, map.getZoom()), o = map.getPixelBounds().min, cp = ev.containerPoint, best = -1, bd = 64;
      for (var k = 0; k < vis.length; k++) {
        var dx = mx[vis[k]] * scale - o.x - cp.x, dy = my[vis[k]] * scale - o.y - cp.y, dd = dx * dx + dy * dy;
        if (dd < bd) { bd = dd; best = vis[k]; }
      }
      if (best < 0) return;
      var where = GROUPS[P.g[best]];
      if (P.v[best] >= 0 && X.villages[P.v[best]]) where += " · " + tx(X.villages[P.v[best]], "n");
      if (P.k[best] >= 0) where += " · " + distOf(DIST[P.k[best]]);
      L.popup().setLatLng([P.y[best] / 1e4, P.x[best] / 1e4]).setContent(popup([
        (EN ? "Active fire point · " : "نقطة حريق نشطة · ") + X.sensors[P.s[best]], dateAr(toIso(P.d[best])),
        EN ? (P.n[best] ? "Nighttime detection" : "Daytime detection") + " · Radiative power: " + P.f[best] + " MW"
          : (P.n[best] ? "رصد ليلي" : "رصد نهاري") + " · القدرة الإشعاعية: " + P.f[best] + " ميغاواط", where
      ])).openOn(map);
    });

    /* ---------- عناصر الواجهة ---------- */
    function q(sel) { return root.querySelector(sel); }
    function qa(sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
    var ui = {
      period: q('[data-xp="period"]'), from: q('[data-xp="from"]'), to: q('[data-xp="to"]'), sensor: q('[data-xp="sensor"]'),
      dist: q('[data-xp="dist"]'), dn: q('[data-xp="dn"]'), group: q('[data-xp="group"]'), color: q('[data-xp="color"]'),
      near: q('[data-xp="near"]'), nearDays: q('[data-xp="neardays"]'),
      status: q("#xp-status"), kpis: q("#xp-kpis"), legend: q("#xp-legend"), detail: q("#xp-detail"), charts: q("#xp-charts"),
      reset: q("#xp-reset"), csv: q("#xp-csv"), cover: q("#xp-cover")
    };
    if (ui.period) {
      PRESETS.forEach(function (p) { h("option", null, p[1], ui.period).value = p[0]; });
      h("option", null, EN ? "Custom period" : "فترة مخصصة", ui.period).value = "custom";
    }
    if (ui.dist) {
      h("option", null, EN ? "All districts" : "كل الأقضية", ui.dist).value = "-1";
      DIST.forEach(function (name, k) { h("option", null, name, ui.dist).value = String(k); });
    }
    [ui.from, ui.to].forEach(function (inp) { if (inp) { inp.min = X.t0; inp.max = toIso(LAST); } });
    function syncUi() {
      if (ui.period) ui.period.value = st.preset;
      if (ui.from) ui.from.value = toIso(st.a);
      if (ui.to) ui.to.value = toIso(st.b);
      if (ui.sensor) ui.sensor.value = st.sensor;
      if (ui.dist) ui.dist.value = String(st.dist);
      if (ui.dn) ui.dn.value = st.dn;
      if (ui.group) ui.group.value = st.group;
      if (ui.color) ui.color.value = st.color;
      if (ui.near) ui.near.checked = st.near;
      if (ui.nearDays) ui.nearDays.value = String(st.nearDays);
      qa("[data-xp-g]", function (inp) { inp.checked = !!st.groups[+inp.getAttribute("data-xp-g")]; });
      qa("[data-xp-tier]", function (inp) { inp.checked = !!st.tiers[inp.getAttribute("data-xp-tier")]; });
      qa("[data-map-layer]", function (inp) { inp.checked = !!layerOn[inp.getAttribute("data-map-layer")]; });
    }
    function setRange(a, b, preset) {
      st.a = Math.max(0, Math.min(a, b)); st.b = Math.min(LAST, Math.max(a, b)); st.preset = preset || "custom";
      if (ui.period) ui.period.value = st.preset;
      if (ui.from) ui.from.value = toIso(st.a);
      if (ui.to) ui.to.value = toIso(st.b);
    }
    function on(node, fn) { if (node) node.addEventListener("change", function () { fn(node); update(); }); }
    on(ui.period, function (n) {
      for (var k = 0; k < PRESETS.length; k++) if (PRESETS[k][0] === n.value) setRange(PRESETS[k][2], PRESETS[k][3], n.value);
      if (n.value === "custom") st.preset = "custom";
    });
    function dateChanged() {
      if (!ui.from.value || !ui.to.value) return;
      setRange(toDay(ui.from.value), toDay(ui.to.value), "custom");
    }
    on(ui.from, dateChanged); on(ui.to, dateChanged);
    on(ui.sensor, function (n) { st.sensor = n.value; });
    on(ui.dist, function (n) { st.dist = parseInt(n.value, 10); });
    on(ui.dn, function (n) { st.dn = n.value; });
    on(ui.group, function (n) { st.group = n.value; if (st.group === "village" && !layerOn.villages) { layerOn.villages = true; syncUi(); } });
    on(ui.color, function (n) { st.color = n.value; });
    on(ui.near, function (n) { st.near = n.checked; });
    on(ui.nearDays, function (n) { st.nearDays = parseInt(n.value, 10) || 0; });
    qa("[data-xp-g]", function (inp) { on(inp, function (n) { st.groups[+n.getAttribute("data-xp-g")] = n.checked; }); });
    qa("[data-xp-tier]", function (inp) { on(inp, function (n) { st.tiers[n.getAttribute("data-xp-tier")] = n.checked; }); });
    qa("[data-map-layer]", function (inp) { on(inp, function (n) { layerOn[n.getAttribute("data-map-layer")] = n.checked; }); });
    if (ui.reset) ui.reset.addEventListener("click", function () { resetState(); syncUi(); showDetail(); update(); fit(); });
    if (ui.csv) ui.csv.addEventListener("click", exportCsv);
    if (ui.cover) {
      ui.cover.textContent = EN ? "File coverage: S-NPP through " + dateAr(X.covered["viirs-snpp"]) + ", NOAA-20 through " + dateAr(X.covered["viirs-jpss1"]) +
        ", MODIS through " + dateAr(X.covered.modis) + ", burnt areas (EFFIS) through " + dateAr(d.meta.ba_last) + "."
        : "تغطية الملفات: S-NPP حتى " + dateAr(X.covered["viirs-snpp"]) + "، NOAA-20 حتى " + dateAr(X.covered["viirs-jpss1"]) +
        "، MODIS حتى " + dateAr(X.covered.modis) + "، المساحات المحترقة (EFFIS) حتى " + dateAr(d.meta.ba_last) + ".";
    }

    /* المؤشرات */
    var tiles = [];
    if (ui.kpis) {
      for (i = 0; i < 4; i++) {
        var tile = h("div", "tile" + (i === 0 ? " tile--accent" : ""), null, ui.kpis);
        tiles.push({ label: h("p", "tile__label", "", tile), value: h("p", "tile__value", "", tile), note: h("p", "tile__note", "", tile) });
      }
    }
    function setTile(k, label, value, unit, note) {
      if (!tiles[k]) return;
      tiles[k].label.textContent = label;
      clear(tiles[k].value);
      tiles[k].value.appendChild(document.createTextNode(value + " "));
      if (unit) h("small", null, unit, tiles[k].value);
      tiles[k].note.textContent = note || "";
    }

    /* الرسوم المرتبطة بالخريطة */
    var figs = {};
    if (ui.charts && window.Viz) {
      [["timeline", "explorer-monthly-fires", true], ["wp", "explorer-monthly-wp", true], ["group", "explorer-fires-by-group", false],
        ["burnt", "explorer-burnt-by-group", false], ["epoch", "explorer-fires-around-wp-dates", true]].forEach(function (f) {
        figs[f[0]] = window.Viz.skeleton(f[1], f[2] ? "viz--wide" : "");
        ui.charts.appendChild(figs[f[0]]);
      });
    }
    function setNote(fig, text) { var n = fig.querySelector(".viz__note"); if (n) { n.textContent = text || ""; n.hidden = !text; } }
    var monthNames = [], monthTicks = [], monthTickLabels = [];
    for (i = 0; i < NM; i++) {
      monthNames.push(MONTHS[i % 12] + " " + (Y0 + Math.floor(i / 12)));
      monthTickLabels.push(i % 12 === 0 ? String(Y0 + Math.floor(i / 12)) : "");
      if (i % 12 === 0) monthTicks.push(i);
    }
    var EVENTS = EN ? [{ at: monthOf(D1), label: "8 October 2023" }, { at: monthOf(D1E), label: "Ceasefire, 27 November 2024" }, { at: monthOf(D2), label: "2 March 2026" }]
      : [{ at: monthOf(D1), label: "8 تشرين الأول 2023" }, { at: monthOf(D1E), label: "وقف النار، 27 تشرين الثاني 2024" }, { at: monthOf(D2), label: "2 آذار 2026" }];
    function sensorLabel() {
      return st.sensor === "viirs" ? (EN ? "S-NPP and NOAA-20" : "S-NPP و NOAA-20") : st.sensor === "snpp" ? "S-NPP" : st.sensor === "noaa" ? "NOAA-20" : st.sensor === "modis" ? "MODIS"
        : (EN ? "all three satellites" : "الأقمار الثلاثة");
    }

    /* ---------- التحديث ---------- */
    function activeIncidents(usePeriod) {
      var out = [];
      X.inc.forEach(function (inc, k) { if (incOk(inc, usePeriod)) out.push(k); });
      return out;
    }
    function update() {
      var k, c, mode = MODES[st.color], nc = mode.cats.length;
      var incIn = activeIncidents(true);
      if (st.sel !== null && incIn.indexOf(st.sel) < 0) { st.sel = null; showDetail(); }

      /* قناع «قرب حادثة»: نقاط ضمن نصف القطر، من يوم الحادثة إلى عدد الأيام المختار بعدها */
      var mask = null;
      if (st.near) {
        mask = new Uint8Array(N);
        (st.sel !== null ? [st.sel] : incIn).forEach(function (jj) {
          var pr = near[jj];
          for (var a = 0; a < pr.length; a += 2) if (pr[a + 1] >= 0 && pr[a + 1] <= st.nearDays) mask[pr[a]] = 1;
        });
      }

      /* النقاط الظاهرة + السلسلة الشهرية (كل الفلاتر ما عدا الفترة) */
      vis = []; visCat = [];
      var monthly = []; for (c = 0; c < nc; c++) monthly.push(zeros(NM));
      var baseMD = {}, zoneN = 0, lebN = 0, by0 = X.base_years[0], by1 = X.base_years[X.base_years.length - 1];
      for (k = 0; k < N; k++) {
        var inP = P.d[k] >= st.a && P.d[k] <= st.b;
        if (inP && sensorOk(P.s[k]) && dnOk(k)) { lebN++; if (P.g[k] === 0) zoneN++; }
        if (!baseOk(k)) continue;
        if (py[k] >= by0 && py[k] <= by1) baseMD[pmd[k]] = (baseMD[pmd[k]] || 0) + 1;
        if (mask && !mask[k]) continue;
        var cat = catOf(k);
        if (pm[k] < NM) monthly[cat][pm[k]]++;
        if (mask || inP) { vis.push(k); visCat.push(cat); }
      }
      vCount = zeros(d.villages.length);
      vis.forEach(function (idx) { if (P.v[idx] >= 0) vCount[P.v[idx]]++; });

      /* المساحات المحترقة */
      var baIn = [], baHa = 0, baZone = 0;
      X.ba.forEach(function (b, kk) {
        if (b.d < st.a || b.d > st.b || !st.groups[b.g] || (st.dist >= 0 && b.k !== st.dist)) return;
        baIn.push(kk); baHa += b.ha; baZone += b.ha * b.fz;
      });

      /* الخريطة */
      ["belt85", "zone", "april", "teamline", "blue", "pilots", "villages", "burnt", "hrw17", "pf", "inc", "rings"].forEach(function (name) {
        if (layerOn[name]) { if (!map.hasLayer(layers[name])) layers[name].addTo(map); }
        else if (map.hasLayer(layers[name])) map.removeLayer(layers[name]);
      });
      layers.burnt.clearLayers();
      if (layerOn.burnt) {
        baIn.forEach(function (kk) {
          var l = baLayers[kk]; if (!l) return;
          var b = X.ba[kk], col = st.color === "period" ? HEX[MODES.period.colors[phaseOf(b.d)]] : st.color === "group" ? HEX[MODES.group.colors[b.g]] : BURNT;
          l.setStyle({ color: col, fillColor: col });
          layers.burnt.addLayer(l);
        });
      }
      if (layerOn.villages) {
        var vmax = Math.max.apply(null, vCount.concat([1]));
        vilLayers.forEach(function (l, kk) { l.setStyle(villageStyle(d.villages[kk], st.group === "village" ? Math.sqrt(vCount[kk] / vmax) : null)); l.bringToBack(); });
      }
      layers.inc.clearLayers(); layers.rings.clearLayers(); selRing.clearLayers();
      incIn.forEach(function (jj) {
        layers.inc.addLayer(incMarkers[jj]);
        layers.rings.addLayer(L.circle([X.inc[jj].lat, X.inc[jj].lon], { renderer: svgOver, radius: R * 1000, color: INK, weight: 1, dashArray: "4 4", fill: false, interactive: false }));
      });
      if (st.sel !== null) {
        selRing.addLayer(L.circle([X.inc[st.sel].lat, X.inc[st.sel].lon], { renderer: svgOver, radius: R * 1000, color: INK, weight: 2, fill: false, interactive: false }));
      }
      incMarkers.forEach(function (m, jj) { var e = m.getElement && m.getElement(); if (e && e.firstChild) e.firstChild.classList.toggle("is-on", jj === st.sel); });
      schedule();
      legend();

      /* المؤشرات */
      var note1 = (EN ? "Thermal detections, not separate fires. " : "نقاط رصد حراري وليست حرائق منفصلة. ") + sensorLabel() + ".";
      if (!st.near && st.a >= DBASE) {
        var exp = 0;
        for (var day = st.a; day <= st.b; day++) { var tt = new Date(T0 + day * DAY); exp += baseMD[tt.getUTCMonth() * 32 + tt.getUTCDate()] || 0; }
        exp = exp / X.base_years.length;
        note1 = EN ? "Average for the same days in " + by0 + " to " + by1 + ": " + n1(exp) + (exp >= 1 ? ", so the selection is " + n1(vis.length / exp) + " times that." : ".") + " " + sensorLabel() + "."
          : "متوسط الأيام نفسها في " + by0 + " إلى " + by1 + ": " + n1(exp) + (exp >= 1 ? "، أي " + n1(vis.length / exp) + " ضعفاً." : ".") + " " + sensorLabel() + ".";
      } else if (st.near) {
        note1 = EN ? "Within " + R + " km of an incident site, from its day to " + st.nearDays + " days after it. " + sensorLabel() + "."
          : "ضمن " + R + " كلم من موقع حادثة، من يومها إلى " + st.nearDays + " يوم بعدها. " + sensorLabel() + ".";
      }
      var hits = incIn.filter(function (jj) { return incHit(X.inc[jj]); }).length;
      if (EN) {
        setTile(0, "Fire points in the selection", n0(vis.length), "points", note1);
        setTile(1, "The Yellow Line zone’s share of Lebanon’s points", lebN ? n1(100 * zoneN / lebN) + "%" : "0%", "",
          n0(zoneN) + " of " + n0(lebN) + " points in Lebanon in the same period. The zone is " + ZONE_PCT + "% of Lebanon’s area.");
        setTile(2, "Burnt area in the selection (EFFIS)", n0(baHa), "hectares", n0(baIn.length) + " polygons, of which " + n0(baZone) + " hectares inside the zone.");
        setTile(3, "White phosphorus incidents in the selection", n0(incIn.length), "incidents",
          hits + " of them had a fire detected nearby (a point or a burnt area within " + R + " km, from the day of the incident to two days after it).");
        if (ui.status) ui.status.textContent = "Showing: " + n0(vis.length) + " fire points, " + n0(baIn.length) + " burnt areas, " + n0(incIn.length) + " white phosphorus incidents.";
      } else {
        setTile(0, "نقاط الحرائق في الاختيار", n0(vis.length), "نقطة", note1);
        setTile(1, "حصة منطقة الخط الأصفر من نقاط لبنان", lebN ? n1(100 * zoneN / lebN) + "%" : "0%", "",
          n0(zoneN) + " من " + n0(lebN) + " نقطة في لبنان في الفترة نفسها. المنطقة " + ZONE_PCT + "% من مساحة لبنان.");
        setTile(2, "المساحة المحترقة في الاختيار (EFFIS)", n0(baHa), "هكتار", n0(baIn.length) + " مضلّعاً، منها " + n0(baZone) + " هكتار داخل المنطقة.");
        setTile(3, "حوادث الفوسفور الأبيض في الاختيار", n0(incIn.length), "حادثة",
          "منها " + hits + " رُصد قربها حريق (نقطة أو مساحة محترقة ضمن " + R + " كلم، من يوم الحادثة إلى يومين بعدها).");
        if (ui.status) ui.status.textContent = "المعروض: " + n0(vis.length) + " نقطة حريق، " + n0(baIn.length) + " مساحة محترقة، " + n0(incIn.length) + " حادثة فوسفور أبيض.";
      }

      charts(monthly, baIn, incIn);
    }

    function charts(monthly, baIn, incIn) {
      if (!window.Viz || !figs.timeline) return;
      var mode = MODES[st.color], sel = [Math.max(0, monthOf(st.a)), Math.min(NM - 1, monthOf(st.b))];
      window.Viz.render(figs.timeline, "columns", {
        title: EN ? "Fire points month by month under the selected filters" : "نقاط الحرائق شهراً بشهر بحسب الفلاتر المختارة",
        sub: EN ? "The shaded months are the selected period. Click a month to show it alone on the map." : "الأشهر المظلَّلة هي الفترة المختارة. اضغط على شهر لعرضه وحده على الخريطة.",
        categories: monthNames, ticks: monthTicks, tickLabels: monthTickLabels, events: EVENTS, selected: sel, sync: "xp",
        unit: (EN ? "thermal detections (" : "نقطة حرارية (") + sensorLabel() + ")", catLabel: EN ? "Month" : "الشهر",
        series: mode.cats.map(function (name, c) { return { name: name, color: mode.colors[c], values: monthly[c] }; })
      }, { pick: pickMonth });
      setNote(figs.timeline, EN ? "Source: NASA FIRMS. The chart follows all filters except the period, so that the comparison between months stays visible."
        : "المصدر: NASA FIRMS. يتبع الرسم كل الفلاتر ما عدا الفترة، كي تبقى المقارنة بين الأشهر ظاهرة.");

      var wpM = { verified: zeros(NM), reported: zeros(NM), team: zeros(NM) };
      activeIncidents(false).forEach(function (jj) { var inc = X.inc[jj], m = monthOf(inc.d); if (m >= 0 && m < NM && wpM[inc.tier]) wpM[inc.tier][m]++; });
      window.Viz.render(figs.wp, "columns", {
        title: EN ? "Dated white phosphorus incidents in the register, month by month" : "حوادث الفوسفور الأبيض المؤرَّخة في السجل، شهراً بشهر",
        sub: EN ? "Same time axis: hovering over a month highlights it in both charts." : "المحور الزمني نفسه: مرور المؤشر على شهر يُبرزه في الرسمين معاً.",
        categories: monthNames, ticks: monthTicks, tickLabels: monthTickLabels, selected: sel, sync: "xp", compact: true, integer: true,
        unit: EN ? "incidents" : "حادثة", catLabel: EN ? "Month" : "الشهر",
        series: TIERS.map(function (tk) { return { name: TIER[tk].label, color: TIER[tk].color, values: wpM[tk] }; })
      }, { pick: pickMonth });
      setNote(figs.wp, EN ? "The incident register: international organizations and UN monitoring, agencies and official statements, and team monitoring. Incidents without a specific day do not appear here."
        : "سجل الحوادث: منظمات دولية ورصد أممي، وكالات وبيانات رسمية، ورصد الفريق. الحوادث بلا يوم محدد لا تظهر هنا.");

      groupChart();
      burntChart(baIn);
      epochChart(incIn);
    }

    function groupChart() {
      var g = st.group, mode = MODES[st.color], cfg, type = "bars", handlers = null, k, c;
      var title = (EN ? "Fire points in the selection by " : "نقاط الحرائق في الاختيار بحسب ") + DIM_LABEL[g];
      var UNIT = EN ? "thermal detections" : "نقطة حرارية", FP = EN ? "Fire points" : "نقاط الحرائق";
      if (g === "year" || g === "moy") {
        type = "columns";
        var y0 = new Date(T0 + st.a * DAY).getUTCFullYear(), y1 = new Date(T0 + st.b * DAY).getUTCFullYear();
        var cats = [], vals = [];
        if (g === "year") for (k = y0; k <= y1; k++) cats.push(String(k)); else cats = MONTHS.slice();
        for (c = 0; c < mode.cats.length; c++) vals.push(zeros(cats.length));
        vis.forEach(function (idx, n) { var at = g === "year" ? py[idx] - y0 : pmoy[idx]; if (at >= 0 && at < cats.length) vals[visCat[n]][at]++; });
        cfg = { title: title, categories: cats, unit: UNIT, catLabel: cap(DIM_LABEL[g]),
          series: mode.cats.map(function (name, cc) { return { name: name, color: mode.colors[cc], values: vals[cc] }; }) };
        if (g === "year" && !st.near) handlers = { pick: function (at) { setRange(toDay((y0 + at) + "-01-01"), toDay((y0 + at) + "-12-31"), "custom"); update(); } };
      } else if (g === "village") {
        var order = [];
        vCount.forEach(function (v, kk) { if (v > 0) order.push(kk); });
        order.sort(function (a, b) { return vCount[b] - vCount[a]; });
        order = order.slice(0, 15);
        var hl = [];
        order.forEach(function (kk, at) { if (X.villages[kk].doc) hl.push(at); });
        cfg = { title: EN ? "Villages with the most fire points in the selection (up to 15 villages)" : "القرى الأكثر نقاطَ حرائق في الاختيار (حتى 15 قرية)",
          categories: order.map(function (kk) { return tx(X.villages[kk], "n"); }),
          highlight: hl, highlightName: EN ? "Village with documented white phosphorus use" : "قرية وُثّق فيها استخدام الفوسفور الأبيض",
          restName: EN ? "Village with no documentation attributed to it in the register" : "قرية بلا توثيق منسوب إليها في السجل",
          unit: EN ? "thermal detections inside the village’s land" : "نقطة حرارية داخل أراضي القرية", catLabel: cap(DIM_LABEL.village), valueName: FP,
          series: [{ name: FP, color: "1", values: order.map(function (kk) { return vCount[kk]; }) }] };
        if (order.length) {
          handlers = { pick: function (at) {
            var l = vilLayers[order[at]];
            if (!layerOn.villages) { layerOn.villages = true; syncUi(); update(); }
            map.fitBounds(l.getBounds().pad(0.4)); l.openPopup();
          } };
        } else { cfg.categories = [EN ? "No points inside the line’s villages in this selection" : "لا نقاط داخل قرى الخط في هذا الاختيار"]; cfg.series[0].values = [0]; cfg.highlight = []; }
      } else {
        var names, colors = null, counts, getter;
        if (g === "dist") { names = DIST.concat([EN ? "Outside the southern districts" : "خارج أقضية الجنوب"]); getter = function (idx) { return P.k[idx] >= 0 ? P.k[idx] : X.districts.length; }; }
        else if (g === "group") { names = GROUPS; colors = MODES.group.colors; getter = function (idx) { return P.g[idx]; }; }
        else if (g === "sensor") { names = MODES.sensor.cats; colors = MODES.sensor.colors; getter = function (idx) { return P.s[idx]; }; }
        else { names = MODES.dn.cats; colors = MODES.dn.colors; getter = function (idx) { return P.n[idx]; }; }
        counts = zeros(names.length);
        vis.forEach(function (idx) { counts[getter(idx)]++; });
        if (g === "dist" && counts[counts.length - 1] === 0) { names = names.slice(0, -1); counts = counts.slice(0, -1); }
        cfg = { title: title, categories: names, unit: UNIT, catLabel: cap(DIM_LABEL[g]), valueName: FP,
          series: [{ name: FP, color: "1", values: counts }] };
        if (colors) cfg.colors = colors;
        if (g === "dist") handlers = { pick: function (at) { if (at < X.districts.length) { st.dist = st.dist === at ? -1 : at; syncUi(); update(); } } };
      }
      window.Viz.render(figs.group, type, cfg, handlers);
      setNote(figs.group, EN ? (g === "year" ? "Click a year to limit the map to it." : g === "dist" ? "Click a district to limit the map to it, and click again to clear the limit."
        : g === "village" ? "Click a village to go to it on the map. The villages here are the zone’s villages and the villages cut by the line or adjacent to it." : "")
        : (g === "year" ? "اضغط على سنة لحصر الخريطة بها." : g === "dist" ? "اضغط على قضاء لحصر الخريطة به، واضغط ثانيةً لإلغاء الحصر."
        : g === "village" ? "اضغط على قرية للانتقال إليها على الخريطة. القرى هنا هي قرى المنطقة والقرى التي يقطعها الخط أو تلاصقه." : ""));
    }

    function burntChart(baIn) {
      var g = st.group, cfg, type = "bars", k;
      var HA = EN ? "hectares (EFFIS)" : "هكتار (EFFIS)", HV = EN ? "Hectares" : "هكتار", HB = EN ? "Hectares burnt" : "هكتار محترق";
      var BT = EN ? "Burnt area in the selection by " : "المساحة المحترقة في الاختيار بحسب ";
      function rest(b) { return Math.max(0, 1 - b.fz - b.fb); }
      if (g === "year" || g === "moy") {
        type = "columns";
        var y0 = new Date(T0 + st.a * DAY).getUTCFullYear(), y1 = new Date(T0 + st.b * DAY).getUTCFullYear(), cats = [];
        if (g === "year") for (k = y0; k <= y1; k++) cats.push(String(k)); else cats = MONTHS.slice();
        var z = zeros(cats.length), bl = zeros(cats.length), rs = zeros(cats.length);
        baIn.forEach(function (kk) {
          var b = X.ba[kk], t = new Date(T0 + b.d * DAY), at = g === "year" ? t.getUTCFullYear() - y0 : t.getUTCMonth();
          if (at < 0 || at >= cats.length) return;
          z[at] += b.ha * b.fz; bl[at] += b.ha * b.fb; rs[at] += b.ha * rest(b);
        });
        cfg = { title: BT + DIM_LABEL[g], categories: cats, unit: HA, catLabel: cap(DIM_LABEL[g]),
          series: [{ name: GROUPS[0], color: "1", values: z.map(Math.round) }, { name: GROUPS[1], color: "3", values: bl.map(Math.round) },
            { name: EN ? "Outside the zone and the belt" : "خارج المنطقة والحزام", color: "2", values: rs.map(Math.round) }] };
      } else if (g === "dist") {
        var names = DIST.concat([EN ? "Outside the southern districts" : "خارج أقضية الجنوب"]), ha = zeros(names.length);
        baIn.forEach(function (kk) { var b = X.ba[kk]; ha[b.k >= 0 ? b.k : X.districts.length] += b.ha; });
        if (ha[ha.length - 1] === 0) { names = names.slice(0, -1); ha = ha.slice(0, -1); }
        cfg = { title: BT + DIM_LABEL.dist, categories: names, unit: HA, catLabel: cap(DIM_LABEL.dist), valueName: HV,
          series: [{ name: HB, color: "1", values: ha.map(Math.round) }] };
      } else if (g === "group") {
        var gh = zeros(4);
        baIn.forEach(function (kk) { var b = X.ba[kk]; gh[0] += b.ha * b.fz; gh[1] += b.ha * b.fb; gh[b.g === 3 ? 3 : 2] += b.ha * rest(b); });
        cfg = { title: BT + DIM_LABEL.group, categories: GROUPS, colors: MODES.group.colors, unit: HA,
          catLabel: cap(DIM_LABEL.group), valueName: HV, series: [{ name: HB, color: "1", values: gh.map(Math.round) }] };
      } else {
        var lc = zeros(LC.length);
        baIn.forEach(function (kk) { var b = X.ba[kk]; for (var c = 0; c < lc.length; c++) lc[c] += b.ha * (b.lc[c] || 0) / 100; });
        cfg = { title: EN ? "Burnt area in the selection by land cover" : "المساحة المحترقة في الاختيار بحسب الغطاء الأرضي", categories: LC,
          unit: EN ? "hectares (EFFIS, CORINE classification)" : "هكتار (EFFIS، تصنيف CORINE)", catLabel: EN ? "Land cover type" : "نوع الغطاء الأرضي",
          valueName: HV, series: [{ name: HB, color: "1", values: lc.map(Math.round) }] };
      }
      window.Viz.render(figs.burnt, type, cfg);
      setNote(figs.burnt, EN ? "Source: EFFIS. Burnt areas follow the period, area and district filters, and are not affected by the satellite and time-of-detection filters."
        : "المصدر: EFFIS. المساحات تتبع فلاتر الفترة والنطاق المكاني والقضاء، ولا تتأثر بفلاتر القمر الصناعي ووقت الرصد.");
    }

    function epochChart(incIn) {
      var list = st.sel !== null ? [st.sel] : incIn, vals = { verified: zeros(29), reported: zeros(29), team: zeros(29) }, total = 0, onDays = 0;
      list.forEach(function (jj) {
        var pr = near[jj], tk = X.inc[jj].tier;
        if (!vals[tk]) return;
        for (var a = 0; a < pr.length; a += 2) {
          var idx = pr[a], off = pr[a + 1];
          if (off < -14 || off > 14 || !sensorOk(P.s[idx]) || !dnOk(idx)) continue;
          vals[tk][off + 14]++; total++;
          if (off >= 0 && off <= 2) onDays++;
        }
      });
      var cats = [];
      for (var o = -14; o <= 14; o++) cats.push(o < 0 ? "−" + (-o) : o > 0 ? "+" + o : "0");
      var one = st.sel !== null ? X.inc[st.sel] : null;
      window.Viz.render(figs.epoch, "columns", {
        title: EN ? (one ? "Fire points within " + R + " km of " + tx(one, "place") + ", " + dateAr(one.date, one.approx)
          : "Fire points within " + R + " km of the selected incident sites, day by day")
          : (one ? "نقاط الحرائق في دائرة " + R + " كلم حول " + one.place + "، " + dateAr(one.date, one.approx)
          : "نقاط الحرائق في دائرة " + R + " كلم حول مواقع الحوادث المختارة، يوماً بيوم"),
        sub: EN ? (one ? "From 14 days before the incident to 14 days after it." : "Total of " + list.length + " incidents, from 14 days before each incident to 14 days after it.")
          : (one ? "من 14 يوماً قبل الحادثة إلى 14 يوماً بعدها." : "مجموع " + list.length + " حادثة، من 14 يوماً قبل كل حادثة إلى 14 يوماً بعدها."),
        categories: cats, tickLabels: cats, ticks: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28], tickAnchor: 14, catPrefix: EN ? "Day: " : "اليوم: ",
        band: [14, 16], bandLabel: EN ? "Day of the incident and the two following days" : "يوم الحادثة واليومان التاليان", integer: true,
        unit: (EN ? "thermal detections (" : "نقطة حرارية (") + sensorLabel() + ")", catLabel: EN ? "Days relative to the day of the incident" : "الأيام نسبةً إلى يوم الحادثة",
        series: TIERS.map(function (tk) { return { name: (EN ? "Around: " : "في محيط: ") + TIER[tk].label, color: TIER[tk].color, values: vals[tk] }; })
      });
      setNote(figs.epoch, EN ? "In the three shaded days there are " + n0(onDays) + " points out of " + n0(total) + " in 29 days. A point near two incidents is counted with each of them. " +
        "The absence of points does not rule out a fire: the satellites pass only a few times a day, and do not detect fires that are small, short-lived or hidden by clouds and smoke."
        : "في الأيام الثلاثة المظلَّلة " + n0(onDays) + " نقطة من أصل " + n0(total) + " في 29 يوماً. النقطة الواقعة قرب حادثتين تُحسب مع كل منهما. " +
        "غياب النقاط لا ينفي الحريق: الأقمار تمر مرات قليلة في اليوم، ولا ترصد الحرائق الصغيرة أو القصيرة أو المحجوبة بالغيوم والدخان.");
      figs.epoch.setAttribute("data-on", String(onDays));
      figs.epoch.setAttribute("data-total", String(total));
    }

    function pickMonth(at) {
      var y = Y0 + Math.floor(at / 12), m = at % 12;
      var a = Math.round((Date.UTC(y, m, 1) - T0) / DAY), b = Math.round((Date.UTC(y, m + 1, 0) - T0) / DAY);
      if (st.preset === "custom" && st.a === a && st.b === Math.min(LAST, b)) setRange(D1, LAST, "since"); else setRange(a, b, "custom");
      update();
    }

    /* ---------- تفاصيل الحادثة المختارة ---------- */
    function select(k) {
      st.sel = st.sel === k ? null : k;
      showDetail();
      update();
    }
    function showDetail() {
      var box = ui.detail;
      if (!box) return;
      clear(box);
      if (st.sel === null) { box.hidden = true; return; }
      var inc = X.inc[st.sel];
      box.hidden = false;
      var close = h("button", "xp__close", EN ? "Clear selection" : "إلغاء الاختيار", box);
      close.type = "button";
      close.addEventListener("click", function () { st.sel = null; showDetail(); update(); });
      h("h4", null, tx(inc, "place") + " · " + dateAr(inc.date, inc.approx), box);
      h("p", "muted", (EN ? "Source of documentation: " : "مصدر التوثيق: ") + (TIER[inc.tier] ? TIER[inc.tier].label : "") + (inc.dist ? " · " + distOf(tx(inc, "dist")) : ""), box);
      h("p", null, tx(inc, "what"), box);
      var m;
      if (incHit(inc)) {
        m = EN ? "Fires detected within " + R + " km from the day of the incident to two days after it: " + n0(inc.n || 0) + " thermal detections (S-NPP and NOAA-20), and " +
          n0(inc.bp || 0) + " burnt areas totaling " + n0(inc.ha || 0) + " hectares."
          : "حرائق مرصودة ضمن " + R + " كلم من يوم الحادثة إلى يومين بعدها: " + n0(inc.n || 0) + " نقطة حرارية (S-NPP و NOAA-20)، و" +
          n0(inc.bp || 0) + " مساحة محترقة مجموعها " + n0(inc.ha || 0) + " هكتار.";
      } else m = EN ? "No fires detected by satellite within " + R + " km from the day of the incident to two days after it."
        : "لا حرائق مرصودة بالأقمار الصناعية ضمن " + R + " كلم من يوم الحادثة إلى يومين بعدها.";
      h("p", null, m, box);
      var u = safeUrl(inc.url);
      if (u || inc.refs > 0) {
        var p = h("p", null, null, box);
        if (u) { var a = h("a", null, EN ? "Open the source post" : "فتح المنشور المصدر", p); a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; }
        if (inc.refs > 0) p.appendChild(document.createTextNode((u ? " · " : "") + (EN ? "Posts from team monitoring that support this incident: " : "منشورات من رصد الفريق تؤيد هذه الحادثة: ") + inc.refs));
      }
      h("p", "muted", EN ? "The last chart below now shows the fire points around this incident alone, day by day."
        : "الرسم الأخير في الأسفل يعرض الآن نقاط الحرائق حول هذه الحادثة وحدها، يوماً بيوم.", box);
    }

    /* ---------- مفتاح الخريطة ---------- */
    function legend() {
      var lg = ui.legend;
      if (!lg) return;
      clear(lg);
      function item(cls, style, text) {
        var li = h("li", null, null, lg), mark = h("i", cls, null, li);
        for (var s in style) if (Object.prototype.hasOwnProperty.call(style, s)) mark.style[s] = style[s];
        li.appendChild(document.createTextNode(text));
      }
      var mode = MODES[st.color], byCat = st.color === "period" || st.color === "group";
      var G = EN ? {
        point: "Fire point: ", burntCat: "Burnt area (EFFIS) in the color of its category", burnt: "Burnt area (EFFIS)", inc: "White phosphorus incident: ",
        hrw: "Town where Human Rights Watch verified the use of phosphorus", zone: "The Yellow Line zone (map of 18 June 2026)", april: "Line of 19 April 2026",
        pilot: "Pilot zone", teamline: "The team’s polygon for the Yellow Line (22 June 2026)", blue: "The Blue Line (2000)", belt85: "The former security belt (1985 to 2000)",
        cut: "Village cut by the line", adjacent: "Village adjacent to the line", shade: "Village shading by its number of points in the selection",
        pf: "Pre-war fire report from team monitoring", ring: "A " + R + " km circle around the incident"
      } : {
        point: "نقطة حريق: ", burntCat: "مساحة محترقة (EFFIS) بلون فئتها", burnt: "مساحة محترقة (EFFIS)", inc: "حادثة فوسفور أبيض: ",
        hrw: "بلدة تحققت هيومن رايتس ووتش من استخدام الفوسفور فيها", zone: "منطقة الخط الأصفر (خريطة 18 حزيران 2026)", april: "خط 19 نيسان 2026",
        pilot: "منطقة تجريبية", teamline: "مضلّع الفريق للخط الأصفر (22 حزيران 2026)", blue: "الخط الأزرق (2000)", belt85: "الحزام الأمني السابق (1985 إلى 2000)",
        cut: "قرية يقطعها الخط", adjacent: "قرية ملاصقة للخط", shade: "تظليل القرية بحسب عدد نقاطها في الاختيار",
        pf: "بلاغ حريق قبل الحرب من رصد الفريق", ring: "دائرة " + R + " كلم حول الحادثة"
      };
      if (layerOn.points) mode.cats.forEach(function (name, c) { item("lg-dot", { background: HEX[mode.colors[c]] }, G.point + name); });
      if (layerOn.burnt) item("lg-sq", { background: byCat ? HEX["1"] : BURNT }, byCat ? G.burntCat : G.burnt);
      if (layerOn.inc) TIERS.forEach(function (tk) { item("lg-dia", { background: HEX[TIER[tk].color] }, G.inc + TIER[tk].label); });
      if (layerOn.hrw17) item("", { width: "14px", height: "14px", border: "1.25px solid " + INK, borderRadius: "50%" }, G.hrw);
      if (layerOn.zone) item("", { width: "16px", height: "10px", border: "2.5px solid " + ZONE, background: "rgba(183,121,31,.12)" }, G.zone);
      if (layerOn.april) item("", { width: "16px", height: "0", borderTop: "2px dashed " + ZONE }, G.april);
      if (layerOn.pilots) item("", { width: "16px", height: "10px", border: "1.5px dotted " + INK }, G.pilot);
      if (layerOn.teamline) item("", { width: "16px", height: "0", borderTop: "1.5px dashed " + INK }, G.teamline);
      if (layerOn.blue) item("", { width: "16px", height: "0", borderTop: "2px dashed " + BLUE_LINE }, G.blue);
      if (layerOn.belt85) item("", { width: "16px", height: "10px", border: "1.5px dotted " + MUTED, background: "rgba(141,135,124,.14)" }, G.belt85);
      if (layerOn.villages) {
        item("", { width: "16px", height: "10px", border: "1.5px solid " + INK }, G.cut);
        item("", { width: "16px", height: "10px", border: "1.5px dashed " + INK }, G.adjacent);
        if (st.group === "village") item("lg-sq", { background: HEX["1"] }, G.shade);
      }
      if (layerOn.pf) item("xp-pf", {}, G.pf);
      if (layerOn.rings) item("", { width: "14px", height: "14px", border: "1px dashed " + INK, borderRadius: "50%" }, G.ring);
    }

    function exportCsv() {
      var rows = ["lon,lat,date,sensor,area,district,village,daynight,frp_mw"];
      vis.forEach(function (idx) {
        rows.push([P.x[idx] / 1e4, P.y[idx] / 1e4, toIso(P.d[idx]), X.sensors[P.s[idx]], GROUP_KEYS[P.g[idx]],
          P.k[idx] >= 0 ? DIST[P.k[idx]] : "", P.v[idx] >= 0 ? tx(X.villages[P.v[idx]], "n") : "", P.n[idx] ? "N" : "D", P.f[idx]].join(","));
      });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.join("\n")], { type: "text/csv;charset=utf-8" }));
      a.download = "fire_points_selection_" + toIso(st.a) + "_" + toIso(st.b) + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }

    var FIT_PAD = { paddingTopLeft: [8, 8], paddingBottomRight: [8, 44] };   /* أسفل الخريطة سطرا الإسناد */
    function fit() { var b = layers.zone.getBounds(); if (b.isValid()) map.fitBounds(b, FIT_PAD); }
    var fz = q("#xp-fit-zone"), fl = q("#xp-fit-leb");
    if (fz) fz.addEventListener("click", fit);
    if (fl) fl.addEventListener("click", function () { map.fitBounds([[33.05, 35.1], [34.69, 36.62]], FIT_PAD); });
    syncUi();
    fit();
    update();
    /* للاختبارات الآلية: قراءة الحالة الحالية */
    window.XP = { state: function () { return { points: vis.length, a: toIso(st.a), b: toIso(st.b), sel: st.sel }; }, select: select };
  }

  // تُستدعى أيضاً بعد فتح صفحة مقفلة (assets/js/evidence.js).
  window.MapInit = init;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
