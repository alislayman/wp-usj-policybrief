#!/usr/bin/env node
// صفحة «الأدلة والبيانات» محمية بكلمة مرور الورقة، مثل نص الورقة نفسه.
// لا يوجد في المستودع أي ملف مقروء من ملفاتها. فيه ملفان مشفَّران فقط (AES-256-GCM، المفتاح مشتق من
// كلمة مرور الورقة بـPBKDF2-SHA256):
//
//   assets/secure/evidence.bin   الصفحة كما تُعرض، بالعربية والإنجليزية معاً (النص والجداول وبيانات الخريطة
//                                وملفات التنزيل)
//   _private/evidence-src.bin    ملفات العمل كلها: قالب الصفحة، سجل المصادر والحوادث، البيانات الخام،
//                                وسكربتات الحساب. لا يُنشر على الموقع.
//
// الاستخدام (Node 18 أو أحدث، بلا مكتبات خارجية. الأمر pack يحتاج إلى Jekyll):
//
//   node scripts/evidence.mjs unpack   يفكّ ملفات العمل ويضعها في أماكنها (git يتجاهلها فلا تُرفع)
//   node scripts/evidence.mjs pack     يبني الصفحة ثم يكتب الملفين المشفَّرين من جديد
//   node scripts/evidence.mjs clean    يحذف ملفات العمل المقروءة من المجلد بعد الانتهاء
//
// كلمة المرور تُطلب في الطرفية أو تُقرأ من متغيّر البيئة BRIEF_PASSWORD. لا تكتبها في أي ملف.
// الأمر pack يتأكد أولاً من أن الكلمة تفتح نص الورقة (_data/brief_enc.json) كي لا تُقفل الصفحة
// بكلمة خاطئة. للتشفير بكلمة مختلفة عمداً أضف الخيار --any-password.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { createInterface } from "node:readline";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ITER = 600000;
const MAGIC = Buffer.from("WPE1");
const SITE_BIN = "assets/secure/evidence.bin";
const SRC_BIN = "_private/evidence-src.bin";
const TEMPLATE = "evidence_content.html";
const TEMPLATE_EN = "evidence_content_en.html";      // النسخة الإنجليزية من القالب نفسه

// ملفات العمل. القائمة نفسها مدرجة في .gitignore.
const WORKSPACE = [
  TEMPLATE, TEMPLATE_EN,
  "_data/fire_stats.json", "_data/sources.yml", "_data/wp_incidents.yml", "_data/localities.yml", "_data/place_ar.yml", "_data/team_prewar_fires.yml",
  "_data/fire_stats_en.json", "_data/sources_en.yml", "_data/wp_incidents_en.yml", "_data/team_prewar_fires_en.yml",
  "assets/data", "data",
  "scripts/build_stats.py", "scripts/stats_i18n.py", "scripts/fetch_data.py", "scripts/georef",
];
const SKIP = new Set(["__pycache__", ".DS_Store"]);

// يجب أن تطابق الدالة نفسها في المتصفح (assets/js/evidence.js و assets/js/brief.js).
function normalize(pw) {
  return pw.normalize("NFKC").trim().toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}
const derive = (pw, salt, iter = ITER) => pbkdf2Sync(Buffer.from(normalize(pw), "utf8"), salt, iter, 32, "sha256");

// الصيغة: WPE1 (4) ثم الملح (16) ثم IV (12) ثم النص المشفَّر ثم وسم التحقق (16).
function seal(plain, pw) {
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", derive(pw, salt), iv);
  return Buffer.concat([MAGIC, salt, iv, c.update(plain), c.final(), c.getAuthTag()]);
}
function open(buf, pw) {
  if (buf.length < 48 || !buf.subarray(0, 4).equals(MAGIC)) throw new Error("ملف غير معروف الصيغة");
  const d = createDecipheriv("aes-256-gcm", derive(pw, buf.subarray(4, 20)), buf.subarray(20, 32));
  d.setAuthTag(buf.subarray(buf.length - 16));
  try { return Buffer.concat([d.update(buf.subarray(32, buf.length - 16)), d.final()]); }
  catch (e) { throw new Error("كلمة المرور غير صحيحة"); }
}
// الكلمة يجب أن تفتح نص الورقة باللغتين (_data/brief_enc.json و _data/brief_enc_en.json).
function opensBrief(pw) {
  for (const name of ["brief_enc.json", "brief_enc_en.json"]) {
    const p = join(ROOT, "_data", name);
    if (!existsSync(p)) continue;
    const e = JSON.parse(readFileSync(p, "utf8"));
    if (!e || !e.ct) continue;
    const ct = Buffer.from(e.ct, "base64");
    const d = createDecipheriv("aes-256-gcm", derive(pw, Buffer.from(e.salt, "base64"), e.iter || ITER), Buffer.from(e.iv, "base64"));
    d.setAuthTag(ct.subarray(ct.length - 16));
    try { d.update(ct.subarray(0, ct.length - 16)); d.final(); } catch (err) { return false; }
  }
  return true;
}

