/* المنصة التفاعلية: خريطة بنصف الشاشة ورسوم بالنصف الآخر، بشريط فلاتر مختصر ونافذة «فلاتر متقدمة».
   البيانات في assets/data/map.json ويولّدها scripts/build_stats.py:
   نقاط الحرائق في لبنان منذ 2019 (الأقمار المذكورة في x.sensors)، مضلّعات EFFIS، سجل هجمات الفوسفور الأبيض.
   فلترا الشريط (الفترة والتجميع) يُطبَّقان فوراً. حقول النافذة مسودة لا تغيّر شيئاً قبل زر «تطبيق».
   الأقمار ومصادر التوثيق (x.tiers) وطبيعة مواقع الهجمات (الحقل landscape) والسنوات تُقرأ من البيانات ولا تُكتب هنا.
   عدد الهجمات يجمع الحقل attacks حين يوجد، والسجل الذي لا يحمله يُعدّ هجوماً واحداً.
   كل نص وارد من البيانات يُدرج عبر textContent. */
(function () {
  "use strict";
  /* لغة الصفحة: كل نص ظاهر له صيغتان، والبيانات تحمل الحقل الإنجليزي بجانب العربي (n و n_en ...). */
  var EN = document.documentElement.lang === "en";
  var MONTHS = EN ? ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    : ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
  function tx(o, k) { var v = EN ? o[k + "_en"] : null; return v === undefined || v === null ? o[k] : v; }
  function cap(t) { return EN && t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
  var DAY = 86400000, SEP = EN ? ", " : "، ";
  var KM_LAT = 110.9, KM_LON = 111.32 * Math.cos(33.25 * Math.PI / 180);   // كما في scripts/build_stats.py
  /* خلفية الخريطة فاتحة دائماً، لذلك تُثبَّت ألوان الوضع الفاتح عليها حتى في الوضع الداكن (القيم نفسها في main.css). */
  var HEX = { "1": "#cf4f1f", "2": "#257de0", "3": "#0f8a6d", "4": "#7b3fa8", "5": "#b38600", zone: "#dba800", muted: "#8d877c" };
  var INK = "#1d1b18", ZONE = "#dba800", BURNT = "#8a5a2b", MUTED = "#8d877c", BLUE_LINE = "#1f5fbf";
  var PHASES = EN ? ["Before 8 October 2023", "First war", "Between the two wars", "Since 2 March 2026"]
    : ["قبل 8 تشرين الأول 2023", "الحرب الأولى", "بين الحربين", "منذ 2 آذار 2026"];
  var GROUPS = EN ? ["Inside the Yellow Line zone", "Village belt", "Rest of the south", "Rest of Lebanon"]
    : ["داخل منطقة الخط الأصفر", "حزام القرى المحاذية", "باقي الجنوب", "باقي لبنان"];
  var GROUPS_SHORT = EN ? ["zone", "belt", "rest of the south", "rest of Lebanon"] : ["المنطقة", "الحزام", "باقي الجنوب", "باقي لبنان"];
  var GROUP_KEYS = ["zone", "belt", "south", "lebanon"];
  var MODES = {
    period: { cats: PHASES, colors: ["muted", "2", "3", "1"] },
    group: { cats: GROUPS, colors: ["1", "3", "2", "muted"] },
    sensor: { cats: [], colors: [] },                        // يُملأ من x.sensors
    dn: { cats: EN ? ["Daytime detection", "Nighttime detection"] : ["رصد نهاري", "رصد ليلي"], colors: ["1", "2"] }
  };
  var COLOR_LABEL = EN ? { period: "war phase", group: "area", sensor: "satellite", dn: "time of detection" }
    : { period: "مرحلة الحرب", group: "النطاق المكاني", sensor: "القمر الصناعي", dn: "وقت الرصد" };
  var DIM_LABEL = EN ? { year: "year", moy: "month of the year", dist: "district", group: "area", sensor: "satellite", dn: "time of detection" }
    : { year: "السنة", moy: "الشهر من السنة", dist: "القضاء", group: "النطاق المكاني", sensor: "القمر الصناعي", dn: "وقت الرصد" };
  var COVER_NAME = { "viirs-snpp": "S-NPP", "viirs-jpss1": "NOAA-20" };
  /* تسمية احتياطية لطبيعة الموقع إن لم تحمل البيانات تسمياتها */
  var LAND_FALLBACK = EN ? { forest_open: "Forest and open land", residential: "Residential area", agricultural: "Agricultural land" }
    : { forest_open: "أحراج وأراضٍ مفتوحة", residential: "منطقة سكنية", agricultural: "أرض زراعية" };
  var DEFAULTS = { preset: "since", sensor: -1, group: "year", color: "period" };
  var LAYER_DEFAULTS = { zone: true, april: false, pilots: true, villages: false, points: true, burnt: true, inc: true, hrw17: true, pf: false, rings: false, blue: false, belt85: false, teamline: false };
  var DAILY_MAX = 92;                                        // فترة أقصر من هذا تُرسم يوماً بيوم، وأطول منه شهراً بشهر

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

  /* ---------- هندسة بسيطة: نقطة داخل مضلّع ---------- */
  function polys(g) {
    if (!g) return [];
    if (g.type === "Polygon") return [g.coordinates];
    if (g.type === "MultiPolygon") return g.coordinates;
    var out = [];
    (g.geometries || []).forEach(function (x) { out = out.concat(polys(x)); });
    return out;
  }
  function bboxOf(pl) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    pl.forEach(function (poly) {
      poly[0].forEach(function (p) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; });
    });
    return b;
  }
  function inRing(x, y, ring) {
    var ins = false;
    for (var a = 0, b = ring.length - 1; a < ring.length; b = a++) {
      var xa = ring[a][0], ya = ring[a][1], xb = ring[b][0], yb = ring[b][1];
      if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) ins = !ins;
    }
    return ins;
  }
  function inPolys(x, y, pl) {
    for (var a = 0; a < pl.length; a++) {
      if (!inRing(x, y, pl[a][0])) continue;
      var hole = false;
      for (var b = 1; b < pl[a].length; b++) if (inRing(x, y, pl[a][b])) { hole = true; break; }
      if (!hole) return true;
    }
    return false;
  }

  function init() {
    var box = document.getElementById("map");
    if (!box || !window.L || box.__xp) return;
    box.__xp = true;
    var map = L.map(box, { scrollWheelZoom: false }).setView([33.25, 35.42], 10);   /* تقريب بدرجات صحيحة: الكسري يُظهر فواصل بيضاء بين مربعات الخريطة */
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 16,
      attribution: EN ? '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Pilot zones: AJ Labs (Al Jazeera, CC BY-NC-SA) · Village boundaries: Overture Maps'
        : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · المنطقتان التجريبيتان: AJ Labs (الجزيرة، CC BY-NC-SA) · حدود القرى: Overture Maps'
    }).addTo(map);

    var src = box.getAttribute("data-src");
    var load = window.MAP_DATA ? Promise.resolve(window.MAP_DATA) : window.Protect ? window.Protect.json(src) : fetch(src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    load
      .then(function (d) { build(map, d, document.getElementById("xp") || document.body, box); })
      .catch(function (e) {
        if (window.console) console.error(e);
        var p = document.createElement("p");
        p.className = "muted";
        p.textContent = EN ? "The map data could not be loaded." : "تعذّر تحميل بيانات الخريطة.";
        box.parentNode.insertBefore(p, box.nextSibling);
      });
  }

  function build(map, d, root, box) {
    var X = d.x, P = X.pts, N = P.x.length, R = X.radius_km || 3;
    var t0 = X.t0.split("-"), T0 = Date.UTC(+t0[0], +t0[1] - 1, +t0[2]), Y0 = +t0[0];
    function toDay(iso) { var p = String(iso).split("-"); return Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - T0) / DAY); }
    function toIso(day) { return new Date(T0 + day * DAY).toISOString().slice(0, 10); }
    function monthOf(day) { var t = new Date(T0 + day * DAY); return (t.getUTCFullYear() - Y0) * 12 + t.getUTCMonth(); }
    function yearOf(day) { return new Date(T0 + day * DAY).getUTCFullYear(); }
    var D1 = toDay("2023-10-08"), D1E = toDay("2024-11-27"), D2 = toDay("2026-03-02"), DBASE = toDay("2023-01-01");
    var LAST = 0;
    Object.keys(X.covered || {}).forEach(function (k) { LAST = Math.max(LAST, toDay(X.covered[k])); });
    var ZONE_PCT = root.getAttribute("data-zone-pct") || "6";
    var DIST = EN && X.districts_en ? X.districts_en : X.districts, LC = EN && X.lc_en ? X.lc_en : X.lc;
    function distOf(name) { return EN ? name + " district" : "قضاء " + name; }
    function phaseOf(day) { return day < D1 ? 0 : day <= D1E ? 1 : day < D2 ? 2 : 3; }
    var SENSORS = X.sensors || [], SENSOR_LIST = SENSORS.join(EN ? " and " : " و ");
    MODES.sensor = { cats: SENSORS.slice(), colors: SENSORS.map(function (_, k) { return String(k % 4 + 1); }) };
    function vName(k) { return tx(X.villages[k], "n"); }

    /* ---------- سجل الهجمات: مصادر التوثيق والعدد وطبيعة الموقع، كلها من البيانات ---------- */
    X.inc.forEach(function (inc) { if (typeof inc.d !== "number") inc.d = toDay(inc.date); });
    var W = X.inc.map(function (inc) { var w = Math.round(+inc.attacks); return w > 0 ? w : 1; });   // سجل بلا الحقل attacks يُعدّ هجوماً واحداً
    var MULTI = W.some(function (w) { return w > 1; });
    function sumW(list) { var s = 0; list.forEach(function (jj) { s += W[jj]; }); return s; }
    /* الهجوم الموحَّد: بلدة في يوم. السجل الوارد في مصدرين، والسجلات المتعددة لبلدة واحدة في يوم واحد، تُعدّ هجوماً واحداً (الحقل u). */
    function uKey(jj) { var inc = X.inc[jj]; return inc.u || inc.dup || inc.id || ("#" + jj); }
    function uniqN(list) { var seen = {}, n = 0; list.forEach(function (jj) { var u = uKey(jj); if (!seen[u]) { seen[u] = 1; n++; } }); return n; }
    var TIER = {}, TIERS = [], tierUsed = {};
    X.inc.forEach(function (inc) { tierUsed[inc.tier] = true; });
    function addTier(key, label, color) {
      if (key === undefined || key === null || TIER[key] || !tierUsed[key]) return;
      TIER[key] = { label: label || String(key), color: color === undefined || color === null ? null : String(color) };
      TIERS.push(key);
    }
    if (Array.isArray(X.tiers)) {
      X.tiers.forEach(function (t) { if (t && typeof t === "object") addTier(t.key !== undefined ? t.key : t.id, tx(t, "label") || tx(t, "name"), t.color); });
    } else if (X.tiers && typeof X.tiers === "object") {
      Object.keys(X.tiers).forEach(function (k) { var t = X.tiers[k]; addTier(k, typeof t === "string" ? t : t && (tx(t, "label") || tx(t, "name")), t && t.color); });
    }
    Object.keys(tierUsed).sort().forEach(function (k) { addTier(k, null, null); });     // مصدر في السجل لم يرد في x.tiers
    var spare = ["4", "2", "3", "5"].filter(function (c) { return !TIERS.some(function (k) { return TIER[k].color === c; }); });
    TIERS.forEach(function (k) { if (!TIER[k].color) TIER[k].color = spare.shift() || "muted"; });
    function tierHex(k) { return HEX[TIER[k] ? TIER[k].color : ""] || MUTED; }
    function landOf(inc) { var v = inc.landscape !== undefined ? inc.landscape : inc.land; return v === undefined || v === null || v === "" ? "" : String(v); }
    var LANDS = [], landNone = false;
    X.inc.forEach(function (inc) { var v = landOf(inc); if (!v) landNone = true; else if (LANDS.indexOf(v) < 0) LANDS.push(v); });
    var HAS_LAND = LANDS.length > 0;
    if (HAS_LAND && landNone) LANDS.push("");
    function landLabel(k) {
      if (k === "") return EN ? "Not classified" : "غير مصنَّف";
      var defs = X.landscapes || X.landscape_labels, hit = null;
      if (Array.isArray(defs)) defs.forEach(function (o) { if (o && (o.key === k || o.id === k)) hit = tx(o, "label") || tx(o, "name"); });
      else if (defs && typeof defs === "object" && defs[k]) hit = typeof defs[k] === "string" ? defs[k] : (tx(defs[k], "label") || tx(defs[k], "name"));
      return hit || LAND_FALLBACK[k] || k.replace(/_/g, " ");
    }
    function incPlace(inc) { var p = tx(inc, "place") || ""; return EN ? p : ((window.PLACE_AR || {})[p] || p); }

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
    /* لكل سجل هجوم: النقاط الواقعة ضمن نصف القطر، مع فارق الأيام عن يوم الهجوم (حتى 30 يوماً قبله وبعده) */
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
    /* القرى: مضلّعاتها لمعرفة قرية كل هجوم وكل نقرة على الخريطة */
    var VP = d.villages.map(function (v) { var pl = polys(v.g); return { pl: pl, bb: bboxOf(pl) }; });
    function villageAt(lon, lat) {
      for (var k = 0; k < VP.length; k++) {
        var b = VP[k].bb;
        if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
        if (inPolys(lon, lat, VP[k].pl)) return k;
      }
      return -1;
    }
    var incVil = X.inc.map(function (inc) { return villageAt(inc.lon, inc.lat); });
    var incDist = X.inc.map(function (inc, jj) { return inc.dist || (incVil[jj] >= 0 ? X.villages[incVil[jj]].d : null); });
    /* حصة كل مساحة محترقة داخل أراضي القرية: شبكة عيّنات فوق المضلّع (تُحسب عند اختيار القرية ثم تُحفظ) */
    var BP = null, vbCache = {};
    function villageBurnt(k) {
      if (vbCache[k]) return vbCache[k];
      if (!BP) BP = X.ba.map(function (b) { var pl = polys(b.geo); return pl.length ? { pl: pl, bb: bboxOf(pl) } : null; });
      var out = [], v = VP[k], S = 16;
      X.ba.forEach(function (b, j) {
        var g = BP[j];
        if (!g) return;
        var bb = g.bb;
        if (bb[2] < v.bb[0] || bb[0] > v.bb[2] || bb[3] < v.bb[1] || bb[1] > v.bb[3]) return;
        var nin = 0, both = 0;
        for (var a = 0; a < S; a++) {
          for (var c = 0; c < S; c++) {
            var x = bb[0] + (a + 0.5) * (bb[2] - bb[0]) / S, y = bb[1] + (c + 0.5) * (bb[3] - bb[1]) / S;
            if (inPolys(x, y, g.pl)) { nin++; if (inPolys(x, y, v.pl)) both++; }
          }
        }
        var f = nin ? both / nin : (inPolys(b.x, b.y, v.pl) ? 1 : 0);
        if (f > 0) out.push([j, f]);
      });
      vbCache[k] = out;
      return out;
    }

    /* ---------- الحالة ---------- */
    var PRESETS = [
      ["since", EN ? "Since 8 October 2023" : "منذ 8 تشرين الأول 2023", D1, LAST, 0],
      ["all", (EN ? "The whole period since " : "كل الفترة منذ ") + Y0, 0, LAST, 0],
      ["war1", EN ? "First war: 8 October 2023 to 27 November 2024" : "الحرب الأولى: 8 تشرين الأول 2023 إلى 27 تشرين الثاني 2024", D1, D1E, 0],
      ["inter", EN ? "Between the two wars: 28 November 2024 to 1 March 2026" : "بين الحربين: 28 تشرين الثاني 2024 إلى 1 آذار 2026", D1E + 1, D2 - 1, 0],
      ["war2", EN ? "Since 2 March 2026" : "منذ 2 آذار 2026", D2, LAST, 0],
      ["wy1", EN ? "First war year: from 8 October 2023" : "سنة الحرب الأولى: من 8 تشرين الأول 2023", D1, toDay("2024-10-07"), 1],
      ["wy2", EN ? "Second war year: from 8 October 2024" : "سنة الحرب الثانية: من 8 تشرين الأول 2024", toDay("2024-10-08"), toDay("2025-10-07"), 1],
      ["wy3", EN ? "Third war year: from 8 October 2025" : "سنة الحرب الثالثة: من 8 تشرين الأول 2025", toDay("2025-10-08"), toDay("2026-10-07"), 1],
      ["wy_all", EN ? "The three war years: through 7 October 2026" : "سنوات الحرب الثلاث: حتى 7 تشرين الأول 2026", D1, toDay("2026-10-07"), 1],
      ["wy_pre", EN ? "Three years before the war: 8 October 2020 to 7 October 2023" : "ثلاث سنوات قبل الحرب: 8 تشرين الأول 2020 إلى 7 تشرين الأول 2023", toDay("2020-10-08"), toDay("2023-10-07"), 1]
    ];
    if (X.base_years && X.base_years.length) {
      var bY0 = X.base_years[0], bY1 = X.base_years[X.base_years.length - 1];
      PRESETS.splice(2, 0, ["base", (EN ? "Comparison years: " : "سنوات المقارنة: ") + bY0 + (EN ? " to " : " إلى ") + bY1, toDay(bY0 + "-01-01"), toDay(bY1 + "-12-31"), 0]);
    }
    for (i = yearOf(LAST); i >= Y0; i--) PRESETS.push(["y" + i, String(i), toDay(i + "-01-01"), toDay(i + "-12-31"), 2]);
    var PRESET_GROUPS = EN ? ["Phases", "War years (starting 8 October)", "Calendar years"] : ["المراحل", "سنوات الحرب (تبدأ في 8 تشرين الأول)", "السنوات"];

    function defaults() {
      var tiers = {}, lands = {};
      TIERS.forEach(function (k) { tiers[k] = true; });
      LANDS.forEach(function (k) { lands[k] = true; });
      return { a: D1, b: LAST, preset: DEFAULTS.preset, sensor: DEFAULTS.sensor, groups: [true, true, true, false], dist: -1, village: -1, dn: "all",
        tiers: tiers, lands: lands, near: false, nearDays: 2, group: DEFAULTS.group, color: DEFAULTS.color, sel: null };
    }
    var st = defaults(), layerOn = {}, back = null;
    Object.keys(LAYER_DEFAULTS).forEach(function (k) { layerOn[k] = LAYER_DEFAULTS[k]; });
    function resetState() {
      st = defaults(); back = null;
      Object.keys(LAYER_DEFAULTS).forEach(function (k) { layerOn[k] = LAYER_DEFAULTS[k]; });
    }

    function sensorOk(sv) { return st.sensor < 0 || sv === st.sensor; }
    function dnOk(k) { return st.dn === "all" || P.n[k] === (st.dn === "night" ? 1 : 0); }
    function baseOk(k) { return sensorOk(P.s[k]) && st.groups[P.g[k]] && (st.dist < 0 || P.k[k] === st.dist) && dnOk(k); }
    function incOk(jj, usePeriod) {
      var inc = X.inc[jj];
      return !!st.tiers[inc.tier] && (!HAS_LAND || !!st.lands[landOf(inc)]) && (st.dist < 0 || incDist[jj] === X.districts[st.dist]) &&
        (st.village < 0 || incVil[jj] === st.village) && (!usePeriod || (inc.d >= st.a && inc.d <= st.b));
    }
    function catOf(k) { return st.color === "period" ? pph[k] : st.color === "group" ? P.g[k] : st.color === "sensor" ? P.s[k] : P.n[k]; }
    function incHit(inc) { return (inc.n || 0) > 0 || (inc.bp || 0) > 0; }
    function sensorLabel() { return st.sensor < 0 ? SENSOR_LIST : SENSORS[st.sensor]; }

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
    layers.zone = L.geoJSON(d.zone, { renderer: svgBase, style: { color: ZONE, weight: 3, fillColor: ZONE, fillOpacity: 0.1 }, interactive: false });
    layers.april = L.geoJSON(d.april, { renderer: svgBase, style: { color: ZONE, weight: 1.5, dashArray: "6 5", fill: false }, interactive: false });
    layers.pilots = L.layerGroup((d.pilots || []).map(function (g) {
      return L.geoJSON(g, { renderer: svgBase, style: { color: INK, weight: 1.5, dashArray: "2 4", fillOpacity: 0.04, fillColor: INK }, interactive: false });
    }));
    /* طبقات مرجعية من حزمة خرائط الفريق: الخط الأزرق، الحزام الأمني السابق، ومضلّع الفريق للخط الأصفر */
    function refLayer(list, style) {
      return L.layerGroup((list || []).map(function (o) { return L.geoJSON(o.g, { renderer: svgBase, style: style, interactive: false }); }));
    }
    layers.blue = refLayer(d.blue, { color: BLUE_LINE, weight: 2, dashArray: "8 4", fill: false });
    layers.belt85 = refLayer(d.belt85, { color: MUTED, weight: 1.5, dashArray: "3 3", fillColor: MUTED, fillOpacity: 0.07 });
    layers.teamline = refLayer(d.teamline, { color: INK, weight: 1.5, dashArray: "6 3", fill: false });

    function villageStyle(v, share) {
      return {
        color: INK, weight: v.pos === "inside" ? 0.8 : 1.5, opacity: v.pos === "inside" ? 0.6 : 0.85,
        dashArray: v.pos === "adjacent" ? "5 4" : null,
        fillColor: HEX["1"], fillOpacity: share === null || share <= 0 ? 0.01 : 0.1 + 0.6 * share
      };
    }
    var vCount = zeros(d.villages.length);
    var vilLayers = d.villages.map(function (v) { return L.geoJSON(v.g, { renderer: cvShapes, style: villageStyle(v, null), interactive: false }); });
    layers.villages = L.layerGroup(vilLayers);
    function villagePos(v) {
      if (EN) return v.pos === "inside" ? "Inside the zone" : v.pos === "cut" ? "Cut by the line: " + Math.round(v.pz) + "% of its land inside the zone" : "Adjacent to the line from outside";
      return v.pos === "inside" ? "داخل المنطقة" : v.pos === "cut" ? "يقطعها الخط: " + Math.round(v.pz) + "% من أراضيها داخل المنطقة" : "ملاصقة للخط من الخارج";
    }
    function villageButton(k, parent) {
      var on = st.village === k;
      var b = h("button", "pf-pop-btn", on ? (EN ? "Clear the village selection" : "إلغاء اختيار القرية") : (EN ? "Show this village’s charts" : "عرض رسوم القرية"), parent);
      b.type = "button";
      b.addEventListener("click", function () { map.closePopup(); setVillage(on ? -1 : k); });
    }
    function villagePopup(k, latlng) {
      var v = d.villages[k];
      var box2 = popup(EN ? [
        tx(v, "n") + " · " + tx(v, "d"), villagePos(v), "Area: " + v.a + " km²",
        "Fire points in the current selection: " + n0(vCount[k]),
        "Share of its land burnt since October 2023: " + v.bp + "%"
      ] : [
        v.n + " · " + v.d, villagePos(v), "المساحة: " + v.a + " كلم²",
        "نقاط الحرائق في الاختيار الحالي: " + n0(vCount[k]),
        "احترق من أراضيها منذ تشرين الأول 2023: " + v.bp + "%"
      ]);
      villageButton(k, box2);
      L.popup().setLatLng(latlng).setContent(box2).openOn(map);
    }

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

    layers.hrw17 = L.layerGroup((d.hrw17 || []).map(function (m) {
      return L.circleMarker([m.lat, m.lon], { renderer: svgOver, radius: 9, color: INK, weight: 1.25, dashArray: m.airburst ? null : "3 3", fill: false })
        .bindPopup(popup(EN ? [tx(m, "name"), "Human Rights Watch verified the use of white phosphorus here up to June 2024.", m.airburst ? "Airburst over residential areas." : null]
          : [m.name, "تحققت هيومن رايتس ووتش من استخدام الفوسفور الأبيض هنا حتى حزيران 2024.", m.airburst ? "تفجير جوي فوق مناطق سكنية." : null]));
    }));
    layers.rings = L.layerGroup();
    var selRing = L.layerGroup().addTo(map), vilSel = L.layerGroup().addTo(map), shownVillage = -1;

    /* الهجمات: معيَّنات بلون مصدر التوثيق، وداخل المعيَّن عدد الهجمات حين يزيد السجل على هجوم واحد.
       السجلات التي تتشارك الموقع نفسه تُزاح أفقياً كي تبقى كلها قابلة للنقر. */
    var sameSpot = {};
    X.inc.forEach(function (inc, k) { var key = inc.lon + "," + inc.lat; (sameSpot[key] = sameSpot[key] || []).push(k); });
    var incMarkers = X.inc.map(function (inc, k) {
      var grp = sameSpot[inc.lon + "," + inc.lat], pos = grp.indexOf(k), w = W[k], size = w > 1 ? (w >= 5 ? 21 : 17) : 12;
      var icon = L.divIcon({ className: "", iconSize: [size, size], iconAnchor: [size / 2 - (pos - (grp.length - 1) / 2) * 13, size / 2],
        html: '<span class="xp-inc' + (w > 1 ? " xp-inc--n" : "") + '" style="background:' + tierHex(inc.tier) + ";width:" + size + "px;height:" + size + 'px">' + (w > 1 ? "<b>" + w + "</b>" : "") + "</span>" });
      var title = incPlace(inc) + SEP + dateAr(inc.date, inc.approx) + (w > 1 ? SEP + (EN ? w + " attacks" : "عدد الهجمات: " + w) : "");
      var m = L.marker([inc.lat, inc.lon], { icon: icon, title: title, alt: (EN ? "White phosphorus attack: " : "هجوم فوسفور أبيض: ") + incPlace(inc), riseOnHover: true });
      m.on("click", function () { select(k, true); });
      m.on("keypress", function (ev) { if (ev.originalEvent && ev.originalEvent.key === "Enter") select(k, true); });
      return m;
    });
    layers.inc = L.layerGroup();
    layers.pf = L.layerGroup((X.pf || []).map(function (f) {
      var icon = L.divIcon({ className: "", html: '<span class="xp-pf"></span>', iconSize: [14, 14], iconAnchor: [7, 7] });
      return L.marker([f.lat, f.lon], { icon: icon, title: tx(f, "title") }).bindPopup(popup(EN ? [
        tx(f, "title"), tx(f, "what"), "Detected in the places named: " + n0(f.n) + " thermal detections, " + n0(f.ha) + " hectares burnt."
      ] : [
        f.title, f.what, "المرصود في الأماكن المذكورة: " + n0(f.n) + " نقطة حرارية، " + n0(f.ha) + " هكتار محترق."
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
    /* نقرة على الخريطة: أقرب نقطة حريق ظاهرة، وإلا القرية التي تقع النقرة داخل أراضيها */
    map.on("click", function (ev) {
      map.scrollWheelZoom.enable();
      var best = -1, k;
      if (layerOn.points && vis.length) {
        var scale = 256 * Math.pow(2, map.getZoom()), o = map.getPixelBounds().min, cp = ev.containerPoint, bd = 64;
        for (k = 0; k < vis.length; k++) {
          var dx = mx[vis[k]] * scale - o.x - cp.x, dy = my[vis[k]] * scale - o.y - cp.y, dd = dx * dx + dy * dy;
          if (dd < bd) { bd = dd; best = vis[k]; }
        }
      }
      if (best >= 0) {
        var where = GROUPS[P.g[best]];
        if (P.v[best] >= 0 && X.villages[P.v[best]]) where += " · " + vName(P.v[best]);
        if (P.k[best] >= 0) where += " · " + distOf(DIST[P.k[best]]);
        var pb = popup([
          (EN ? "Active fire point · " : "نقطة حريق نشطة · ") + SENSORS[P.s[best]], dateAr(toIso(P.d[best])),
          EN ? (P.n[best] ? "Nighttime detection" : "Daytime detection") + " · Radiative power: " + P.f[best] + " MW"
            : (P.n[best] ? "رصد ليلي" : "رصد نهاري") + " · القدرة الإشعاعية: " + P.f[best] + " ميغاواط", where
        ]);
        if (P.v[best] >= 0 && X.villages[P.v[best]]) villageButton(P.v[best], pb);
        L.popup().setLatLng([P.y[best] / 1e4, P.x[best] / 1e4]).setContent(pb).openOn(map);
        return;
      }
      if (ev.sourceTarget && ev.sourceTarget !== map) return;     // النقرة أصابت مساحة محترقة أو علامة لها نافذتها
      k = villageAt(ev.latlng.lng, ev.latlng.lat);
      if (k >= 0) villagePopup(k, ev.latlng);
    });

    /* ---------- عناصر الواجهة ---------- */
    function q(sel) { return root.querySelector(sel); }
    function qa(sel, fn) { Array.prototype.forEach.call(root.querySelectorAll(sel), fn); }
    var ui = {
      period: q('[data-xp="period"]'), group: q('[data-xp="group"]'),
      from: q('[data-xp="from"]'), to: q('[data-xp="to"]'), sensor: q('[data-xp="sensor"]'), dist: q('[data-xp="dist"]'), village: q('[data-xp="village"]'),
      dn: q('[data-xp="dn"]'), color: q('[data-xp="color"]'), near: q('[data-xp="near"]'), nearDays: q('[data-xp="neardays"]'),
      tiers: q("#xp-tiers"), lands: q("#xp-lands"), landSet: q("#xp-land-set"),
      status: q("#xp-status"), chips: q("#xp-chips"), adv: q("#xp-adv"), advN: q("#xp-adv-n"),
      modal: q("#xp-modal"), form: q("#xp-form"), mClose: q("#xp-modal-x"), mCancel: q("#xp-m-cancel"), mReset: q("#xp-m-reset"), mMsg: q("#xp-m-msg"),
      kpis: q("#xp-kpis"), legend: q("#xp-legend"), legendBox: q("#xp-legend-box"), detail: q("#xp-detail"), charts: q("#xp-charts"), side: q("#xp-side"),
      csv: q("#xp-csv"), cover: q("#xp-cover"), bar: q("#xp-bar"), grid: q(".pf-grid")
    };
    function checkbox(parent, attr, value, text) {
      var lab = h("label", null, null, parent), inp = h("input", null, null, lab);
      inp.type = "checkbox"; inp.setAttribute(attr, value);
      lab.appendChild(document.createTextNode(" " + text));
    }
    if (ui.period) {
      PRESET_GROUPS.forEach(function (name, gi) {
        var og = document.createElement("optgroup");
        og.label = name;
        PRESETS.forEach(function (p) { if (p[4] === gi) h("option", null, p[1], og).value = p[0]; });
        ui.period.appendChild(og);
      });
      h("option", null, EN ? "Custom period…" : "فترة مخصصة…", ui.period).value = "custom";
    }
    if (ui.sensor) {
      h("option", null, (EN ? "All satellites: " : "كل الأقمار: ") + SENSOR_LIST, ui.sensor).value = "-1";
      SENSORS.forEach(function (name, k) { h("option", null, name + (EN ? " alone" : " وحده"), ui.sensor).value = String(k); });
    }
    if (ui.dist) {
      h("option", null, EN ? "All districts" : "كل الأقضية", ui.dist).value = "-1";
      DIST.forEach(function (name, k) { h("option", null, name, ui.dist).value = String(k); });
    }
    if (ui.village) {
      h("option", null, EN ? "All villages" : "كل القرى", ui.village).value = "-1";
      var byDist = {}, distNames = [];
      X.villages.forEach(function (v, k) { var dn = tx(v, "d") || ""; if (!byDist[dn]) { byDist[dn] = []; distNames.push(dn); } byDist[dn].push(k); });
      distNames.sort(function (a, b) { return DIST.indexOf(a) - DIST.indexOf(b); });
      distNames.forEach(function (dn) {
        var og = document.createElement("optgroup");
        og.label = dn ? distOf(dn) : "";
        byDist[dn].sort(function (a, b) { return vName(a).localeCompare(vName(b), EN ? "en" : "ar"); })
          .forEach(function (k) { h("option", null, vName(k), og).value = String(k); });
        ui.village.appendChild(og);
      });
    }
    if (ui.tiers) TIERS.forEach(function (tk) { checkbox(ui.tiers, "data-xp-tier", tk, TIER[tk].label); });
    if (ui.lands && HAS_LAND) LANDS.forEach(function (lk) { checkbox(ui.lands, "data-xp-land", lk, landLabel(lk)); });
    if (ui.landSet) ui.landSet.hidden = !HAS_LAND;
    [ui.from, ui.to].forEach(function (inp) { if (inp) { inp.min = X.t0; inp.max = toIso(LAST); } });

    function setRange(a, b, preset) {
      st.a = Math.max(0, Math.min(a, b)); st.b = Math.min(LAST, Math.max(a, b)); st.preset = preset || "custom";
    }
    function presetFor(a, b) {
      for (var k = 0; k < PRESETS.length; k++) if (PRESETS[k][2] === a && Math.min(LAST, PRESETS[k][3]) === b) return PRESETS[k][0];
      return "custom";
    }
    function syncBar() {
      if (ui.period) ui.period.value = st.preset;
      if (ui.group) ui.group.value = st.group;
    }
    /* النافذة: حقولها مسودة. تُملأ من حالة ما، وتُقرأ إلى الحالة الفعلية عند «تطبيق» فقط. */
    function fillModal(s, lay) {
      if (ui.from) ui.from.value = toIso(s.a);
      if (ui.to) ui.to.value = toIso(s.b);
      if (ui.sensor) ui.sensor.value = String(s.sensor);
      if (ui.dist) ui.dist.value = String(s.dist);
      if (ui.village) ui.village.value = String(s.village);
      if (ui.dn) ui.dn.value = s.dn;
      if (ui.color) ui.color.value = s.color;
      if (ui.near) ui.near.checked = s.near;
      if (ui.nearDays) ui.nearDays.value = String(s.nearDays);
      qa("[data-xp-g]", function (inp) { inp.checked = !!s.groups[+inp.getAttribute("data-xp-g")]; });
      qa("[data-xp-tier]", function (inp) { inp.checked = !!s.tiers[inp.getAttribute("data-xp-tier")]; });
      qa("[data-xp-land]", function (inp) { inp.checked = !!s.lands[inp.getAttribute("data-xp-land")]; });
      qa("[data-map-layer]", function (inp) { inp.checked = !!lay[inp.getAttribute("data-map-layer")]; });
      if (ui.mMsg) ui.mMsg.textContent = "";
    }
    function readModal() {
      var a = ui.from && ui.from.value ? toDay(ui.from.value) : st.a, b = ui.to && ui.to.value ? toDay(ui.to.value) : st.b;
      var lo = Math.max(0, Math.min(a, b)), hi = Math.min(LAST, Math.max(a, b));
      if (lo !== st.a || hi !== st.b) { setRange(lo, hi, presetFor(lo, hi)); back = null; }
      if (ui.sensor) st.sensor = parseInt(ui.sensor.value, 10);
      if (ui.dist) st.dist = parseInt(ui.dist.value, 10);
      if (ui.village) st.village = parseInt(ui.village.value, 10);
      if (st.village >= 0) st.dist = -1;
      if (ui.dn) st.dn = ui.dn.value;
      if (ui.color) st.color = ui.color.value;
      if (ui.near) st.near = ui.near.checked;
      if (ui.nearDays) st.nearDays = parseInt(ui.nearDays.value, 10) || 0;
      qa("[data-xp-g]", function (inp) { st.groups[+inp.getAttribute("data-xp-g")] = inp.checked; });
      qa("[data-xp-tier]", function (inp) { st.tiers[inp.getAttribute("data-xp-tier")] = inp.checked; });
      qa("[data-xp-land]", function (inp) { st.lands[inp.getAttribute("data-xp-land")] = inp.checked; });
      qa("[data-map-layer]", function (inp) { layerOn[inp.getAttribute("data-map-layer")] = inp.checked; });
    }
    function openModal(focus) {
      if (!ui.modal) return;
      fillModal(st, layerOn);
      if (ui.modal.showModal) { if (!ui.modal.open) ui.modal.showModal(); } else ui.modal.setAttribute("open", "");
      if (focus && focus.focus) focus.focus();
    }
    function closeModal() {
      if (!ui.modal) return;
      if (ui.modal.close) ui.modal.close(); else ui.modal.removeAttribute("open");
    }
    if (ui.modal) {
      var downOnBackdrop = false;
      ui.modal.addEventListener("pointerdown", function (ev) { downOnBackdrop = ev.target === ui.modal; });
      ui.modal.addEventListener("click", function (ev) { if (ev.target === ui.modal && downOnBackdrop) closeModal(); });   /* نقرة خارج الصندوق: إغلاق بلا تطبيق */
      ui.modal.addEventListener("close", function () { if (ui.adv) ui.adv.focus(); });
      /* حبس التركيز: Tab من آخر عنصر يعود إلى الأول، وShift+Tab من الأول يذهب إلى الأخير */
      ui.modal.addEventListener("keydown", function (ev) {
        if (ev.key !== "Tab") return;
        var f = Array.prototype.filter.call(ui.modal.querySelectorAll("button, select, input, a[href]"), function (e) { return !e.disabled && e.tabIndex >= 0 && e.offsetParent !== null; });
        if (!f.length) return;
        var act = document.activeElement, inside = ui.modal.contains(act);
        if (ev.shiftKey && (!inside || act === f[0])) { ev.preventDefault(); f[f.length - 1].focus(); }
        else if (!ev.shiftKey && (!inside || act === f[f.length - 1])) { ev.preventDefault(); f[0].focus(); }
      });
    }
    if (ui.adv) ui.adv.addEventListener("click", function () { openModal(); });
    if (ui.mClose) ui.mClose.addEventListener("click", closeModal);
    if (ui.mCancel) ui.mCancel.addEventListener("click", closeModal);
    if (ui.mReset) ui.mReset.addEventListener("click", function () {
      fillModal(defaults(), LAYER_DEFAULTS);
      if (ui.mMsg) ui.mMsg.textContent = EN ? "Fields are back to the defaults. Apply to use them." : "عادت الحقول إلى الافتراضي. اضغط «تطبيق» لاعتمادها.";
    });
    if (ui.form) ui.form.addEventListener("submit", function (ev) { ev.preventDefault(); readModal(); closeModal(); afterFilter(); });
    /* داخل النافذة: اختيار قرية يلغي حصر القضاء، واختيار قضاء يلغي القرية */
    if (ui.village && ui.dist) {
      ui.village.addEventListener("change", function () { if (ui.village.value !== "-1") ui.dist.value = "-1"; });
      ui.dist.addEventListener("change", function () { if (ui.dist.value !== "-1") ui.village.value = "-1"; });
    }
    /* فلترا الشريط يُطبَّقان فوراً */
    if (ui.period) ui.period.addEventListener("change", function () {
      if (ui.period.value === "custom") { ui.period.value = st.preset; openModal(ui.from); return; }
      for (var k = 0; k < PRESETS.length; k++) if (PRESETS[k][0] === ui.period.value) setRange(PRESETS[k][2], PRESETS[k][3], PRESETS[k][0]);
      back = null;
      afterFilter();
    });
    if (ui.group) ui.group.addEventListener("change", function () { st.group = ui.group.value; afterFilter(); });
    if (ui.csv) ui.csv.addEventListener("click", exportCsv);
    if (ui.cover) {
      var cov = Object.keys(X.covered || {}).map(function (k) { return (COVER_NAME[k] || k) + (EN ? " through " : " حتى ") + dateAr(X.covered[k]); }).join(SEP);
      ui.cover.textContent = EN ? "Sources: fire points NASA FIRMS (" + cov + "), burnt areas EFFIS (through " + dateAr(d.meta.ba_last) +
        "), zone boundary from the two Israeli army maps published on 19 April and 18 June 2026."
        : "المصادر: نقاط الحرائق NASA FIRMS (" + cov + ")، المساحات المحترقة EFFIS (حتى " + dateAr(d.meta.ba_last) +
        ")، حدود المنطقة عن خريطتَي الجيش الإسرائيلي المنشورتين في 19 نيسان و18 حزيران 2026.";
    }

    /* ---------- شرائح الفلاتر الفعّالة ---------- */
    function sameLayers() { return Object.keys(LAYER_DEFAULTS).every(function (k) { return !!layerOn[k] === !!LAYER_DEFAULTS[k]; }); }
    function ofTotal(n, m) { return n + (EN ? " of " : " من ") + m; }
    function chips() {
      if (!ui.chips) return;
      clear(ui.chips);
      var list = [], def = defaults();
      function add(text, undo) { list.push([text, undo]); }
      if (st.preset === "custom") {
        add((EN ? "Period: " : "الفترة: ") + dateAr(toIso(st.a)) + (st.a === st.b ? "" : (EN ? " to " : " إلى ") + dateAr(toIso(st.b))), function () {
          if (back) setRange(back.a, back.b, back.preset); else setRange(def.a, def.b, def.preset);
          back = null;
        });
      }
      if (st.village >= 0) add((EN ? "Village: " : "القرية: ") + vName(st.village), function () { st.village = -1; });
      if (st.dist >= 0) add((EN ? "District: " : "القضاء: ") + DIST[st.dist], function () { st.dist = -1; });
      if (st.groups.join() !== def.groups.join()) {
        var gs = GROUPS_SHORT.filter(function (_, k) { return st.groups[k]; });
        add((EN ? "Area: " : "النطاق: ") + (gs.length ? gs.join(SEP) : (EN ? "none" : "لا شيء")), function () { st.groups = def.groups; });
      }
      if (st.sensor >= 0) add((EN ? "Satellite: " : "القمر الصناعي: ") + SENSORS[st.sensor], function () { st.sensor = -1; });
      if (st.dn !== "all") add(st.dn === "night" ? (EN ? "Nighttime detections only" : "الرصد الليلي فقط") : (EN ? "Daytime detections only" : "الرصد النهاري فقط"), function () { st.dn = "all"; });
      var onT = TIERS.filter(function (k) { return st.tiers[k]; });
      if (onT.length < TIERS.length) {
        add((EN ? "Attack sources: " : "مصادر الهجمات: ") + (onT.length === 1 ? TIER[onT[0]].label : ofTotal(onT.length, TIERS.length)), function () { st.tiers = def.tiers; });
      }
      var onL = LANDS.filter(function (k) { return st.lands[k]; });
      if (onL.length < LANDS.length) {
        add((EN ? "Attack site type: " : "طبيعة موقع الهجوم: ") + (onL.length === 1 ? landLabel(onL[0]) : ofTotal(onL.length, LANDS.length)), function () { st.lands = def.lands; });
      }
      if (st.near) add(EN ? "Near an attack only: " + R + " km, up to " + st.nearDays + " days after" : "قرب هجوم فقط: " + R + " كلم، حتى " + st.nearDays + " يوم بعده", function () { st.near = false; });
      if (st.sel !== null) add((EN ? "Selected attack: " : "الهجوم المختار: ") + incPlace(X.inc[st.sel]) + SEP + dateAr(X.inc[st.sel].date, X.inc[st.sel].approx), function () { st.sel = null; });
      if (st.color !== def.color) add((EN ? "Colored by " : "التلوين بحسب ") + COLOR_LABEL[st.color], function () { st.color = def.color; });
      if (!sameLayers()) add(EN ? "Map layers: changed" : "طبقات الخريطة: معدَّلة", function () { Object.keys(LAYER_DEFAULTS).forEach(function (k) { layerOn[k] = LAYER_DEFAULTS[k]; }); });
      list.forEach(function (it) {
        var li = h("li", null, null, ui.chips), b = h("button", "pf-chip", null, li);
        b.type = "button";
        b.setAttribute("aria-label", (EN ? "Remove filter: " : "إزالة الفلتر: ") + it[0]);
        h("span", null, it[0], b);
        h("span", "pf-chip__x", "×", b).setAttribute("aria-hidden", "true");
        b.addEventListener("click", function () { it[1](); afterFilter(); if (ui.adv) ui.adv.focus(); });
      });
      if (list.length) {
        var li2 = h("li", null, null, ui.chips), all = h("button", "pf-chip pf-chip--all", EN ? "Clear all" : "مسح الكل", li2);
        all.type = "button";
        all.addEventListener("click", function () { resetState(); touched = false; afterFilter(); fit(); if (ui.adv) ui.adv.focus(); });
      }
      var nAdv = list.length - (st.sel !== null ? 1 : 0);
      if (ui.advN) { ui.advN.textContent = nAdv ? String(nAdv) : ""; ui.advN.hidden = !nAdv; }
      layout();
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
      tiles[k].note.hidden = !note;
    }
    function setCounts(items) {
      if (!ui.status) return;
      clear(ui.status);
      items.forEach(function (it) { var sp = h("span", null, it[0] + ": ", ui.status); h("b", null, it[1], sp); });
    }

    /* الرسوم المرتبطة بالخريطة */
    var figs = {};
    if (ui.charts && window.Viz) {
      [["combo", "platform-fires-and-wp-attacks", true], ["villages", "platform-fires-by-village", false], ["group", "platform-fires-by-group", false],
        ["burnt", "platform-burnt-by-group", false], ["epoch", "platform-fires-around-wp-attacks", true]].forEach(function (f) {
        figs[f[0]] = window.Viz.skeleton(f[1], f[2] ? "viz--wide" : "");
        ui.charts.appendChild(figs[f[0]]);
      });
    }
    var SRC_FIRMS = EN ? "Source: NASA FIRMS." : "المصدر: NASA FIRMS.", SRC_EFFIS = EN ? "Source: EFFIS." : "المصدر: EFFIS.";
    var SRC_BOTH = EN ? "Sources: NASA FIRMS and the white phosphorus attack register." : "المصدران: NASA FIRMS وسجل هجمات الفوسفور الأبيض.";
    var UNIT = EN ? "thermal detections" : "نقطة حرارية", FP = EN ? "Fire points" : "نقاط الحرائق";
    function unitSensors() { return UNIT + " (" + sensorLabel() + ")"; }

    /* محور الرسم الزمني: أيام الفترة المختارة إن قصرت، وأشهرها إن طالت */
    function bins() {
      var daily = (st.b - st.a) < DAILY_MAX, n, names = [], ticks = [], labels = [], k, t2, m0 = 0;
      if (daily) {
        n = st.b - st.a + 1;
        for (k = 0; k < n; k++) {
          t2 = new Date(T0 + (st.a + k) * DAY);
          names.push(t2.getUTCDate() + " " + MONTHS[t2.getUTCMonth()] + " " + t2.getUTCFullYear());
          labels.push(t2.getUTCDate() + "/" + (t2.getUTCMonth() + 1));
          if (n <= 10 || k % 7 === 0) ticks.push(k);
        }
      } else {
        m0 = monthOf(st.a); n = monthOf(st.b) - m0 + 1;
        var step = n <= 14 ? 1 : n <= 30 ? 3 : n <= 60 ? 6 : 12;
        for (k = 0; k < n; k++) {
          var mi = (m0 + k) % 12, yr = Y0 + Math.floor((m0 + k) / 12);
          names.push(MONTHS[mi] + " " + yr);
          labels.push(step === 12 ? String(yr) : (mi + 1) + "/" + String(yr).slice(2));
          if (mi % step === 0) ticks.push(k);
        }
      }
      return { daily: daily, n: n, m0: m0, names: names, ticks: ticks, labels: labels,
        of: function (day) { return daily ? day - st.a : monthOf(day) - m0; } };
    }

    /* ---------- التحديث ---------- */
    function activeIncidents(usePeriod) {
      var out = [];
      X.inc.forEach(function (_, k) { if (incOk(k, usePeriod)) out.push(k); });
      return out;
    }
    var lastCounts = { points: 0, attacks: 0, records: 0, ha: 0 };
    function update() {
      var k, c, mode = MODES[st.color], nc = mode.cats.length, B = bins();
      var incIn = activeIncidents(true);
      if (st.sel !== null && incIn.indexOf(st.sel) < 0) { st.sel = null; showDetail(); }

      /* قناع «قرب هجوم»: نقاط ضمن نصف القطر، من يوم الهجوم إلى عدد الأيام المختار بعده */
      var mask = null;
      if (st.near) {
        mask = new Uint8Array(N);
        (st.sel !== null ? [st.sel] : incIn).forEach(function (jj) {
          var pr = near[jj];
          for (var a = 0; a < pr.length; a += 2) if (pr[a + 1] >= 0 && pr[a + 1] <= st.nearDays) mask[pr[a]] = 1;
        });
      }

      /* النقاط الظاهرة وسلسلتها الزمنية */
      vis = []; visCat = [];
      var series = []; for (c = 0; c < nc; c++) series.push(zeros(B.n));
      var baseMD = {}, zoneN = 0, lebN = 0, hasBase = !!(X.base_years && X.base_years.length), by0 = hasBase ? X.base_years[0] : 0, by1 = hasBase ? X.base_years[X.base_years.length - 1] : -1;
      vCount = zeros(d.villages.length);
      for (k = 0; k < N; k++) {
        var inP = P.d[k] >= st.a && P.d[k] <= st.b;
        if (inP && sensorOk(P.s[k]) && dnOk(k)) { lebN++; if (P.g[k] === 0) zoneN++; }
        if (!baseOk(k)) continue;
        var vOk = st.village < 0 || P.v[k] === st.village;
        if (vOk && py[k] >= by0 && py[k] <= by1) baseMD[pmd[k]] = (baseMD[pmd[k]] || 0) + 1;
        if (mask ? !mask[k] : !inP) continue;
        if (P.v[k] >= 0) vCount[P.v[k]]++;                     // ترتيب القرى لا يتبع فلتر القرية، كي يبقى التنقل بينها ممكناً
        if (!vOk) continue;
        var cat = catOf(k), at = B.daily ? P.d[k] - st.a : pm[k] - B.m0;
        vis.push(k); visCat.push(cat);
        if (at >= 0 && at < B.n) series[cat][at]++;
      }

      /* المساحات المحترقة: [رقم المضلّع، حصته داخل الاختيار] */
      var baSel = [], baHa = 0, baZone = 0;
      if (st.village >= 0) villageBurnt(st.village).forEach(function (p) { var b = X.ba[p[0]]; if (b.d >= st.a && b.d <= st.b) baSel.push(p); });
      else X.ba.forEach(function (b, kk) { if (b.d >= st.a && b.d <= st.b && st.groups[b.g] && (st.dist < 0 || b.k === st.dist)) baSel.push([kk, 1]); });
      baSel.forEach(function (p) { var b = X.ba[p[0]]; baHa += b.ha * p[1]; baZone += b.ha * b.fz * p[1]; });

      /* الخريطة */
      ["belt85", "zone", "april", "teamline", "blue", "pilots", "villages", "burnt", "hrw17", "pf", "inc", "rings"].forEach(function (name) {
        if (layerOn[name]) { if (!map.hasLayer(layers[name])) layers[name].addTo(map); }
        else if (map.hasLayer(layers[name])) map.removeLayer(layers[name]);
      });
      layers.burnt.clearLayers();
      if (layerOn.burnt) {
        baSel.forEach(function (p) {
          var l = baLayers[p[0]]; if (!l) return;
          var b = X.ba[p[0]], col = st.color === "period" ? HEX[MODES.period.colors[phaseOf(b.d)]] : st.color === "group" ? HEX[MODES.group.colors[b.g]] : BURNT;
          l.setStyle({ color: col, fillColor: col });
          layers.burnt.addLayer(l);
        });
      }
      if (layerOn.villages) {
        var vmax = Math.max.apply(null, vCount.concat([1]));
        vilLayers.forEach(function (l, kk) { l.setStyle(villageStyle(d.villages[kk], Math.sqrt(vCount[kk] / vmax))); l.bringToBack(); });
      }
      if (st.village !== shownVillage) {
        shownVillage = st.village;
        vilSel.clearLayers();
        if (st.village >= 0) {
          var outline = L.geoJSON(d.villages[st.village].g, { renderer: svgOver, style: { color: INK, weight: 2.5, fill: false }, interactive: false });
          vilSel.addLayer(outline);
          vilBounds = outline.getBounds().pad(0.25);
          fitTo(vilBounds);
        } else { vilBounds = null; fit(); }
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

      /* المؤشرات والعدّاد */
      var note1 = "";
      if (!st.near && hasBase && st.a >= DBASE) {
        var exp = 0;
        for (var day = st.a; day <= st.b; day++) { var tt = new Date(T0 + day * DAY); exp += baseMD[tt.getUTCMonth() * 32 + tt.getUTCDate()] || 0; }
        exp = exp / X.base_years.length;
        note1 = (EN ? "Average for the same days in " + by0 + " to " + by1 + ": " : "متوسط الأيام نفسها في " + by0 + " إلى " + by1 + ": ") + n1(exp);
      } else if (st.near) {
        note1 = EN ? "Within " + R + " km of an attack, up to " + st.nearDays + " days after it" : "ضمن " + R + " كلم من هجوم، حتى " + st.nearDays + " يوم بعده";
      }
      var nAtt = uniqN(incIn), hits = uniqN(incIn.filter(function (jj) { return incHit(X.inc[jj]); }));
      var gsIn = incIn.filter(function (jj) { return W[jj] > 1 || X.inc[jj].tier === "gs"; }), gsAtt = sumW(gsIn);
      var vv = st.village >= 0 ? d.villages[st.village] : null;
      if (EN) {
        setTile(0, "Fire points", n0(vis.length), "points", note1);
        if (vv) setTile(1, "Share of the village’s land burnt since October 2023", vv.bp + "%", "", "Area: " + vv.a + " km². " + villagePos(vv) + ".");
        else setTile(1, "The Yellow Line zone’s share of Lebanon’s fire points", lebN ? n1(100 * zoneN / lebN) + "%" : "0%", "", n0(zoneN) + " of " + n0(lebN) + ". The zone is " + ZONE_PCT + "% of Lebanon’s area.");
        setTile(2, "Burnt area (EFFIS)", n0(baHa), "hectares", n0(baSel.length) + " polygons" + (vv ? "" : ", " + n0(baZone) + " hectares inside the zone"));
        setTile(3, "Documented white phosphorus attacks", n0(nAtt), "attacks", "One town on one day counts once. With fire points or burnt area recorded within " + R + " km: " + n0(hits) + (gsIn.length ? ". As counted by Green Southerners and WhitePhosphorus.info: " + n0(gsAtt) + " attacks in " + n0(gsIn.length) + " records" : ""));
        setCounts([["Fire points", n0(vis.length)], ["White phosphorus attacks", n0(nAtt)], ["Burnt hectares", n0(baHa)]]);
      } else {
        setTile(0, "نقاط الحرائق", n0(vis.length), "نقطة", note1);
        if (vv) setTile(1, "احترق من أراضي القرية منذ تشرين الأول 2023", vv.bp + "%", "", "المساحة: " + vv.a + " كلم². " + villagePos(vv) + ".");
        else setTile(1, "حصة منطقة الخط الأصفر من نقاط حرائق لبنان", lebN ? n1(100 * zoneN / lebN) + "%" : "0%", "", n0(zoneN) + " من " + n0(lebN) + ". المنطقة " + ZONE_PCT + "% من مساحة لبنان.");
        setTile(2, "المساحة المحترقة (EFFIS)", n0(baHa), "هكتار", "عدد المضلّعات: " + n0(baSel.length) + (vv ? "" : "، داخل المنطقة: " + n0(baZone) + " هكتار"));
        setTile(3, "هجمات الفوسفور الأبيض الموثقة", n0(nAtt), "هجوم", "كل بلدة في يوم واحد هجوم واحد. سُجّلت في محيطها (" + R + " كلم) نقاط حرائق أو مساحة محترقة: " + n0(hits) + (gsIn.length ? ". بتعداد «الجنوبيون الخضر» و WhitePhosphorus.info: " + n0(gsAtt) + " هجوماً في " + n0(gsIn.length) + " سجلاً" : ""));
        setCounts([["نقاط الحرائق", n0(vis.length)], ["هجمات الفوسفور الأبيض", n0(nAtt)], ["هكتارات محترقة", n0(baHa)]]);
      }
      lastCounts = { points: vis.length, attacks: nAtt, records: incIn.length, ha: Math.round(baHa) };
      chips();
      charts(B, series, baSel, incIn);
    }
    function afterFilter() { syncBar(); showDetail(); update(); }

    function charts(B, series, baSel, incIn) {
      if (!window.Viz || !figs.combo) return;
      comboChart(B, series, incIn);
      villageChart();
      groupChart();
      burntChart(baSel);
      epochChart(incIn);
    }

    /* الرسم الجامع: نقاط الحرائق أعمدةً، وهجمات الفوسفور الأبيض علامات على المحور الزمني نفسه (مقياس رأسي واحد) */
    function comboChart(B, series, incIn) {
      var mode = MODES[st.color], ev = zeros(B.n), parts = {}, marks = [];
      TIERS.forEach(function (tk) { parts[tk] = zeros(B.n); });
      var seenU = {};
      incIn.slice().sort(function (p, q) { return (X.inc[p].tier === "gs") - (X.inc[q].tier === "gs"); }).forEach(function (jj) {   // سجل الحوادث أولاً، فيُنسب الهجوم المشترك إلى مصدره فيه
        var inc = X.inc[jj], at = B.of(inc.d), u = uKey(jj);
        if (at < 0 || at >= B.n || seenU[u]) return;
        seenU[u] = 1; ev[at] += 1; if (parts[inc.tier]) parts[inc.tier][at] += 1;
      });
      [[D1, EN ? "8 October 2023" : "8 تشرين الأول 2023"], [D1E, EN ? "Ceasefire, 27 November 2024" : "وقف النار، 27 تشرين الثاني 2024"], [D2, EN ? "2 March 2026" : "2 آذار 2026"]].forEach(function (m) {
        var at = B.of(m[0]);
        if (m[0] > st.a && m[0] < st.b && at > 0 && at < B.n - 1) marks.push({ at: at, label: m[1] });
      });
      var cfg = {
        title: st.village >= 0 ? (EN ? "Fire points and white phosphorus attacks in " + vName(st.village) : "نقاط الحرائق وهجمات الفوسفور الأبيض في " + vName(st.village))
          : (EN ? "Fire points and white phosphorus attacks on one time axis" : "نقاط الحرائق وهجمات الفوسفور الأبيض على محور زمني واحد"),
        sub: B.daily ? (EN ? "Day by day" : "يوماً بيوم") : (EN ? "Month by month. Click a month to see its days." : "شهراً بشهر. اضغط على شهر لعرض أيامه."),
        note: SRC_BOTH,
        categories: B.names, ticks: B.ticks, tickLabels: B.labels,
        unit: unitSensors(), catLabel: B.daily ? (EN ? "Day" : "اليوم") : (EN ? "Month" : "الشهر"),
        series: mode.cats.map(function (name, c) { return { name: name, color: mode.colors[c], values: series[c] }; }),
        events: { name: EN ? "Documented white phosphorus attacks" : "هجمات فوسفور أبيض موثَّقة", values: ev,
          parts: TIERS.map(function (tk) { return { name: TIER[tk].label, color: TIER[tk].color, values: parts[tk] }; }) }
      };
      if (marks.length) cfg.markers = marks;
      window.Viz.render(figs.combo, "combo", cfg, B.daily ? null : { pick: function (at) {
        var m = B.m0 + at, y = Y0 + Math.floor(m / 12);
        drill(Math.round((Date.UTC(y, m % 12, 1) - T0) / DAY), Math.round((Date.UTC(y, m % 12 + 1, 0) - T0) / DAY));
      } });
    }
    /* حصر الفترة بنقرة على عمود: تُحفظ الفترة السابقة لتعود عند إزالة شريحة الفترة */
    function drill(a, b) {
      if (!back) back = { a: st.a, b: st.b, preset: st.preset };
      setRange(a, b, "custom");
      afterFilter();
    }

    /* القرى مرتبةً بعدد نقاطها. نقرة على قرية تختارها فتتبعها الخريطة وكل الرسوم. */
    function villageChart() {
      var order = [];
      vCount.forEach(function (v, kk) { if (v > 0) order.push(kk); });
      order.sort(function (a, b) { return vCount[b] - vCount[a]; });
      order = order.slice(0, 15);
      if (st.village >= 0 && order.indexOf(st.village) < 0) order.push(st.village);
      var hl = [], colors = [];
      order.forEach(function (kk, at) { if (X.villages[kk].doc) hl.push(at); colors.push(kk === st.village ? "ink" : null); });
      var cfg = {
        title: EN ? "Villages with the most fire points (up to 15)" : "القرى الأكثر نقاطَ حرائق (حتى 15 قرية)",
        sub: EN ? "Click a village to show its charts." : "اضغط على قرية لعرض رسومها.", note: SRC_FIRMS,
        categories: order.map(function (kk) { return vName(kk) + (kk === st.village ? (EN ? " (selected)" : " (المختارة)") : ""); }),
        colors: colors, highlight: hl, highlightName: EN ? "Village with documented white phosphorus use" : "قرية وُثّق فيها استخدام الفوسفور الأبيض",
        restName: EN ? "Village with no documentation in the register" : "قرية بلا توثيق في السجل",
        unit: EN ? "thermal detections inside the village’s land" : "نقطة حرارية داخل أراضي القرية", catLabel: EN ? "Village" : "القرية", valueName: FP,
        series: [{ name: FP, color: "1", values: order.map(function (kk) { return vCount[kk]; }) }]
      };
      var handlers = null;
      if (order.length) handlers = { pick: function (at) { setVillage(st.village === order[at] ? -1 : order[at]); } };
      else { cfg.categories = [EN ? "No points inside the villages in this selection" : "لا نقاط داخل القرى في هذا الاختيار"]; cfg.series[0].values = [0]; cfg.highlight = []; cfg.colors = []; cfg.sub = ""; }
      window.Viz.render(figs.villages, "bars", cfg, handlers);
    }

    function groupChart() {
      var g = st.group, mode = MODES[st.color], cfg, type = "bars", handlers = null, k, c;
      var title = (EN ? "Fire points by " : "نقاط الحرائق بحسب ") + DIM_LABEL[g] + (st.village >= 0 ? (EN ? " in " : " في ") + vName(st.village) : "");
      if (g === "year" || g === "moy") {
        type = "columns";
        var y0 = yearOf(st.a), y1 = yearOf(st.b);
        var cats = [], vals = [];
        if (g === "year") for (k = y0; k <= y1; k++) cats.push(String(k)); else cats = MONTHS.slice();
        for (c = 0; c < mode.cats.length; c++) vals.push(zeros(cats.length));
        vis.forEach(function (idx, n) { var at = g === "year" ? py[idx] - y0 : pmoy[idx]; if (at >= 0 && at < cats.length) vals[visCat[n]][at]++; });
        cfg = { title: title, categories: cats, unit: unitSensors(), catLabel: cap(DIM_LABEL[g]),
          series: mode.cats.map(function (name, cc) { return { name: name, color: mode.colors[cc], values: vals[cc] }; }) };
        if (g === "year" && !st.near && y1 > y0) {
          cfg.sub = EN ? "Click a year to limit the period to it." : "اضغط على سنة لحصر الفترة بها.";
          handlers = { pick: function (at) { drill(toDay((y0 + at) + "-01-01"), toDay((y0 + at) + "-12-31")); } };
        }
      } else {
        var names, colors = null, counts, getter;
        if (g === "dist") { names = DIST.concat([EN ? "Outside the southern districts" : "خارج أقضية الجنوب"]); getter = function (idx) { return P.k[idx] >= 0 ? P.k[idx] : X.districts.length; }; }
        else if (g === "group") { names = GROUPS; colors = MODES.group.colors; getter = function (idx) { return P.g[idx]; }; }
        else if (g === "sensor") { names = MODES.sensor.cats; colors = MODES.sensor.colors; getter = function (idx) { return P.s[idx]; }; }
        else { names = MODES.dn.cats; colors = MODES.dn.colors; getter = function (idx) { return P.n[idx]; }; }
        counts = zeros(names.length);
        vis.forEach(function (idx) { counts[getter(idx)]++; });
        if (g === "dist" && counts[counts.length - 1] === 0) { names = names.slice(0, -1); counts = counts.slice(0, -1); }
        cfg = { title: title, categories: names, unit: unitSensors(), catLabel: cap(DIM_LABEL[g]), valueName: FP,
          series: [{ name: FP, color: "1", values: counts }] };
        if (colors) cfg.colors = colors;
        if (g === "dist" && st.village < 0) {
          cfg.sub = EN ? "Click a district to limit the selection to it." : "اضغط على قضاء لحصر الاختيار به.";
          handlers = { pick: function (at) { if (at < X.districts.length) { st.dist = st.dist === at ? -1 : at; afterFilter(); } } };
        }
      }
      if (cfg.sub === undefined) cfg.sub = "";
      cfg.note = SRC_FIRMS;
      window.Viz.render(figs.group, type, cfg, handlers);
    }

    function burntChart(baSel) {
      var g = st.group, cfg, type = "bars", k;
      var HA = EN ? "hectares (EFFIS)" : "هكتار (EFFIS)", HV = EN ? "Hectares" : "هكتار", HB = EN ? "Hectares burnt" : "هكتار محترق";
      var BT = EN ? "Burnt area by " : "المساحة المحترقة بحسب ";
      function rest(b) { return Math.max(0, 1 - b.fz - b.fb); }
      if (st.village >= 0 || g === "year" || g === "moy") {
        type = "columns";
        var byMonth = g === "moy", y0 = yearOf(st.a), y1 = yearOf(st.b), cats = [];
        if (!byMonth) for (k = y0; k <= y1; k++) cats.push(String(k)); else cats = MONTHS.slice();
        var z = zeros(cats.length), bl = zeros(cats.length), rs = zeros(cats.length), all = zeros(cats.length);
        baSel.forEach(function (p) {
          var b = X.ba[p[0]], t2 = new Date(T0 + b.d * DAY), at = byMonth ? t2.getUTCMonth() : t2.getUTCFullYear() - y0, ha = b.ha * p[1];
          if (at < 0 || at >= cats.length) return;
          all[at] += ha; z[at] += ha * b.fz; bl[at] += ha * b.fb; rs[at] += ha * rest(b);
        });
        var dim = byMonth ? DIM_LABEL.moy : DIM_LABEL.year;
        if (st.village >= 0) {
          cfg = { title: (EN ? "Burnt area inside the land of " + vName(st.village) + " by " : "المساحة المحترقة داخل أراضي " + vName(st.village) + " بحسب ") + dim,
            categories: cats, unit: HA, catLabel: cap(dim), valueName: HV, series: [{ name: HB, color: "1", values: all.map(Math.round) }] };
        } else {
          cfg = { title: BT + dim, categories: cats, unit: HA, catLabel: cap(dim),
            series: [{ name: GROUPS[0], color: "zone", values: z.map(Math.round) }, { name: GROUPS[1], color: "3", values: bl.map(Math.round) },
              { name: EN ? "Outside the zone and the belt" : "خارج المنطقة والحزام", color: "2", values: rs.map(Math.round) }] };
        }
      } else if (g === "dist") {
        var names = DIST.concat([EN ? "Outside the southern districts" : "خارج أقضية الجنوب"]), ha2 = zeros(names.length);
        baSel.forEach(function (p) { var b = X.ba[p[0]]; ha2[b.k >= 0 ? b.k : X.districts.length] += b.ha * p[1]; });
        if (ha2[ha2.length - 1] === 0) { names = names.slice(0, -1); ha2 = ha2.slice(0, -1); }
        cfg = { title: BT + DIM_LABEL.dist, categories: names, unit: HA, catLabel: cap(DIM_LABEL.dist), valueName: HV,
          series: [{ name: HB, color: "1", values: ha2.map(Math.round) }] };
      } else if (g === "group") {
        var gh = zeros(4);
        baSel.forEach(function (p) { var b = X.ba[p[0]]; gh[0] += b.ha * b.fz; gh[1] += b.ha * b.fb; gh[b.g === 3 ? 3 : 2] += b.ha * rest(b); });
        cfg = { title: BT + DIM_LABEL.group, categories: GROUPS, colors: MODES.group.colors, unit: HA,
          catLabel: cap(DIM_LABEL.group), valueName: HV, series: [{ name: HB, color: "1", values: gh.map(Math.round) }] };
      } else {
        var lc = zeros(LC.length);
        baSel.forEach(function (p) { var b = X.ba[p[0]]; for (var c = 0; c < lc.length; c++) lc[c] += b.ha * (b.lc[c] || 0) / 100; });
        cfg = { title: EN ? "Burnt area by land cover" : "المساحة المحترقة بحسب الغطاء الأرضي", categories: LC,
          unit: EN ? "hectares (EFFIS, CORINE classification)" : "هكتار (EFFIS، تصنيف CORINE)", catLabel: EN ? "Land cover type" : "نوع الغطاء الأرضي",
          valueName: HV, series: [{ name: HB, color: "1", values: lc.map(Math.round) }] };
      }
      cfg.sub = ""; cfg.note = SRC_EFFIS;
      window.Viz.render(figs.burnt, type, cfg);
    }

    function epochChart(incIn) {
      var list = st.sel !== null ? [st.sel] : incIn, vals = {}, total = 0, onDays = 0;
      TIERS.forEach(function (tk) { vals[tk] = zeros(29); });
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
        title: EN ? (one ? "Fire points within " + R + " km of " + incPlace(one) + ", " + dateAr(one.date, one.approx)
          : "Fire points within " + R + " km of the attack sites, day by day")
          : (one ? "نقاط الحرائق ضمن " + R + " كلم من " + incPlace(one) + "، " + dateAr(one.date, one.approx)
          : "نقاط الحرائق ضمن " + R + " كلم من مواقع الهجمات، يوماً بيوم"),
        sub: EN ? (one ? "14 days before the attack to 14 days after it" : "Attack records: " + list.length + ", 14 days before each to 14 days after it")
          : (one ? "من 14 يوماً قبل الهجوم إلى 14 يوماً بعده" : "سجلات الهجمات: " + list.length + "، من 14 يوماً قبل كل منها إلى 14 يوماً بعده"),
        note: SRC_BOTH,
        categories: cats, tickLabels: cats, ticks: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28], tickAnchor: 14, catPrefix: EN ? "Day: " : "اليوم: ",
        band: [14, 16], bandLabel: EN ? "Day of the attack and the two following days" : "يوم الهجوم واليومان التاليان", integer: true,
        unit: unitSensors(), catLabel: EN ? "Days relative to the day of the attack" : "الأيام نسبةً إلى يوم الهجوم",
        series: TIERS.map(function (tk) { return { name: TIER[tk].label, color: TIER[tk].color, values: vals[tk] }; })
      });
      figs.epoch.setAttribute("data-on", String(onDays));
      figs.epoch.setAttribute("data-total", String(total));
    }

    /* ---------- الاختيار: قرية أو هجوم ---------- */
    function setVillage(k) {
      st.village = k;
      if (k >= 0) st.dist = -1;
      afterFilter();
    }
    function select(k, fromMap) {
      st.sel = st.sel === k ? null : k;
      showDetail();
      update();
      if (fromMap && st.sel !== null && ui.side) ui.side.scrollTop = 0;
    }
    function showDetail() {
      var box2 = ui.detail;
      if (!box2) return;
      clear(box2);
      if (st.sel === null) { box2.hidden = true; return; }
      var inc = X.inc[st.sel], w = W[st.sel], land = landOf(inc), dn = tx(inc, "dist") || (incVil[st.sel] >= 0 ? tx(X.villages[incVil[st.sel]], "d") : "");
      box2.hidden = false;
      var close = h("button", "xp__close", EN ? "Clear selection" : "إلغاء الاختيار", box2);
      close.type = "button";
      close.addEventListener("click", function () { st.sel = null; showDetail(); update(); });
      h("h4", null, incPlace(inc) + " · " + dateAr(inc.date, inc.approx), box2);
      h("p", "muted", (EN ? "Source of documentation: " : "مصدر التوثيق: ") + (TIER[inc.tier] ? TIER[inc.tier].label : "") + (dn ? " · " + distOf(dn) : ""), box2);
      if (w > 1 || land) {
        h("p", null, [w > 1 ? (EN ? "Attacks in this record: " : "عدد الهجمات في هذا السجل: ") + w : "", land ? (EN ? "Site type: " : "طبيعة الموقع: ") + landLabel(land) : ""]
          .filter(function (x) { return x; }).join(" · "), box2);
      }
      if (tx(inc, "what")) h("p", null, tx(inc, "what"), box2);
      h("p", null, EN ? "Within " + R + " km, from the day of the attack to two days after it: " + n0(inc.n || 0) + " thermal detections, " + n0(inc.bp || 0) + " burnt areas (" + n0(inc.ha || 0) + " hectares)."
        : "ضمن " + R + " كلم، من يوم الهجوم إلى يومين بعده: " + n0(inc.n || 0) + " نقطة حرارية، " + n0(inc.bp || 0) + " مساحة محترقة (" + n0(inc.ha || 0) + " هكتار).", box2);
      var u = safeUrl(inc.url), u2 = safeUrl(inc.url2);
      if (u || inc.refs > 0) {
        var p = h("p", null, null, box2);
        var link = function (label, href) { var a = h("a", null, label, p); a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; };
        if (u && u2) {                                          // توثيق مشترك: يُذكر المصدران معاً برابطيهما
          p.appendChild(document.createTextNode(EN ? "Sources: " : "المصدران: "));
          link(EN ? "Green Southerners" : "«الجنوبيون الخضر»", u);
          p.appendChild(document.createTextNode(EN ? " and " : " و "));
          link("WhitePhosphorus.info", u2);
        } else if (u) link(EN ? "Open the source" : "فتح المصدر", u);
        if (inc.refs > 0) p.appendChild(document.createTextNode((u ? " · " : "") + (EN ? "Supporting posts: " : "منشورات مؤيِّدة: ") + inc.refs));
      }
    }

    /* ---------- مفتاح الخريطة ---------- */
    function legend() {
      var lg = ui.legend;
      if (!lg) return;
      clear(lg);
      function item(cls, style, text) {
        var li = h("li", null, null, lg), mark = h("i", cls, null, li);
        for (var s2 in style) if (Object.prototype.hasOwnProperty.call(style, s2)) mark.style[s2] = style[s2];
        li.appendChild(document.createTextNode(text));
      }
      var mode = MODES[st.color], byCat = st.color === "period" || st.color === "group";
      var G = EN ? {
        points: "Fire points", attacks: "White phosphorus attacks", burntCat: "Burnt area (EFFIS) in the color of its category", burnt: "Burnt area (EFFIS)",
        count: "Number in the diamond: attacks in the record",
        hrw: "Town where Human Rights Watch verified the use of phosphorus", zone: "The Yellow Line zone (map of 18 June 2026)", april: "Line of 19 April 2026",
        pilot: "Pilot zone", teamline: "The team’s polygon for the Yellow Line (22 June 2026)", blue: "The Blue Line (2000)", belt85: "The former security belt (1985 to 2000)",
        cut: "Village cut by the line", adjacent: "Village adjacent to the line", shade: "Village shading by its number of points",
        pf: "Pre-war fire report", ring: "A " + R + " km circle around the attack", sel: "Selected village"
      } : {
        points: "نقاط الحرائق", attacks: "هجمات الفوسفور الأبيض", burntCat: "مساحة محترقة (EFFIS) بلون فئتها", burnt: "مساحة محترقة (EFFIS)",
        count: "الرقم داخل المعيَّن: عدد الهجمات في السجل",
        hrw: "بلدة تحققت هيومن رايتس ووتش من استخدام الفوسفور فيها", zone: "منطقة الخط الأصفر (خريطة 18 حزيران 2026)", april: "خط 19 نيسان 2026",
        pilot: "منطقة تجريبية", teamline: "مضلّع الفريق للخط الأصفر (22 حزيران 2026)", blue: "الخط الأزرق (2000)", belt85: "الحزام الأمني السابق (1985 إلى 2000)",
        cut: "قرية يقطعها الخط", adjacent: "قرية ملاصقة للخط", shade: "تظليل القرية بحسب عدد نقاطها",
        pf: "بلاغ حريق قبل الحرب", ring: "دائرة " + R + " كلم حول الهجوم", sel: "القرية المختارة"
      };
      /* مجموعتان بعنوان (النقاط والهجمات) ثم بقية الطبقات في سطر جديد */
      function head(text) { if (lg.firstChild) brk(); h("li", "lg-h", text, lg); }
      function brk() { h("li", "lg-br", null, lg).setAttribute("aria-hidden", "true"); }
      if (layerOn.points) { head(G.points); mode.cats.forEach(function (name, c) { item("lg-dot", { background: HEX[mode.colors[c]] }, name); }); }
      if (layerOn.inc) {
        head(G.attacks);
        TIERS.forEach(function (tk) { item("lg-dia", { background: tierHex(tk) }, TIER[tk].label); });
        if (MULTI) item("lg-dia", { background: MUTED }, G.count);
      }
      if (lg.firstChild) brk();
      if (layerOn.burnt) item("lg-sq", { background: byCat ? HEX["1"] : BURNT }, byCat ? G.burntCat : G.burnt);
      if (layerOn.hrw17) item("", { width: "14px", height: "14px", border: "1.25px solid " + INK, borderRadius: "50%" }, G.hrw);
      if (layerOn.zone) item("", { width: "16px", height: "10px", border: "2.5px solid " + ZONE, background: "rgba(219,168,0,.14)" }, G.zone);
      if (layerOn.april) item("", { width: "16px", height: "0", borderTop: "2px dashed " + ZONE }, G.april);
      if (layerOn.pilots) item("", { width: "16px", height: "10px", border: "1.5px dotted " + INK }, G.pilot);
      if (layerOn.teamline) item("", { width: "16px", height: "0", borderTop: "1.5px dashed " + INK }, G.teamline);
      if (layerOn.blue) item("", { width: "16px", height: "0", borderTop: "2px dashed " + BLUE_LINE }, G.blue);
      if (layerOn.belt85) item("", { width: "16px", height: "10px", border: "1.5px dotted " + MUTED, background: "rgba(141,135,124,.14)" }, G.belt85);
      if (layerOn.villages) {
        item("", { width: "16px", height: "10px", border: "1.5px solid " + INK }, G.cut);
        item("", { width: "16px", height: "10px", border: "1.5px dashed " + INK }, G.adjacent);
        item("lg-sq", { background: HEX["1"] }, G.shade);
      }
      if (st.village >= 0) item("", { width: "16px", height: "10px", border: "2.5px solid " + INK }, G.sel);
      if (layerOn.pf) item("xp-pf", {}, G.pf);
      if (layerOn.rings) item("", { width: "14px", height: "14px", border: "1px dashed " + INK, borderRadius: "50%" }, G.ring);
    }

    function exportCsv() {
      var rows = ["lon,lat,date,sensor,area,district,village,daynight,frp_mw"];
      vis.forEach(function (idx) {
        rows.push([P.x[idx] / 1e4, P.y[idx] / 1e4, toIso(P.d[idx]), SENSORS[P.s[idx]], GROUP_KEYS[P.g[idx]],
          P.k[idx] >= 0 ? DIST[P.k[idx]] : "", P.v[idx] >= 0 ? vName(P.v[idx]) : "", P.n[idx] ? "N" : "D", P.f[idx]].join(","));
      });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.join("\n")], { type: "text/csv;charset=utf-8" }));
      a.download = "fire_points_selection_" + toIso(st.a) + "_" + toIso(st.b) + ".csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    }

    /* ---------- التخطيط: نصف للخريطة ونصف للرسوم، والخريطة تتبع حجم حاويتها ---------- */
    var touched = false, vilBounds = null;
    /* يضبط الخريطة على حدودٍ ما (أسفلها سطر الإسناد). إن كان مفتاح الخريطة مفتوحاً فوق زاويتها الجنوبية الشرقية
       تُزاح الخريطة قدر الفراغ المتاح، بلا تصغير، كي لا يقع المعروض تحت المفتاح. */
    function fitTo(b) {
      if (!b || !b.isValid()) return;
      map.fitBounds(b, { paddingTopLeft: [8, 8], paddingBottomRight: [8, 26], animate: false });
      var lb = ui.legendBox;
      if (!lb || !lb.open) return;
      var mr = box.getBoundingClientRect(), lr = lb.getBoundingClientRect();
      if (!lr.width || !lr.height) return;
      var nw = map.latLngToContainerPoint(b.getNorthWest()), se = map.latLngToContainerPoint(b.getSouthEast());
      var needX = se.x - (lr.left - mr.left - 8), needY = se.y - (lr.top - mr.top - 8);
      if (needX <= 0 || needY <= 0) return;
      var slackX = Math.max(0, nw.x - 8), slackY = Math.max(0, nw.y - 8), dx = 0, dy = 0;
      if (needX <= slackX && (needY > slackY || needX <= needY)) dx = needX;
      else if (needY <= slackY) dy = needY;
      else { dx = slackX; dy = slackY; }
      if (dx || dy) map.panBy([Math.round(dx), Math.round(dy)], { animate: false });
    }
    function fit() { fitTo(layers.zone.getBounds()); }
    function refit() { if (st.village >= 0 && vilBounds) fitTo(vilBounds); else fit(); }
    function layout() {
      if (!ui.grid) return;
      root.style.setProperty("--pf-top", Math.round(ui.grid.getBoundingClientRect().top + (window.pageYOffset || 0)) + "px");
    }
    ["pointerdown", "wheel", "keydown"].forEach(function (name) { box.addEventListener(name, function () { touched = true; }, { passive: true }); });
    if ("ResizeObserver" in window) {
      var roT = 0, lastW = box.clientWidth, lastH = box.clientHeight;
      new ResizeObserver(function () {
        if (box.clientWidth === lastW && box.clientHeight === lastH) return;
        lastW = box.clientWidth; lastH = box.clientHeight;
        clearTimeout(roT);
        roT = setTimeout(function () { map.invalidateSize({ pan: false }); if (!touched) refit(); }, 80);
      }).observe(box);
      if (ui.bar) new ResizeObserver(layout).observe(ui.bar);
    }
    window.addEventListener("resize", layout);
    window.addEventListener("load", layout);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    /* المفتاح يطفو فوق زاوية الخريطة: يبدأ مطوياً إن كانت الخريطة صغيرة */
    if (ui.legendBox && (box.clientHeight < 430 || box.clientWidth < 520)) ui.legendBox.open = false;
    if (ui.legendBox) ui.legendBox.addEventListener("toggle", function () { if (!touched) refit(); });
    var fz = q("#xp-fit-zone"), fl = q("#xp-fit-leb");
    if (fz) fz.addEventListener("click", function () { touched = true; fit(); });
    if (fl) fl.addEventListener("click", function () { touched = true; fitTo(L.latLngBounds([[33.05, 35.1], [34.69, 36.62]])); });

    syncBar();
    layout();
    map.invalidateSize({ pan: false });
    fit();
    update();
    /* للاختبارات الآلية: قراءة الحالة الحالية */
    window.XP = {
      state: function () {
        return { points: lastCounts.points, attacks: lastCounts.attacks, records: lastCounts.records, ha: lastCounts.ha, a: toIso(st.a), b: toIso(st.b),
          sel: st.sel, village: st.village, preset: st.preset, tiers: TIERS.slice(), lands: LANDS.slice() };
      },
      select: select, village: setVillage, villageAt: villageAt
    };
  }

  // تُستدعى بعد فتح الصفحة المختومة (assets/js/evidence.js).
  window.MapInit = init;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
