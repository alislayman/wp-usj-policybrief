// يفتح الملفات المشفَّرة (البيانات وملفات التنزيل) والمحتوى المختوم (الورقة والأدلة) بعد الدخول بكلمة مرور المنصة.
// في البناء المحلي غير المشفَّر لا يوجد وسم protect-build، فتعمل الروابط كالمعتاد.
window.Protect = (function () {
  "use strict";
  var meta = document.querySelector('meta[name="protect-build"]');
  var buildId = meta && meta.content;
  var TYPES = { docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", csv: "text/csv;charset=utf-8",
    json: "application/json", geojson: "application/geo+json", md: "text/markdown;charset=utf-8", pdf: "application/pdf" };

  function b64(s) { var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  function contentKey() {
    var k = null;
    try { k = sessionStorage.getItem("wp:k:" + buildId); } catch (e) {}
    if (!k) return Promise.reject(new Error("locked"));
    return crypto.subtle.importKey("raw", b64(k), "AES-GCM", false, ["decrypt"]);
  }
  function bytes(url) {
    if (!buildId) return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
    return Promise.all([contentKey(), fetch(url + ".enc").then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })])
      .then(function (v) { var d = new Uint8Array(v[1]); return crypto.subtle.decrypt({ name: "AES-GCM", iv: d.subarray(0, 12) }, v[0], d.subarray(12)); });
  }
  // المحتوى المختوم (نص الورقة وصفحتا الأدلة والمنصة التفاعلية) مشفَّر في المستودع بمفتاح عشوائي مغلَّف
  // بالمفتاح العام للمنصة. المفتاح الخاص يحمله المتصفح بعد الدخول بكلمة مرور المنصة، فلا كلمة مرور ثانية.
  // الصيغتان يكتبهما scripts/seal.mjs.
  function privateKey() {
    var pk = null;
    try { pk = sessionStorage.getItem("wp:pk") || localStorage.getItem("wp:pk"); } catch (e) {}
    if (!pk) return Promise.reject(new Error("locked"));
    return crypto.subtle.importKey("pkcs8", b64(pk), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["decrypt"]);
  }
  function unseal(wk, iv, ct) {
    return privateKey().then(function (priv) { return crypto.subtle.decrypt({ name: "RSA-OAEP" }, priv, wk); })
      .then(function (raw) { return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); })
      .then(function (key) { return crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, ct); });
  }
  // مغلَّف JSON: { v: 2, wk, iv, ct }.
  function openSealed(env) {
    if (!env || env.v !== 2 || !env.wk) return Promise.reject(new Error("format"));
    return unseal(b64(env.wk), b64(env.iv), b64(env.ct));
  }
  // ملف ثنائي: WPE2 ثم طول المفتاح المغلَّف (2) ثم المفتاح المغلَّف ثم IV (12) ثم النص المشفَّر.
  function openSealedBytes(buf) {
    var d = new Uint8Array(buf);
    if (d.length < 50 || String.fromCharCode(d[0], d[1], d[2], d[3]) !== "WPE2") return Promise.reject(new Error("format"));
    var n = (d[4] << 8) | d[5];
    return unseal(d.subarray(6, 6 + n), d.subarray(6 + n, 18 + n), d.subarray(18 + n));
  }
  // الختم في المتصفح (محرّر الورقة): لا يحتاج إلا إلى المفتاح العام.
  function seal(text, spkiB64) {
    var iv = crypto.getRandomValues(new Uint8Array(12)), raw = crypto.getRandomValues(new Uint8Array(32));
    var e64 = function (a) { var s = "", n = 0x8000; for (var i = 0; i < a.length; i += n) s += String.fromCharCode.apply(null, a.subarray(i, i + n)); return btoa(s); };
    return Promise.all([
      crypto.subtle.importKey("spki", b64(spkiB64), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]),
      crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"])
    ]).then(function (k) {
      return Promise.all([crypto.subtle.encrypt({ name: "RSA-OAEP" }, k[0], raw), crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k[1], new TextEncoder().encode(text))]);
    }).then(function (v) {
      return { v: 2, alg: "RSA-OAEP-256+A256GCM", wk: e64(new Uint8Array(v[0])), iv: e64(iv), ct: e64(new Uint8Array(v[1])) };
    });
  }
  function text(url) { return bytes(url).then(function (b) { return new TextDecoder().decode(b); }); }
  function json(url) { return text(url).then(JSON.parse); }
  function save(blob, name) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }
  function download(url) {
    var name = decodeURIComponent(url.split("/").pop().split("?")[0]);
    var ext = name.split(".").pop().toLowerCase();
    return bytes(url).then(function (b) { save(new Blob([b], { type: TYPES[ext] || "application/octet-stream" }), name); });
  }
  function lock() {
    try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf("wp:") === 0) sessionStorage.removeItem(k); }); localStorage.removeItem("wp:pk"); } catch (e) {}
    location.reload();
  }

  // روابط الملفات المحمية: تُنزَّل بعد فكّ تشفيرها في المتصفح.
  document.addEventListener("click", function (ev) {
    var lockBtn = ev.target.closest && ev.target.closest("[data-lock]");
    if (lockBtn) { ev.preventDefault(); lock(); return; }
    if (!buildId) return;
    var a = ev.target.closest && ev.target.closest("a[href]");
    if (!a || a.origin !== location.origin) return;
    if (!/\/(assets\/(files|data)|data)\//.test(a.pathname)) return;
    ev.preventDefault();
    download(a.pathname).catch(function () { alert(document.documentElement.lang === "en" ? "The file could not be opened. Reload the page, enter the password and try again." : "تعذّر فتح الملف. أعد تحميل الصفحة وأدخل كلمة المرور ثم حاول مجدداً."); });
  });

  return { bytes: bytes, text: text, json: json, download: download, save: save, lock: lock, active: !!buildId,
           openSealed: openSealed, openSealedBytes: openSealedBytes, seal: seal };
})();