function ask(label) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (s) => { if (s.includes(label)) out(s); };
    rl.question(label, (v) => { rl.close(); process.stdout.write("\n"); resolve(v); });
  });
}
async function password() {
  const v = process.env.BRIEF_PASSWORD || (await ask("كلمة مرور الورقة: "));
  if (normalize(v).length < 8) fail("كلمة المرور قصيرة (أقل من 8 أحرف).");
  return v;
}
function fail(msg) { console.error(msg); process.exit(1); }

function walk(rel, out = []) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) return out;
  if (!statSync(abs).isDirectory()) { out.push(rel); return out; }
  for (const name of readdirSync(abs).sort()) if (!SKIP.has(name)) walk(rel + "/" + name, out);
  return out;
}
const workspaceFiles = () => WORKSPACE.flatMap((p) => walk(p));

function archive(files) {
  const bodies = files.map((f) => readFileSync(join(ROOT, f)));
  const head = Buffer.from(JSON.stringify({ v: 1, files: files.map((f, i) => ({ path: f, size: bodies[i].length })) }), "utf8");
  const len = Buffer.alloc(4); len.writeUInt32BE(head.length);
  return gzipSync(Buffer.concat([len, head, ...bodies]), { level: 9 });
}
function extract(buf) {
  const raw = gunzipSync(buf);
  const n = raw.readUInt32BE(0);
  const head = JSON.parse(raw.subarray(4, 4 + n).toString("utf8"));
  let at = 4 + n;
  return head.files.map((f) => {
    if (f.path.startsWith("/") || f.path.split("/").includes("..")) throw new Error("مسار غير مقبول: " + f.path);
    const body = raw.subarray(at, at + f.size); at += f.size;
    return { path: f.path, body };
  });
}

function jekyll(out, extraConfig) {
  const args = ["build", "--quiet", "--config", ["_config.yml", "_config.build.yml", extraConfig].join(","), "-d", out];
  const env = { ...process.env, LC_ALL: "C.UTF-8", LANG: "C.UTF-8" };
  for (const [cmd, a] of [["bundle", ["exec", "jekyll", ...args]], ["jekyll", args]]) {
    const r = spawnSync(cmd, a, { cwd: ROOT, env, stdio: ["ignore", "inherit", "inherit"] });
    if (r.status === 0) return;
  }
  fail("تعذّر تشغيل Jekyll. ثبّته بالأمر: bundle install");
}

const [cmd, ...flags] = process.argv.slice(2);

