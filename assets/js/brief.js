// صفحة ورقة السياسات: النص محفوظ مشفَّراً (AES-256-GCM، المفتاح مشتق من كلمة مرور الورقة بـPBKDF2).
// يُفكّ التشفير في المتصفح فقط، ولا تُرسَل كلمة المرور ولا النص إلى أي خادم.
(function () {
  "use strict";
  var box = document.getElementById("brief");
  if (!box) return;
  var enc = null;
  try { enc = JSON.parse(document.getElementById("brief-enc").textContent); } catch (e) {}
  // المفتاح المحفوظ للجلسة مرتبط بملح الملف: النصان العربي والإنجليزي يتشاركانه ما دام ملحهما واحداً.
  var SS_KEY = "wp:brief" + (enc && enc.salt ? ":" + enc.salt : "");
  var EN = document.documentElement.lang === "en";
  var ENC_FILE = box.getAttribute("data-file") || "brief_enc.json";
  // عناوين الأقسام التي يتعرّف عليها العرض، ونصوص الرسائل، بلغة الصفحة.
  var T = EN ? {
    summary: "Executive summary", recs: "Recommendations", refs: "References", caption: /^(Table|Figure)/, source: /^Source/,
    genre: "Policy brief", by: "Prepared by: ", version: "Version ", open: "Open", opening: "Opening…",
    shortpw: "The new password is too short (at least 8 characters).",
    savedNew: "The file was downloaded with the new password. Upload it to the _data folder. After publishing, this text opens with the new password only: save the other language with the same new password too.",
    saved: "The file was downloaded. Upload it to the _data folder in the repository in place of the old file.",
    encfail: "Encryption failed. Try again.", tools: "The page tools could not be loaded. Reload it.", empty: "No saved text yet.", wrong: "The brief password is not correct."
  } : {
    summary: "الملخص التنفيذي", recs: "التوصيات", refs: "المراجع", caption: /^(الجدول|الشكل)/, source: /^المصدر/,
    genre: "ورقة سياسات", by: "إعداد: ", version: "الإصدار ", open: "فتح", opening: "جارٍ الفتح…",
    shortpw: "كلمة المرور الجديدة قصيرة (8 أحرف على الأقل).",
    savedNew: "نُزّل الملف بكلمة المرور الجديدة. ارفعه إلى المجلد _data، وبعد النشر يُفتح هذا النص بالكلمة الجديدة فقط: احفظ نص اللغة الأخرى بالكلمة الجديدة نفسها أيضاً.",
    saved: "نُزّل الملف. ارفعه إلى المجلد _data في المستودع مكان الملف القديم.",
    encfail: "تعذّر التشفير. أعد المحاولة.", tools: "تعذّر تحميل أدوات الصفحة. أعد تحميلها.", empty: "لا يوجد نص محفوظ بعد.", wrong: "كلمة مرور الورقة غير صحيحة."
  };
  var DIR = EN ? "ltr" : "rtl";
  var ITER = 600000;
  var subtle = window.crypto && window.crypto.subtle;
  var $ = function (id) { return document.getElementById(id); };
  var lockForm = $("brief-lock"), toolbar = $("brief-toolbar"), view = $("brief-view"), editor = $("brief-editor");
  var state = { md: "", key: null, salt: null, iter: ITER };

  function b64(s) { var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; }
  function enc64(a) { var s = "", n = 0x8000; for (var i = 0; i < a.length; i += n) s += String.fromCharCode.apply(null, a.subarray(i, i + n)); return btoa(s); }
  function normalize(pw) {
    return pw.normalize("NFKC").trim().toLowerCase()
      .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); });
  }
  function derive(pw, salt, iter) {
    return subtle.importKey("raw", new TextEncoder().encode(normalize(pw)), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: iter }, base, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
    });
  }
  function decrypt(key) {
    return subtle.decrypt({ name: "AES-GCM", iv: b64(enc.iv) }, key, b64(enc.ct)).then(function (p) { return new TextDecoder().decode(p); });
  }
  function remember(key) {
    return subtle.exportKey("raw", key).then(function (raw) {
      try { sessionStorage.setItem(SS_KEY, enc64(new Uint8Array(raw))); } catch (e) {}
    });
  }

  // ---------- العرض
  function structure(root) {
    var first = root.firstElementChild;
    if (first && first.tagName === "BLOCKQUOTE") {
      var note = document.createElement("div");
      note.className = "callout callout--warn doc-note no-print";
      note.innerHTML = first.innerHTML;
      root.replaceChild(note, first);
    }
    Array.prototype.forEach.call(root.querySelectorAll("h2"), function (h) {
      var t = h.textContent.trim();
      if (t.indexOf(T.summary) === 0) {
        var wrap = document.createElement("div");
        wrap.className = "summary-box";
        h.parentNode.insertBefore(wrap, h);
        var n = h;
        while (n && !(n !== h && n.tagName === "H2")) { var next = n.nextElementSibling; wrap.appendChild(n); n = next; }
      } else if (t.indexOf(T.recs) === 0 || t.indexOf(T.refs) === 0) {
        var el = h.nextElementSibling;
        while (el && el.tagName !== "H2" && el.tagName !== "OL" && el.tagName !== "UL") el = el.nextElementSibling;
        if (el && el.tagName !== "H2") el.className = t.indexOf(T.recs) === 0 ? "recs" : "refs";
      }
    });
    Array.prototype.forEach.call(root.querySelectorAll("table"), function (tb) {
      var fig = document.createElement("div");
      fig.className = "fig";
      var prev = tb.previousElementSibling, next = tb.nextElementSibling;
      tb.parentNode.insertBefore(fig, tb);
      if (prev && prev.tagName === "P" && T.caption.test(prev.textContent.trim())) { prev.className = "fig__caption"; fig.appendChild(prev); }
      fig.appendChild(tb);
      if (next && next.tagName === "P" && T.source.test(next.textContent.trim())) { next.className = "fig__source"; fig.appendChild(next); }
    });
    Array.prototype.forEach.call(root.querySelectorAll("a[href]"), function (a) {
      if (/^https?:/.test(a.getAttribute("href"))) { a.rel = "noopener"; if (a.textContent.indexOf("http") === 0) a.dir = "ltr"; }
    });
  }
  function render(md, target) {
    target.innerHTML = window.marked.parse(md, { gfm: true, breaks: false });
    structure(target);
  }
  function show(md) {
    state.md = md;
    render(md, view);
    lockForm.hidden = true; editor.hidden = true; toolbar.hidden = false; view.hidden = false;
  }
  function lock(message) {
    try { sessionStorage.removeItem(SS_KEY); } catch (e) {}
    state.md = ""; state.key = null;
    view.innerHTML = ""; $("brief-text").value = ""; $("brief-preview").innerHTML = "";
    view.hidden = true; toolbar.hidden = true; editor.hidden = true; lockForm.hidden = false;
    $("brief-msg").textContent = message || "";
    $("brief-pw").value = "";
  }

  // ---------- التنزيل
  function fileBase() { return "policy-brief-v" + (box.getAttribute("data-version") || "0").replace(/[^0-9.]/g, "") + (EN ? "-en" : ""); }
  function save(blob, name) {
    if (window.Protect && window.Protect.save) return window.Protect.save(blob, name);
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  function wordDoc() {
    var tmp = document.createElement("div");
    render(state.md, tmp);
    Array.prototype.forEach.call(tmp.querySelectorAll(".no-print"), function (n) { n.remove(); });
    Array.prototype.forEach.call(tmp.querySelectorAll("table"), function (t) { t.setAttribute("border", "1"); t.setAttribute("cellpadding", "5"); t.setAttribute("dir", DIR); });
    var esc = function (s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;"); };
    var css = "@page{size:21cm 29.7cm;margin:2.2cm}body{font-family:Arial,sans-serif;font-size:11pt;line-height:1.5;direction:" + DIR + ";text-align:" + (EN ? "left" : "justify") + "}" +
      "h1{font-size:16pt;text-align:center;margin:0 0 6pt}h2{font-size:12.5pt;color:#7a2a0d;margin:14pt 0 4pt}h3{font-size:11.5pt;margin:10pt 0 3pt}" +
      "p{margin:0 0 6pt}.meta{text-align:center;color:#555;font-size:10pt;margin:0 0 3pt}table{border-collapse:collapse;width:100%;font-size:9.5pt}" +
      "th,td{border:1px solid #999;padding:3pt 5pt;text-align:" + (EN ? "left" : "right") + ";vertical-align:top}th{background:#eee}.summary-box{border:1.5pt solid #333;padding:6pt 10pt;margin-bottom:10pt}" +
      ".fig__caption{font-weight:bold;font-size:10pt}.fig__source{font-size:9pt;color:#555}.refs{font-size:9.5pt;text-align:" + (EN ? "left" : "right") + ";list-style:none;padding:0}.refs li{margin-bottom:4pt}";
    return "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40' dir='" + DIR + "' lang='" + (EN ? "en" : "ar") + "'>" +
      "<head><meta charset='utf-8'><title>" + esc(box.getAttribute("data-title")) + "</title>" +
      "<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->" +
      "<style>" + css + "</style></head><body>" +
      "<p class='meta'>" + esc(box.getAttribute("data-series")) + "</p><p class='meta'><b>" + T.genre + "</b></p>" +
      "<h1>" + esc(box.getAttribute("data-title")) + "</h1>" +
      "<p class='meta'>" + T.by + esc(box.getAttribute("data-authors")) + "</p>" +
      "<p class='meta' style='margin-bottom:12pt'>" + T.version + esc(box.getAttribute("data-version")) + "</p>" +
      tmp.innerHTML + "</body></html>";
  }

  // ---------- المحرّر
  var timer = null;
  function openEditor() {
    $("brief-text").value = state.md;
    render(state.md, $("brief-preview"));
    view.hidden = true; toolbar.hidden = true; editor.hidden = false;
    $("brief-save-msg").textContent = "";
  }
  $("brief-text").addEventListener("input", function () {
    clearTimeout(timer);
    var ta = this;
    timer = setTimeout(function () { state.md = ta.value; render(state.md, $("brief-preview")); }, 250);
  });
  function saveEncrypted() {
    var text = $("brief-text").value.replace(/\r\n/g, "\n");
    var newPw = $("brief-newpw").value;
    if (newPw && normalize(newPw).length < 8) { $("brief-save-msg").textContent = T.shortpw; return; }
    var salt = newPw ? crypto.getRandomValues(new Uint8Array(16)) : state.salt;
    var iter = newPw ? ITER : state.iter;
    var keyP = newPw ? derive(newPw, salt, iter) : Promise.resolve(state.key);
    var iv = crypto.getRandomValues(new Uint8Array(12));
    keyP.then(function (key) {
      return subtle.encrypt({ name: "AES-GCM", iv: iv }, key, new TextEncoder().encode(text)).then(function (ct) {
        var out = { v: 1, kdf: "PBKDF2-SHA256", iter: iter, salt: enc64(salt), iv: enc64(iv), ct: enc64(new Uint8Array(ct)) };
        save(new Blob([JSON.stringify(out) + "\n"], { type: "application/json" }), ENC_FILE);
        state.md = text;
        $("brief-save-msg").textContent = newPw ? T.savedNew : T.saved;
      });
    }).catch(function () { $("brief-save-msg").textContent = T.encfail; });
  }

  box.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-brief]");
    if (!b) return;
    var act = b.getAttribute("data-brief");
    if (act === "print") window.print();
    else if (act === "lock") lock("");
    else if (act === "edit") openEditor();
    else if (act === "cancel") { state.md = $("brief-text").value; show(state.md); }
    else if (act === "save") saveEncrypted();
    else if (act === "md") { var t = editor.hidden ? state.md : $("brief-text").value; save(new Blob([t], { type: "text/markdown;charset=utf-8" }), fileBase() + ".md"); }
    else if (act === "word") save(new Blob(["﻿", wordDoc()], { type: "application/msword" }), fileBase() + ".doc");
  });

  // ---------- الفتح
  if (!subtle || !window.marked) { $("brief-msg").textContent = T.tools; return; }
  if (!enc || !enc.ct) {
    $("brief-msg").textContent = T.empty;
    $("brief-open").disabled = true;
    return;
  }
  state.salt = b64(enc.salt); state.iter = enc.iter || ITER;
  $("brief-open").disabled = false;

  lockForm.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var pw = $("brief-pw").value;
    if (!pw) return;
    var btn = $("brief-open");
    btn.disabled = true; btn.textContent = T.opening; $("brief-msg").textContent = "";
    derive(pw, state.salt, state.iter).then(function (key) {
      return decrypt(key).then(function (md) { state.key = key; remember(key); show(md); });
    }).catch(function () { $("brief-msg").textContent = T.wrong; })
      .then(function () { btn.disabled = false; btn.textContent = T.open; });
  });

  var cached = null;
  try { cached = sessionStorage.getItem(SS_KEY); } catch (e) {}
  if (cached) {
    subtle.importKey("raw", b64(cached), "AES-GCM", true, ["encrypt", "decrypt"]).then(function (key) {
      return decrypt(key).then(function (md) { state.key = key; show(md); });
    }).catch(function () { try { sessionStorage.removeItem(SS_KEY); } catch (e) {} });
  }
})();
