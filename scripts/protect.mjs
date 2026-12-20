#!/usr/bin/env node
// يشفّر الموقع المبني قبل نشره (من دون أي مكتبة خارجية، Node 18 أو أحدث).
//
//   bundle exec jekyll build --config _config.yml,_config.build.yml
//   node scripts/protect.mjs _site
//
// ماذا يفعل؟
//   - يولّد مفتاح محتوى عشوائياً لكل بناء (AES-256-GCM).
//   - يستبدل كل صفحة HTML بصفحة قفل محايدة تحمل نص الصفحة مشفَّراً.
//   - يشفّر كل ملف آخر غير مدرج في قائمة الملفات العامة (الخطوط والأنماط والسكربتات) ويحفظه
//     بالاسم نفسه مع اللاحقة .enc، ويحذف الأصل.
//   - يغلّف مفتاح المحتوى بالمفتاح العام للمنصة (_protect/platform.json). من يعرف كلمة مرور المنصة
//     يفكّ المفتاح الخاص في متصفحه، ومنه مفتاح المحتوى.
// لا يحتاج هذا السكربت إلى كلمة المرور ولا إلى أي سرّ.
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { constants, createCipheriv, createPublicKey, publicEncrypt, randomBytes } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const site = process.argv[2] || "_site";
const cfg = JSON.parse(readFileSync(join(ROOT, "_protect", "platform.json"), "utf8"));
const shell = readFileSync(join(ROOT, "_protect", "shell.html"), "utf8");

// نصوص صفحة القفل باللغتين. تُختار بحسب لغة الصفحة المقفلة نفسها (السمة lang في وسم html).
const GATE = {
  ar: { lang: "ar", dir: "rtl", title: "منصة خاصة", intro: "أدخل كلمة مرور المنصة للمتابعة.", password: "كلمة المرور",
        keep: "تذكّرني على هذا الجهاز", enter: "دخول", checking: "جارٍ التحقق…", opening: "جارٍ الفتح…",
        wrong: "كلمة المرور غير صحيحة.", noscript: "تحتاج هذه الصفحة إلى تفعيل JavaScript.",
        nocrypto: "هذا المتصفح لا يدعم التشفير المطلوب. افتح الصفحة عبر https في متصفح حديث.",
        other: "English", otherLang: "en", otherDir: "ltr" },
  en: { lang: "en", dir: "ltr", title: "Private platform", intro: "Enter the platform password to continue.", password: "Password",
        keep: "Remember me on this device", enter: "Enter", checking: "Checking…", opening: "Opening…",
        wrong: "The password is not correct.", noscript: "This page needs JavaScript to be enabled.",
        nocrypto: "This browser does not support the required encryption. Open the page over https in a modern browser.",
        other: "العربية", otherLang: "ar", otherDir: "rtl" },
};
// رابط الصفحة المقابلة باللغة الأخرى (نسبي، كي يعمل تحت أي مسار أساسي). يُحذف إن لم توجد صفحة مقابلة.
function altLink(rel, lang) {
  if (!rel.endsWith("index.html")) return "";
  const dir = rel.slice(0, -"index.html".length);
  const other = lang === "en" ? dir.replace(/^en\//, "") : "en/" + dir;
  if (lang === "en" && !dir.startsWith("en/")) return "";
  if (!existsSync(join(site, other, "index.html"))) return "";
  const up = "../".repeat(dir.split("/").filter(Boolean).length);
  return (up || "./") + other;
}
function gate(rel, html) {
  const m = html.match(/<html[^>]*\slang="([a-z-]+)"/i);
  const t = GATE[m && m[1] === "en" ? "en" : "ar"];
  const href = altLink(rel, t.lang);
  const alt = href ? '<p class="alt"><a href="' + href + '" lang="' + t.otherLang + '" dir="' + t.otherDir + '">' + t.other + "</a></p>" : "";
  return shell.replace(/__LANG__/g, t.lang).replace(/__DIR__/g, t.dir).replace("__ALT__", () => alt)
    .replace(/__T_([a-z]+)__/g, (all, k) => (k in t ? t[k] : all));
}

// ملفات عامة لا تحمل محتوى: الأنماط والخطوط والسكربتات والمكتبات. كل ما عداها يُشفَّر.
const PUBLIC_DIRS = ["assets/css/", "assets/js/", "assets/fonts/", "assets/vendor/"];
const PUBLIC_FILES = new Set([".nojekyll", "assets/favicon.svg"]);
const isPublic = (rel) => PUBLIC_FILES.has(rel) || PUBLIC_DIRS.some((d) => rel.startsWith(d));

const K = randomBytes(32);
const buildId = randomBytes(6).toString("hex");
const pub = createPublicKey({ key: Buffer.from(cfg.publicKey, "base64"), format: "der", type: "spki" });
const wk = publicEncrypt({ key: pub, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, K).toString("base64");
const meta = JSON.stringify({ v: 1, b: buildId, wk, pk: { salt: cfg.privateKey.salt, iv: cfg.privateKey.iv, ct: cfg.privateKey.ct, iter: cfg.privateKey.iter } });

function seal(buf) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", K, iv);
  return Buffer.concat([iv, c.update(buf), c.final(), c.getAuthTag()]);
}
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

let pages = 0, files = 0, kept = 0;
for (const p of walk(site)) {
  const rel = relative(site, p).split("\\").join("/");
  const ext = extname(p).toLowerCase();
  if (ext === ".html" && !isPublic(rel)) {
    let html = readFileSync(p, "utf8");
    if (!/<head[^>]*>/i.test(html)) throw new Error("صفحة بلا head: " + rel);
    html = html.replace(/<head[^>]*>/i, (m) => m + '\n  <meta name="protect-build" content="' + buildId + '">');
    const data = seal(Buffer.from(html, "utf8")).toString("base64");
    writeFileSync(p, gate(rel, html).replace("__META__", () => meta).replace("__DATA__", () => data));
    pages++;
  } else if (isPublic(rel)) {
    kept++;
  } else {
    writeFileSync(p + ".enc", seal(readFileSync(p)));
    unlinkSync(p);
    files++;
  }
}
writeFileSync(join(site, ".nojekyll"), "");

// تحقق أخير: لا صفحة مقروءة ولا ملف بيانات غير مشفَّر.
for (const p of walk(site)) {
  const rel = relative(site, p).split("\\").join("/");
  const ext = extname(p).toLowerCase();
  if (isPublic(rel)) continue;
  if (ext === ".html") {
    const html = readFileSync(p, "utf8");
    if (!html.includes('id="protect-data"') || html.includes("<main id=\"main\"")) throw new Error("صفحة غير مشفَّرة: " + rel);
  } else if (ext !== ".enc") {
    throw new Error("ملف غير مشفَّر: " + rel);
  }
}
console.log(`protect: build ${buildId}, ${pages} pages and ${files} files encrypted, ${kept} public assets kept`);