if (cmd === "pack") {
  if (!existsSync(join(ROOT, TEMPLATE))) fail("ملفات العمل غير موجودة. نفّذ أولاً: node scripts/evidence.mjs unpack");
  const pw = await password();
  if (!flags.includes("--any-password") && !opensBrief(pw)) fail("هذه الكلمة لا تفتح نص الورقة. للتشفير بكلمة مختلفة عمداً أضف --any-password.");

  const tmp = mkdtempSync(join(tmpdir(), "evidence-"));
  try {
    const cfg = join(tmp, "evidence.yml");
    const hasEn = existsSync(join(ROOT, TEMPLATE_EN));
    writeFileSync(cfg, "include: " + JSON.stringify(hasEn ? [TEMPLATE, TEMPLATE_EN] : [TEMPLATE]) + "\n");
    const out = join(tmp, "site");
    jekyll(out, cfg);
    const page = join(out, "evidence-content", "index.html");
    if (!existsSync(page)) fail("لم يُبنَ قالب الصفحة (" + TEMPLATE + ").");
    const html = readFileSync(page, "utf8");
    if (!html.includes('id="summary"') || /<html[\s>]/i.test(html)) fail("ناتج القالب غير متوقَّع.");
    let htmlEn = null;
    if (hasEn) {
      const pageEn = join(out, "evidence-content-en", "index.html");
      if (!existsSync(pageEn)) fail("لم يُبنَ القالب الإنجليزي (" + TEMPLATE_EN + ").");
      htmlEn = readFileSync(pageEn, "utf8");
      if (!htmlEn.includes('id="summary"') || /<html[\s>]/i.test(htmlEn)) fail("ناتج القالب الإنجليزي غير متوقَّع.");
    }

    const base = (readFileSync(join(ROOT, "_config.yml"), "utf8").match(/^baseurl:\s*"?([^"\n]*)"?/m) || [])[1] || "";
    const files = {};
    const wanted = new Set(["assets/data/map.json"]);
    for (const m of (html + (htmlEn || "")).matchAll(/(?:href|data-src)="([^"#?]+)"/g)) {
      const rel = (m[1].startsWith(base + "/") ? m[1].slice(base.length) : m[1]).replace(/^\//, "");
      if (/^(data|assets\/data)\//.test(rel)) wanted.add(decodeURIComponent(rel));
    }
    for (const rel of [...wanted].sort()) {
      if (!existsSync(join(out, rel))) fail("ملف مذكور في الصفحة وغير موجود: " + rel);
      files[rel] = readFileSync(join(out, rel), "utf8");
    }
    const bundle = Buffer.from(JSON.stringify(htmlEn ? { v: 1, built: new Date().toISOString(), html, html_en: htmlEn, files }
      : { v: 1, built: new Date().toISOString(), html, files }), "utf8");
    mkdirSync(join(ROOT, dirname(SITE_BIN)), { recursive: true });
    writeFileSync(join(ROOT, SITE_BIN), seal(bundle, pw));

    const list = workspaceFiles();
    mkdirSync(join(ROOT, dirname(SRC_BIN)), { recursive: true });
    writeFileSync(join(ROOT, SRC_BIN), seal(archive(list), pw));

    const kb = (p) => Math.round(statSync(join(ROOT, p)).size / 1024) + " ك.ب";
    console.log("كُتب " + SITE_BIN + " (" + kb(SITE_BIN) + "): الصفحة" + (htmlEn ? " باللغتين" : "") + " و" + Object.keys(files).length + " ملف تنزيل");
    console.log("كُتب " + SRC_BIN + " (" + kb(SRC_BIN) + "): " + list.length + " ملف عمل");
    console.log("ارفع الملفين إلى المستودع. ملفات العمل المقروءة لا تُرفع (git يتجاهلها).");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
} else if (cmd === "unpack") {
  if (!existsSync(join(ROOT, SRC_BIN))) fail("الملف " + SRC_BIN + " غير موجود.");
  const pw = await password();
  let items;
  try { items = extract(open(readFileSync(join(ROOT, SRC_BIN)), pw)); } catch (e) { fail(e.message + "."); }
  for (const it of items) {
    mkdirSync(dirname(join(ROOT, it.path)), { recursive: true });
    writeFileSync(join(ROOT, it.path), it.body);
  }
  console.log("فُكّ " + items.length + " ملف عمل. بعد التعديل نفّذ: node scripts/evidence.mjs pack");
} else if (cmd === "clean") {
  if (!existsSync(join(ROOT, SRC_BIN))) fail("لن تُحذف ملفات العمل: النسخة المشفَّرة " + SRC_BIN + " غير موجودة.");
  let n = 0;
  for (const p of WORKSPACE) if (existsSync(join(ROOT, p))) { rmSync(join(ROOT, p), { recursive: true, force: true }); n++; }
  console.log("حُذفت ملفات العمل المقروءة (" + n + " مسار). النسخة المشفَّرة باقية في " + SRC_BIN + ".");
} else if (cmd === "list") {
  console.log(workspaceFiles().map((f) => relative(ROOT, join(ROOT, f))).join("\n"));
} else {
  fail("الاستخدام:\n  node scripts/evidence.mjs unpack\n  node scripts/evidence.mjs pack\n  node scripts/evidence.mjs clean");
}
