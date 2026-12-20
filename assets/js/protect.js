// يفتح الملفات المشفَّرة (البيانات وملفات التنزيل) بعد الدخول بكلمة مرور المنصة.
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

  return { bytes: bytes, text: text, json: json, download: download, save: save, lock: lock, active: !!buildId };
})();
