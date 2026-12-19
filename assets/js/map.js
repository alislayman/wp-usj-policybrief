/* خريطة صفحة الأدلة: منطقة الخط الأصفر، القرى حول الخط، الحرائق (نقاط ومساحات محترقة) وحوادث الفوسفور الأبيض.
   البيانات في assets/data/map.json ويولّدها scripts/build_stats.py.
   كل نص وارد من البيانات يُدرج عبر textContent. */
(function () {
  "use strict";
  var MONTHS = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];
  function placeAr(p) { var m = window.PLACE_AR || {}; return m[p] || (p === "N.A." ? "" : p); }
  function dateAr(iso, approx) {
    var p = String(iso).split("-");
    if (p.length < 3) return iso;
    return (approx ? "نحو " : "") + parseInt(p[2], 10) + " " + MONTHS[parseInt(p[1], 10) - 1] + " " + p[0];
  }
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
  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return (v && v.trim()) || fallback;
  }

  function init() {
    var box = document.getElementById("map");
    if (!box || !window.L) return;
    // خلفية الخريطة فاتحة دائماً، لذلك نثبّت ألوان الوضع الفاتح حتى في الوضع الداكن.
    var C1 = "#cf4f1f", C2 = "#257de0";
    var INK = "#1d1b18";
    var ZONE = "#b7791f";
    var CUT = "#7b3fa8", ADJ = "#0f8a6d";   // قرى يقطعها الخط، وقرى ملاصقة له (الملاصقة بخط متقطع أيضاً)

    var map = L.map(box, { scrollWheelZoom: false, preferCanvas: true, zoomSnap: 0.25 }).setView([33.25, 35.42], 10);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 16,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · حدود المنطقة مستخرجة من خريطتَي الجيش الإسرائيلي المنشورتين في 19 نيسان و18 حزيران 2026 · المنطقتان التجريبيتان عن AJ Labs (الجزيرة، CC BY-NC-SA) · حدود القرى: OpenStreetMap عبر Overture Maps · الحرائق: NASA FIRMS و EFFIS'
    }).addTo(map);
    map.on("click", function () { map.scrollWheelZoom.enable(); });
    var canvas = L.canvas({ padding: 0.3 });

    var src = box.getAttribute("data-src");
    var load = window.MAP_DATA ? Promise.resolve(window.MAP_DATA) : window.Protect ? window.Protect.json(src) : fetch(src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    load
      .then(function (d) { draw(d); })
      .catch(function () {
        var p = document.createElement("p");
        p.className = "muted";
        p.textContent = "تعذّر تحميل بيانات الخريطة.";
        box.parentNode.insertBefore(p, box.nextSibling);
      });

    function draw(d) {
      var layers = {};

      layers.zone = L.geoJSON(d.zone, {
        style: { color: ZONE, weight: 2.5, fillColor: ZONE, fillOpacity: 0.1 }, interactive: false
      });
      layers.april = L.geoJSON(d.april, {
        style: { color: ZONE, weight: 1.5, dashArray: "6 5", fill: false }, interactive: false
      });
      layers.pilots = L.layerGroup(d.pilots.map(function (g) {
        return L.geoJSON(g, { style: { color: INK, weight: 1.5, dashArray: "2 4", fillOpacity: 0.04, fillColor: INK } })
          .bindPopup(popup(["منطقة تجريبية", "من المناطق التي نص الاتفاق الإطاري على تسليمها للجيش اللبناني."]));
      }));

      /* القرى حول الخط: أراضي كل قرية مع حرائقها وما وُثّق فيها */
      function villageLayer(keep) {
        return L.layerGroup((d.villages || []).filter(keep).map(function (v) {
          var pos = v.pos === "inside" ? "داخل المنطقة"
            : v.pos === "cut" ? "يقطعها الخط: " + Math.round(v.pz) + "% من أراضيها داخل المنطقة"
            : "ملاصقة للخط من الخارج";
          var wp = v.hrw ? "من البلدات الـ17 التي تحققت هيومن رايتس ووتش من استخدام الفوسفور الأبيض فيها"
            : v.wp > 0 ? "حوادث فوسفور أبيض منسوبة إليها في السجل: " + v.wp
            : "لا حوادث فوسفور أبيض منسوبة إليها في السجل";
          if (v.hrw && v.wp > 0) wp += "، وحوادث مؤرَّخة في السجل: " + v.wp;
          if (v.wu > 0) wp = (v.hrw || v.wp > 0 ? wp + "، وتوثيق بلا يوم محدد: " + v.wu : "توثيق للفوسفور الأبيض بلا يوم محدد: " + v.wu);
          var style = v.pos === "inside"
            ? { color: INK, weight: 0.8, opacity: 0.55, fillColor: INK, fillOpacity: 0.01 }
            : v.pos === "cut"
              ? { color: CUT, weight: 1.6, fillColor: CUT, fillOpacity: 0.1 }
              : { color: ADJ, weight: 1.6, dashArray: "5 4", fillColor: ADJ, fillOpacity: 0.12 };
          return L.geoJSON(v.g, { style: style }).bindPopup(popup([
            v.n + " · " + v.d, pos, "المساحة: " + v.a + " كلم²",
            "نقاط الحرائق في الحرب الأولى: " + v.hw + " (متوسط الفترة نفسها قبل الحرب: " + v.hb + ")",
            "نقاط الحرائق منذ 2 آذار 2026: " + (v.h2 || 0) + " (متوسط الفترة نفسها قبل الحرب: " + (v.hb2 || 0) + ")",
            "احترق في الحرب الأولى " + v.b1.toLocaleString("en-US") + " هكتار، ومنذ 2 آذار 2026 " + v.b2.toLocaleString("en-US") + " هكتار",
            "احترق من أراضيها منذ تشرين الأول 2023: " + v.bp + "%", wp
          ]));
        }));
      }
      layers.villages_in = villageLayer(function (v) { return v.pos === "inside"; });
      layers.villages_belt = villageLayer(function (v) { return v.pos !== "inside"; });

      layers.ba_war1 = L.layerGroup(d.ba_war1.map(function (f) {
        return L.geoJSON(f.g, { style: { color: C2, weight: 0.6, fillColor: C2, fillOpacity: 0.45 } })
          .bindPopup(popup(["مساحة محترقة (الحرب الأولى)", dateAr(f.d), f.ha.toLocaleString("en-US") + " هكتار", placeAr(f.p)]));
      }));
      layers.ba26 = L.layerGroup(d.ba26.map(function (f) {
        return L.geoJSON(f.g, { style: { color: C1, weight: 0.6, fillColor: C1, fillOpacity: 0.5 } })
          .bindPopup(popup(["مساحة محترقة (2026)", dateAr(f.d), f.ha.toLocaleString("en-US") + " هكتار", placeAr(f.p)]));
      }));

      layers.hs_war1 = L.layerGroup(d.hs_war1.map(function (p) {
        return L.circleMarker([p[1], p[0]], { renderer: canvas, radius: 2.5, stroke: false, fillColor: C2, fillOpacity: 0.75 })
          .bindPopup(popup(["نقطة حريق نشطة (VIIRS)", dateAr(p[2])]));
      }));
      layers.hs_war2 = L.layerGroup((d.hs_war2 || []).map(function (p) {
        return L.circleMarker([p[1], p[0]], { renderer: canvas, radius: 3, color: "#fff", weight: 1, fillColor: C1, fillOpacity: 0.95 })
          .bindPopup(popup(["نقطة حريق نشطة (VIIRS، القمر S-NPP)", dateAr(p[2])]));
      }));

      layers.hrw17 = L.layerGroup(d.hrw17.map(function (m) {
        return L.circleMarker([m.lat, m.lon], { radius: 9, color: INK, weight: 1.25, dashArray: m.airburst ? null : "3 3", fill: false })
          .bindPopup(popup([m.name, "من البلدات الـ17 التي تحققت هيومن رايتس ووتش من استخدام الفوسفور الأبيض فيها حتى حزيران 2024.",
            m.airburst ? "تفجير جوي فوق مناطق سكنية." : null]));
      }));

      layers.incidents = L.layerGroup(d.incidents.map(function (x) {
        var verified = x.level === "verified";
        /* n فارغة حين لا تغطي ملفات NASA FIRMS تاريخ الحادثة: المطابقة عندها بالمساحات المحترقة وحدها */
        var match;
        if (x.n === null || x.n === undefined) {
          match = x.ha > 0
            ? "مساحة محترقة مرصودة في دائرة 3 كلم خلال 3 أيام: " + x.ha + " هكتار (نقاط الحرائق غير متاحة لهذا التاريخ)"
            : "لا مساحة محترقة مرصودة في دائرة 3 كلم خلال 3 أيام (نقاط الحرائق غير متاحة لهذا التاريخ)";
        } else {
          match = x.n > 0 || x.ha > 0
            ? "حرائق مرصودة في دائرة 3 كلم خلال 3 أيام: " + x.n + " نقطة، " + x.ha + " هكتار"
            : "لا حرائق مرصودة بالأقمار الصناعية في دائرة 3 كلم خلال 3 أيام";
        }
        return L.circleMarker([x.lat, x.lon], {
          radius: 6, color: "#ffffff", weight: 2, fillColor: verified ? INK : "#ffffff", fillOpacity: 1,
          className: "wp-marker"
        }).bindPopup(popup([
          x.place + " · " + dateAr(x.date, x.approx),
          verified ? "حادثة متحقَّق منها" : "حادثة مُبلَّغ عنها (غير متحقَّق منها)",
          x.what, match
        ]));
      }));
      /* حلقة داكنة حول الحوادث المبلَّغ عنها كي تُرى على الخلفية الفاتحة */
      layers.incidents.eachLayer(function (m) {
        if (m.options.fillColor === "#ffffff") m.setStyle({ color: INK, weight: 2 });
      });

      var defaults = { zone: true, april: false, pilots: true, villages_in: false, villages_belt: true, ba_war1: true, ba26: true, hs_war1: false, hs_war2: false, hrw17: true, incidents: true };
      var order = ["zone", "april", "pilots", "villages_in", "villages_belt", "ba_war1", "ba26", "hs_war1", "hs_war2", "hrw17", "incidents"];
      order.forEach(function (k) { if (defaults[k]) layers[k].addTo(map); });

      var inputs = document.querySelectorAll("[data-map-layer]");
      Array.prototype.forEach.call(inputs, function (inp) {
        var k = inp.getAttribute("data-map-layer");
        inp.checked = !!defaults[k];
        inp.addEventListener("change", function () {
          if (!layers[k]) return;
          if (inp.checked) {
            layers[k].addTo(map);
            ["ba_war1", "ba26", "hrw17", "incidents"].forEach(function (top) {
              if (top !== k && map.hasLayer(layers[top])) layers[top].eachLayer(function (m) { if (m.bringToFront) m.bringToFront(); });
            });
          } else map.removeLayer(layers[k]);
        });
      });

      var b = layers.zone.getBounds();
      if (b.isValid()) map.fitBounds(b.pad(0.08));
    }
  }

  // تُستدعى أيضاً بعد فتح صفحة مقفلة (assets/js/evidence.js).
  window.MapInit = init;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
