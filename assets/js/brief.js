// صفحة ورقة السياسات: النص ورسومه البيانية محفوظة في المستودع مختومة بمفتاح المنصة العام (scripts/seal.mjs).
// تُفتح تلقائياً لمن دخل بكلمة مرور المنصة، في المتصفح فقط، من دون كلمة مرور ثانية.
// الرسوم: سطر في النص بالصيغة [[chart:المفتاح|عنوان اختياري|مصدر اختياري|شرح اختياري]] يُستبدل بالرسم المحفوظ بهذا المفتاح.
// خريطة واحدة من رسم الخرائط: [[chart:المفتاح@رقم_اللوحة|...]] تُرسم كبيرة بعرض الصفحة. الشرح «-» يحذف السطر الشارح تحت العنوان.
// المراجع: الإحالة في النص رقم بين قوسين مربعين [3]، وبند المرجع في قائمة «المراجع» يبدأ بالرقم نفسه [3]، فيرتبطان.
(function () {
  "use strict";
  var box = document.getElementById("brief");
  if (!box) return;
  var enc = null, encFull = null;
  try { enc = JSON.parse(document.getElementById("brief-enc").textContent); } catch (e) {}
  try { encFull = JSON.parse(document.getElementById("brief-enc-full").textContent); } catch (e) {}
  var EN = document.documentElement.lang === "en";
  var ENC_FILE = box.getAttribute("data-file") || "brief_enc.json";
  // الصفحة تحمل نصّين مختومين: المختصر (الافتراضي) والموسّع (يُفتح بالرابط ?v=full)
  var HAS_FULL = !!(encFull && encFull.ct);
  var FULL = HAS_FULL && /[?&]v=full(?:&|$)/.test(location.search);
  if (FULL) {
    enc = encFull;
    ENC_FILE = ENC_FILE.replace("brief_enc", "brief_full_enc");
    if (box.getAttribute("data-version-full")) box.setAttribute("data-version", box.getAttribute("data-version-full"));
  }
  var sw = document.getElementById("brief-switch");
  if (sw && HAS_FULL) {
    sw.hidden = false;
    if (FULL) { sw.textContent = EN ? "Short version" : "النسخة المختصرة"; sw.setAttribute("href", location.pathname); }
  }
  // عناوين الأقسام التي يتعرّف عليها العرض، ونصوص الرسائل، بلغة الصفحة.
  var T = EN ? {
    summary: "Executive summary", recs: "Recommendations", refs: "References", caption: /^(Table|Figure)/, source: /^Source/,
    genre: "Policy brief", by: "Prepared by: ", version: "Version ", opening: "Opening…",
    saved: "The file was downloaded. Upload it to the _data folder in the repository in place of the old file.",
    encfail: "Encryption failed. Try again.", tools: "The page tools could not be loaded. Reload it.", empty: "No saved text yet.",
    locked: "The text could not be opened. Enter the platform password again.", relock: "Enter the password",
    chart: "Chart: ", nochart: "Chart not found: "
  } : {
    summary: "الملخص التنفيذي", recs: "التوصيات", refs: "المراجع", caption: /^(الجدول|الشكل)/, source: /^المصدر/,
    genre: "ورقة سياسات", by: "إعداد: ", version: "الإصدار ", opening: "جارٍ الفتح…",
    saved: "نُزّل الملف. ارفعه إلى المجلد _data في المستودع مكان الملف القديم.",
    encfail: "تعذّر التشفير. أعد المحاولة.", tools: "تعذّر تحميل أدوات الصفحة. أعد تحميلها.", empty: "لا يوجد نص محفوظ بعد.",
    locked: "تعذّر فتح النص. أدخل كلمة مرور المنصة من جديد.", relock: "إدخال كلمة المرور",
    chart: "رسم بياني: ", nochart: "رسم غير موجود: "
  };
  var DIR = EN ? "ltr" : "rtl";
  var $ = function (id) { return document.getElementById(id); };
  var toolbar = $("brief-toolbar"), view = $("brief-view"), editor = $("brief-editor"), msg = $("brief-msg");
  var state = { md: "", figs: {} };
  var CHART = /^\[\[chart:([a-z0-9_]+)(?:@(\d+))?((?:\|(?:[^\]]|\](?!\]))*)*)\]\]$/;
  var CITE = /\s?\[(\d{1,3}(?:\s*[,،]\s*\d{1,3})*)\]/g;

  // ---------- العرض
  function structure(root, idp) {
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
    citations(root, idp || "");
  }
  // المراجع المرقّمة: بند القائمة الذي يبدأ بـ[رقم] يأخذ معرّفاً، وكل [رقم] في النص يصير رابطاً إليه.
  function citations(root, idp) {
    var refs = root.querySelector(".refs"), known = {};
    if (!refs) return;
    Array.prototype.forEach.call(refs.children, function (li) {
      var tn = li.firstChild;
      while (tn && tn.nodeType === 1 && tn.tagName === "P") tn = tn.firstChild;
      var m = tn && tn.nodeType === 3 ? /^\s*\[(\d{1,3})\]\s*/.exec(tn.nodeValue) : null;
      if (!m) return;
      known[m[1]] = true;
      li.id = idp + "ref" + m[1];
      tn.nodeValue = tn.nodeValue.slice(m[0].length);
      var num = document.createElement("span");
      num.className = "ref-num"; num.textContent = "[" + m[1] + "]";
      tn.parentNode.insertBefore(num, tn);
      tn.parentNode.insertBefore(document.createTextNode(" "), tn);
    });
    if (!Object.keys(known).length) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null), nodes = [], n;
    while ((n = walker.nextNode())) {
      var skip = false;
      for (var e = n.parentNode; e && e !== root; e = e.parentNode) {
        if (e === refs || e.tagName === "A" || e.tagName === "CODE" || e.tagName === "PRE" || (e.tagName === "P" && /^\s*\[\[chart:/.test(e.textContent))) { skip = true; break; }   // سطر الرسم يُربط بعد رسمه
      }
      if (!skip && n.nodeValue.indexOf("[") >= 0) nodes.push(n);
    }
    root.__cite = { known: known, idp: idp };
    nodes.forEach(function (tn) { linkCites(tn, known, idp, false); });
  }
  // يحوّل كل [رقم] في عقدة نصية إلى رابط نحو المرجع. keepSpace: تبقى المسافة التي قبله (في مصادر الرسوم)
  function linkCites(tn, known, idp, keepSpace) {
    var text = tn.nodeValue, last = 0, frag = document.createDocumentFragment(), m, hit = false;
    CITE.lastIndex = 0;
    while ((m = CITE.exec(text))) {
      var nums = m[1].split(/\s*[,،]\s*/);
      if (!nums.every(function (x) { return known[x]; })) continue;
      hit = true;
      var lead = keepSpace && /^\s/.test(m[0]) ? 1 : 0;
      frag.appendChild(document.createTextNode(text.slice(last, m.index + lead)));
      var sup = document.createElement(keepSpace ? "span" : "sup");
      sup.className = "cite"; sup.dir = "ltr";
      nums.forEach(function (x) {
        var a = document.createElement("a");
        a.href = "#" + idp + "ref" + x; a.textContent = "[" + x + "]";
        a.setAttribute("aria-label", T.refs + " " + x);
        sup.appendChild(a);
      });
      frag.appendChild(sup);
      last = m.index + m[0].length;
    }
    if (!hit) return;
    frag.appendChild(document.createTextNode(text.slice(last)));
    tn.parentNode.replaceChild(frag, tn);
  }
  // الرسوم البيانية: كل فقرة من سطر واحد بالصيغة [[chart:key|title|note]].
  // live: يرسم الرسم الفعلي (يحتاج إلى أن تكون الصفحة معروضة). وإلا يضع إطاراً يدل على مكانه.
  function figures(root, live) {
    var out = [];
    Array.prototype.forEach.call(root.querySelectorAll("p"), function (p) {
      var m = CHART.exec(p.textContent.trim());
      if (!m) return;
      var parts = m[3] ? m[3].split("|").slice(1).map(function (s) { return s.trim(); }) : [];
      var def = state.figs[m[1]], pick = m[2] ? +m[2] - 1 : -1;
      if (!def || !live || !window.Viz) {
        p.className = "brief-figslot no-print";
        p.textContent = (def ? T.chart : T.nochart) + (parts[0] || (def && def.cfg && def.cfg.title) || m[1]);
        p.setAttribute("data-chart", m[1]);
        return;
      }
      var cfg = JSON.parse(JSON.stringify(def.cfg));
      var one = pick >= 0 && cfg.panels && cfg.panels[pick];
      var fig = window.Viz.skeleton(m[1] + (one ? "-" + (pick + 1) : ""), "viz--brief" + (one ? " viz--map1" : ""));
      if (one) {                                               // خريطة واحدة كبيرة: تُقتطع لوحتها وأرقامها من الرسم الجامع
        var acc = 0;
        (cfg.groups || []).forEach(function (g) { if (pick >= acc && pick < acc + g.n) cfg.groupName = g.name; acc += g.n; });
        delete cfg.groups;
        cfg.panels = [cfg.panels[pick]];
        cfg.categories = [cfg.categories[pick]];
        (cfg.series || []).forEach(function (sr) { sr.values = [sr.values[pick]]; });
        (cfg.facts || []).forEach(function (f) { f[1] = [f[1][pick]]; });
        cfg.big = true;
      }
      if (!cfg.values) cfg.values = "all";                     // الورقة تُطبع: القيمة مكتوبة فوق كل عمود
      if (parts[0]) cfg.title = parts[0];
      if (def.sub && cfg.sub === undefined) cfg.sub = def.sub;
      if (parts[2]) cfg.sub = parts[2] === "-" ? "" : parts[2];
      if (parts[1]) cfg.note = parts[1]; else if (def.note && cfg.note === undefined) cfg.note = def.note;
      p.parentNode.replaceChild(fig, p);
      window.Viz.render(fig, def.type || "columns", cfg);
      var note = fig.querySelector(".viz__note");
      if (note && cfg.note) { note.textContent = cfg.note; note.hidden = false; }
      if (note && note.firstChild && root.__cite) linkCites(note.firstChild, root.__cite.known, root.__cite.idp, true);
      out.push(fig);
    });
    return out;
  }
  function render(md, target, live) {
    target.innerHTML = window.marked.parse(md, { gfm: true, breaks: false });
    structure(target, target === view ? "" : target.id === "brief-preview" ? "pv-" : "");
    return figures(target, live);
  }
  function show(md) {
    state.md = md;
    editor.hidden = true; toolbar.hidden = false; view.hidden = false; msg.textContent = "";
    render(md, view, true);
  }
  function fail(text, relock) {
    view.hidden = true; toolbar.hidden = true; editor.hidden = true;
    msg.textContent = text;
    if (relock) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "btn btn--primary"; b.setAttribute("data-lock", ""); b.textContent = T.relock;
      msg.appendChild(document.createElement("br")); msg.appendChild(b);
    }
  }

  // ---------- التنزيل
  function fileBase() { return "policy-brief-v" + (box.getAttribute("data-version") || "0").replace(/[^0-9.]/g, "") + (FULL ? "-full" : "") + (EN ? "-en" : ""); }
  function save(blob, name) {
    if (window.Protect && window.Protect.save) return window.Protect.save(blob, name);
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  function wordHtml(images) {
    var tmp = document.createElement("div");
    render(state.md, tmp, false);
    var n = 0;
    Array.prototype.forEach.call(tmp.querySelectorAll(".brief-figslot"), function (slot) {
      var img = images[n++];
      if (!img) { slot.remove(); return; }
      var wrap = document.createElement("div");
      var esc = function (s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); };
      wrap.innerHTML = (img.page ? "<br clear='all' style='mso-special-character:line-break;page-break-before:always'>" : "") +
        "<p class='fig__caption'>" + esc(img.title) + "</p>" + (img.sub ? "<p class='fig__source'>" + esc(img.sub) + "</p>" : "") +
        "<p style='text-align:center'><img data-wsrc=\"" + img.name + "\" width=\"" + img.w + "\" height=\"" + img.h + "\" alt=\"" + esc(img.title) + "\"></p>" +
        (img.note ? "<p class='fig__source'>" + esc(img.note).replace(/\[(\d{1,3})\]/g, "<span class='cite'><a href='#ref$1'>[$1]</a></span>") + "</p>" : "");
      slot.parentNode.replaceChild(wrap, slot);
    });
    Array.prototype.forEach.call(tmp.querySelectorAll(".no-print"), function (n) { n.remove(); });
    Array.prototype.forEach.call(tmp.querySelectorAll(".refs li[id]"), function (li) {       // إشارة مرجعية يفهمها Word
      var a = document.createElement("a"); a.setAttribute("name", li.id); li.insertBefore(a, li.firstChild);
    });
    Array.prototype.forEach.call(tmp.querySelectorAll("table"), function (t) { t.setAttribute("border", "1"); t.setAttribute("cellpadding", "5"); t.setAttribute("dir", DIR); });
    var esc = function (s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;"); };
    var css = "@page{size:21cm 29.7cm;margin:2.2cm}body{font-family:Arial,sans-serif;font-size:11pt;line-height:1.5;direction:" + DIR + ";text-align:" + (EN ? "left" : "justify") + "}" +
      "h1{font-size:16pt;text-align:center;margin:0 0 6pt}h2{font-size:12.5pt;color:#7a2a0d;margin:14pt 0 4pt}h3{font-size:11.5pt;margin:10pt 0 3pt}" +
      "p{margin:0 0 6pt}.meta{text-align:center;color:#555;font-size:10pt;margin:0 0 3pt}table{border-collapse:collapse;width:100%;font-size:9.5pt}" +
      "th,td{border:1px solid #999;padding:3pt 5pt;text-align:" + (EN ? "left" : "right") + ";vertical-align:top}th{background:#eee}.summary-box{border:1.5pt solid #333;padding:6pt 10pt;margin-bottom:10pt}" +
      ".fig__caption{font-weight:bold;font-size:10pt}.fig__source{font-size:9pt;color:#555}.refs{font-size:9.5pt;text-align:" + (EN ? "left" : "right") + ";list-style:none;padding:0;margin:0}.refs li{margin-bottom:4pt}" +
      ".ref-num{font-weight:bold}.cite{font-size:8pt}.cite a{text-decoration:none}";
    return "<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40' dir='" + DIR + "' lang='" + (EN ? "en" : "ar") + "'>" +
      "<head><meta charset='utf-8'><title>" + esc(box.getAttribute("data-title")) + "</title>" +
      "<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->" +
      "<style>" + css + "</style></head><body>" +
      "<p class='meta'>" + esc(box.getAttribute("data-series")) + "</p><p class='meta'><b>" + T.genre + "</b></p>" +
      "<h1>" + esc(box.getAttribute("data-title")) + "</h1>" +
      "<p class='meta'>" + T.by + esc(box.getAttribute("data-authors")) + "</p>" +
      "<p class='meta' style='margin-bottom:12pt'>" + T.version + esc(box.getAttribute("data-version")) + "</p>" +
      tmp.innerHTML.replace(/data-wsrc=/g, "src=") + "</body></html>";  // الاسم يصير src في النص فقط، كي لا يطلب المتصفح الصورة
  }
  function b64utf8(s) {
    var a = new TextEncoder().encode(s), out = "", n = 0x8000;
    for (var i = 0; i < a.length; i += n) out += String.fromCharCode.apply(null, a.subarray(i, i + n));
    return btoa(out);
  }
  function lines76(s) { return s.replace(/(.{76})/g, "$1\r\n"); }
  // ملف Word من صفحة ويب واحدة (MHTML): النص ومعه صور الرسوم، كي تظهر الرسوم داخل Word.
  function mhtml(html, images) {
    var B = "----=_NextPart_brief_000", base = "file:///C:/brief/";
    var out = ["MIME-Version: 1.0", 'Content-Type: multipart/related; type="text/html"; boundary="' + B + '"', "",
      "--" + B, 'Content-Type: text/html; charset="utf-8"', "Content-Transfer-Encoding: base64", "Content-Location: " + base + "brief.htm", "", lines76(b64utf8(html)), ""];
    images.forEach(function (img) {
      out.push("--" + B, "Content-Type: image/png", "Content-Transfer-Encoding: base64", "Content-Location: " + base + img.name, "", lines76(img.data.split(",")[1]), "");
    });
    out.push("--" + B + "--", "");
    return out.join("\r\n");
  }
  function downloadWord() {
    var figs = Array.prototype.slice.call(view.querySelectorAll("figure.viz"));
    var canPng = window.Viz && window.Viz.png;
    if (!figs.length || !canPng) { save(new Blob(["\ufeff", wordHtml([])], { type: "application/msword" }), fileBase() + ".doc"); return; }
    Promise.all(figs.map(function (fig, i) {
      return window.Viz.png(fig, { bare: true }).then(function (data) {
        return new Promise(function (resolve) {
          var im = new Image();
          im.onload = function () {
            var page = fig.classList.contains("viz--map1"), cap = page ? 800 : 640;   // الخريطة الكبيرة تأخذ صفحة كاملة
            var w = 600, h = Math.round(w * im.naturalHeight / im.naturalWidth);
            if (h > cap) { w = Math.round(w * cap / h); h = cap; }          // صورة طويلة: تُصغَّر لتبقى في صفحة واحدة
            var q = function (s) { var e = fig.querySelector(s); return e && !e.hidden ? e.textContent.trim() : ""; };
            resolve({ name: "fig" + (i + 1) + ".png", data: data, w: w, h: h, page: page, title: q(".viz__title"), sub: q(".viz__sub"), note: q(".viz__note") });
          };
          im.onerror = function () { resolve(null); };
          im.src = data;
        });
      }).catch(function () { return null; });
    })).then(function (images) {
      var ok = images.filter(Boolean);
      if (ok.length !== images.length) { save(new Blob(["\ufeff", wordHtml([])], { type: "application/msword" }), fileBase() + ".doc"); return; }
      save(new Blob([mhtml(wordHtml(images), images)], { type: "application/msword" }), fileBase() + ".doc");
    });
  }

  // ---------- المحرّر
  var timer = null;
  function openEditor() {
    $("brief-text").value = state.md;
    render(state.md, $("brief-preview"), false);
    view.hidden = true; toolbar.hidden = true; editor.hidden = false;
    $("brief-save-msg").textContent = "";
  }
  $("brief-text").addEventListener("input", function () {
    clearTimeout(timer);
    var ta = this;
    timer = setTimeout(function () { state.md = ta.value; render(state.md, $("brief-preview"), false); }, 250);
  });
  // يختم النص المعدَّل (ومعه الرسوم كما هي) بالمفتاح العام للمنصة: لا يحتاج إلى أي كلمة مرور.
  function saveSealed() {
    var text = $("brief-text").value.replace(/\r\n/g, "\n");
    var pub = box.getAttribute("data-pub");
    if (!pub || !window.Protect || !window.Protect.seal) { $("brief-save-msg").textContent = T.encfail; return; }
    window.Protect.seal(JSON.stringify({ v: 1, md: text, figs: state.figs }), pub).then(function (out) {
      save(new Blob([JSON.stringify(out) + "\n"], { type: "application/json" }), ENC_FILE);
      state.md = text;
      $("brief-save-msg").textContent = T.saved;
    }).catch(function () { $("brief-save-msg").textContent = T.encfail; });
  }

  box.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-brief]");
    if (!b) return;
    var act = b.getAttribute("data-brief");
    if (act === "print") window.print();
    else if (act === "edit") openEditor();
    else if (act === "cancel") { state.md = $("brief-text").value; show(state.md); }
    else if (act === "save") saveSealed();
    else if (act === "md") { var t = editor.hidden ? state.md : $("brief-text").value; save(new Blob([t], { type: "text/markdown;charset=utf-8" }), fileBase() + ".md"); }
    else if (act === "word") downloadWord();
  });

  // ---------- الفتح
  function start() {
    if (!(window.crypto && window.crypto.subtle) || !window.marked || !window.Protect) { fail(T.tools); return; }
    if (!enc || !enc.ct) { fail(T.empty); return; }
    msg.textContent = T.opening;
    window.Protect.openSealed(enc).then(function (plain) {
      var payload = JSON.parse(new TextDecoder().decode(plain));
      state.figs = payload.figs || {};
      show(payload.md || "");
    }).catch(function () { fail(T.locked, true); });
  }
  // الرسوم تحتاج إلى سكربت الرسوم (charts.js)، وهو يُحمَّل قبل هذا الملف. إذا تأخر تحميله انتظرناه قليلاً،
  // وإذا لم يصل يُعرض النص ومكان كل رسم فارغ.
  function whenReady(tries) {
    var needsViz = !!document.querySelector('script[src*="charts.js"]');
    if (needsViz && !window.Viz && tries > 0) { setTimeout(function () { whenReady(tries - 1); }, 100); return; }
    start();
  }
  if (document.readyState === "complete") whenReady(50); else window.addEventListener("load", function () { whenReady(50); });
})();
