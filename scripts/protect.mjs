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
import { readFileSync, writeFileSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { constants, createCipheriv, createPublicKey, publicEncrypt, randomBytes } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const site = process.argv[2] || "_site";
const cfg = JSON.parse(readFileSync(join(ROOT, "_protect", "platform.json"), "utf8"));
const shell = readFileSync(join(ROOT, "_protect", "shell.html"), "utf8");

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
    writeFileSync(p, shell.replace("__META__", () => meta).replace("__DATA__", () => data));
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
