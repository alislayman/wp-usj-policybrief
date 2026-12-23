// صفحتا «الأدلة والبيانات» و«المنصة التفاعلية»: المحتوى كله (العناوين والرسوم وبيانات الخريطة وملفات التنزيل)
// محفوظ في ملف واحد مختوم بمفتاح المنصة العام (scripts/seal.mjs، يكتبه scripts/evidence.mjs).
// يُفتح تلقائياً في المتصفح لمن دخل بكلمة مرور المنصة، من دون كلمة مرور ثانية.
// السمة data-part تحدد الجزء المعروض من الملف: html لصفحة الأدلة و platform لصفحة المنصة التفاعلية.
(function () {
  "use strict";
  var box = document.getElementById("evidence");
  if (!box) return;
  var EN = document.documentElement.lang === "en";
  var T = EN ? { opening: "Opening…", load: "The page could not be loaded. Reload it and try again.",
                 locked: "The page could not be opened. Enter the platform password again.", relock: "Enter the password" }
             : { opening: "جارٍ الفتح…", load: "تعذّر تحميل الصفحة. أعد تحميلها وحاول مجدداً.",
                 locked: "تعذّر فتح الصفحة. أدخل كلمة مرور المنصة من جديد.", relock: "إدخال كلمة المرور" };
  var TYPES = { csv: "text/csv;charset=utf-8", json: "application/json", geojson: "application/geo+json" };
  var part = box.getAttribute("data-part") || "html";
  var view = document.getElementById("evidence-view"), msg = document.getElementById("evidence-msg");
  var files = {};

  function show(bundle) {
    // المحتوى من إعداد الفريق، ووسم التحقق في AES-GCM يضمن أنه لم يتلف.
    // الملف يحمل النسختين: العربية في المفتاح نفسه والإنجليزية في المفتاح المنتهي بـ _en.
    var html = (EN && bundle[part + "_en"]) || bundle[part];
    if (!html) throw new Error("part");
    view.innerHTML = html;
    files = bundle.files || {};
    var pa = view.querySelector("#place-ar");
    if (pa) { try { window.PLACE_AR = JSON.parse(pa.textContent); } catch (e) {} }
    if (files["assets/data/map.json"]) { try { window.MAP_DATA = JSON.parse(files["assets/data/map.json"]); } catch (e) {} }
    msg.textContent = ""; msg.hidden = true; view.hidden = false;
    if (window.VizInit) window.VizInit();
    if (window.MapInit) window.MapInit();
    if (window.PlatformInit) window.PlatformInit();
    if (location.hash.length > 1) {
      var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) target.scrollIntoView();
    }
  }
  function fail(text, relock) {
    view.hidden = true; msg.hidden = false; msg.textContent = text;
    if (relock) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "btn btn--primary"; b.setAttribute("data-lock", ""); b.textContent = T.relock;
      msg.appendChild(document.createElement("br")); msg.appendChild(b);
    }
  }

  // ملفات التنزيل داخل الصفحة تأتي من الملف المختوم نفسه، لا من الخادم.
  view.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("a[href]");
    if (!a || a.origin !== location.origin) return;
    var base = box.getAttribute("data-base") || "";
    var path = decodeURIComponent(a.pathname);
    var rel = (path.indexOf(base + "/") === 0 ? path.slice(base.length) : path).replace(/^\//, "");
    if (!Object.prototype.hasOwnProperty.call(files, rel)) return;
    ev.preventDefault(); ev.stopPropagation();
    var name = rel.split("/").pop();
    var blob = new Blob([files[rel]], { type: TYPES[name.split(".").pop().toLowerCase()] || "text/plain;charset=utf-8" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = name;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 4000);
  });

  function start() {
    if (!(window.crypto && window.crypto.subtle) || !window.Protect) { fail(T.load); return; }
    msg.textContent = T.opening;
    window.Protect.bytes(box.getAttribute("data-src")).then(function (buf) {
      return window.Protect.openSealedBytes(buf).then(function (plain) {
        show(JSON.parse(new TextDecoder().decode(plain)));
      }, function () { fail(T.locked, true); });
    }, function () { fail(T.load); }).catch(function () { fail(T.load); });
  }
  // سكربتات الرسوم والخريطة تُحمَّل قبل هذا الملف، لكن ننتظر اكتمال الصفحة احتياطاً.
  if (document.readyState === "complete") start(); else window.addEventListener("load", start);
})();
