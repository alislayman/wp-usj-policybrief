// صفحة الأدلة: المحتوى كله (النص والجداول وبيانات الخريطة وملفات التنزيل) محفوظ في ملف واحد مشفَّر
// بكلمة مرور الورقة (AES-256-GCM، المفتاح مشتق بـPBKDF2). يُفكّ التشفير في المتصفح فقط.
// صيغة الملف: WPE1 (4 بايت) ثم الملح (16) ثم IV (12) ثم النص المشفَّر. يكتبه scripts/evidence.mjs.
(function () {
  "use strict";
  var box = document.getElementById("evidence");
  if (!box) return;
  var SS_KEY = "wp:evidence";
  var EN = document.documentElement.lang === "en";
  var T = EN ? { open: "Open", opening: "Opening…", nocrypto: "This browser does not support decryption. Open the page over https in a modern browser.",
                 wrong: "The brief password is not correct.", load: "The page could not be loaded. Reload it and try again." }
             : { open: "فتح", opening: "جارٍ الفتح…", nocrypto: "هذا المتصفح لا يدعم فكّ التشفير. افتح الصفحة عبر https وبمتصفح حديث.",
                 wrong: "كلمة مرور الورقة غير صحيحة.", load: "تعذّر تحميل الصفحة. أعد تحميلها وحاول مجدداً." };
  var ITER = 600000;
  var TYPES = { csv: "text/csv;charset=utf-8", json: "application/json", geojson: "application/geo+json" };
  var subtle = window.crypto && window.crypto.subtle;
  var $ = function (id) { return document.getElementById(id); };
  var form = $("evidence-lock"), toolbar = $("evidence-toolbar"), view = $("evidence-view"), msg = $("evidence-msg"), btn = $("evidence-open");
  var files = {};
  var pending = null;

  function b64(s) { var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  function enc64(a) { var s = "", n = 0x8000; for (var i = 0; i < a.length; i += n) s += String.fromCharCode.apply(null, a.subarray(i, i + n)); return btoa(s); }
  // يجب أن تطابق الدالة نفسها في scripts/evidence.mjs و assets/js/brief.js.
  function normalize(pw) {
    return pw.normalize("NFKC").trim().toLowerCase()
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); });
  }
  function fetchBin() {
    if (!pending) {
      var src = box.getAttribute("data-src");
      pending = (window.Protect ? window.Protect.bytes(src) : fetch(src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }))
        .then(function (b) {
          var d = new Uint8Array(b);
          if (d.length < 48 || String.fromCharCode(d[0], d[1], d[2], d[3]) !== "WPE1") throw new Error("format");
          return d;
        });
      pending.catch(function () { pending = null; });
    }
    return pending;
  }
  function derive(pw, salt) {
    return subtle.importKey("raw", new TextEncoder().encode(normalize(pw)), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: ITER }, base, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
    });
  }
  function decrypt(key, d) {
    return subtle.decrypt({ name: "AES-GCM", iv: d.subarray(20, 32) }, key, d.subarray(32)).then(function (p) { return JSON.parse(new TextDecoder().decode(p)); });
  }
  function remember(key) {
    return subtle.exportKey("raw", key).then(function (raw) {
      try { sessionStorage.setItem(SS_KEY, enc64(new Uint8Array(raw))); } catch (e) {}
    });
  }

  function show(bundle) {
    // المحتوى من إعداد الفريق، ووسم التحقق في AES-GCM يضمن أنه لم يُبدَّل.
    // الملف المشفَّر يحمل النسختين: العربية في html والإنجليزية في html_en.
    view.innerHTML = (EN && bundle.html_en) ? bundle.html_en : bundle.html;
    files = bundle.files || {};
    var pa = view.querySelector("#place-ar");
    if (pa) { try { window.PLACE_AR = JSON.parse(pa.textContent); } catch (e) {} }
    if (files["assets/data/map.json"]) { try { window.MAP_DATA = JSON.parse(files["assets/data/map.json"]); } catch (e) {} }
    form.hidden = true; toolbar.hidden = false; view.hidden = false;
    if (window.VizInit) window.VizInit();
    if (window.MapInit) window.MapInit();
    if (location.hash.length > 1) {
      var target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) target.scrollIntoView();
    }
  }
  function showForm(message) {
    form.hidden = false; toolbar.hidden = true; view.hidden = true;
    msg.textContent = message || "";
    btn.disabled = false; btn.textContent = T.open;
  }

  // ملفات التنزيل داخل الصفحة تأتي من الملف المشفَّر نفسه، لا من الخادم.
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

  toolbar.addEventListener("click", function (ev) {
    if (!ev.target.closest("[data-evidence=lock]")) return;
    try { sessionStorage.removeItem(SS_KEY); } catch (e) {}
    location.reload();
  });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var pw = $("evidence-pw").value;
    if (!pw || btn.disabled) return;
    if (!subtle) { msg.textContent = T.nocrypto; return; }
    btn.disabled = true; btn.textContent = T.opening; msg.textContent = "";
    fetchBin().then(function (d) {
      return derive(pw, d.subarray(4, 20)).then(function (key) {
        return decrypt(key, d).then(function (bundle) { $("evidence-pw").value = ""; remember(key); show(bundle); });
      }).catch(function () { showForm(T.wrong); });
    }, function () { showForm(T.load); });
  });

  var cached = null;
  try { cached = sessionStorage.getItem(SS_KEY); } catch (e) {}
  if (cached && subtle) {
    btn.textContent = T.opening;
    fetchBin().then(function (d) {
      return subtle.importKey("raw", b64(cached), "AES-GCM", true, ["decrypt"]).then(function (key) { return decrypt(key, d); }).then(show);
    }).catch(function () { try { sessionStorage.removeItem(SS_KEY); } catch (e) {} showForm(""); });
  } else {
    btn.disabled = false;
  }
})();
