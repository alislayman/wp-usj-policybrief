#!/usr/bin/env node
// صفحتا «الأدلة والبيانات» و«المنصة التفاعلية» لا يوجد في المستودع أي ملف مقروء من ملفاتهما (المستودع عام).
// فيه ملفان مختومان فقط بمفتاح المنصة العام (انظر scripts/seal.mjs)، يفتحهما المتصفح تلقائياً لمن دخل بكلمة
// مرور المنصة، من دون كلمة مرور ثانية:
//
//   assets/secure/evidence.bin   الصفحتان كما تُعرضان، بالعربية والإنجليزية (النص والرسوم وبيانات الخريطة
//                                وملفات التنزيل)
//   _private/evidence-src.bin    ملفات العمل كلها: قوالب الصفحتين، سجل المصادر والحوادث، البيانات الخام،
//                                وسكربتات الحساب. لا يُنشر على الموقع.
//
// الاستخدام (Node 18 أو أحدث، بلا مكتبات خارجية. الأمر pack يحتاج إلى Jekyll):
//
//   node scripts/evidence.mjs unpack   يفكّ ملفات العمل ويضعها في أماكنها (git يتجاهلها فلا تُرفع)
//   node scripts/evidence.mjs pack     يبني الصفحتين ثم يكتب الملفين المختومين من جديد
//   node scripts/evidence.mjs clean    يحذف ملفات العمل المقروءة من المجلد بعد الانتهاء
//
// الأمر pack لا يحتاج إلى كلمة مرور. الأمر unpack يحتاج إلى كلمة مرور المنصة: تُطلب في الطرفية أو تُقرأ
// من متغيّر البيئة PLATFORM_PASSWORD. لا تكتبها في أي ملف.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { gunzipSync, gzipSync } from "node:zlib";
import { openBin, platformPassword, privateKey, sealBin } from "./seal.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_BIN = "assets/secure/evidence.bin";
const SRC_BIN = "_private/evidence-src.bin";
const TEMPLATE = "evidence_content.html";
const TEMPLATE_EN = "evidence_content_en.html";      // النسخة الإنجليزية من القالب نفسه
// صفحة «المنصة التفاعلية»: الخريطة والفلاتر والرسوم التي تتبعها.
const PLATFORM = "platform_content.html";
const PLATFORM_EN = "platform_content_en.html";

// ملفات العمل. القائمة نفسها مدرجة في .gitignore.
const WORKSPACE = [
  TEMPLATE, TEMPLATE_EN, PLATFORM, PLATFORM_EN,
  "_data/fire_stats.json", "_data/sources.yml", "_data/wp_incidents.yml", "_data/localities.yml", "_data/place_ar.yml", "_data/team_prewar_fires.yml",
  "_data/fire_stats_en.json", "_data/sources_en.yml", "_data/wp_incidents_en.yml", "_data/team_prewar_fires_en.yml",
  "assets/data", "data",
  "scripts/build_stats.py", "scripts/stats_i18n.py", "scripts/fetch_data.py", "scripts/georef",
];
const SKIP = new Set(["__pycache__", ".DS_Store"]);

// يجب أن تطابق الدالة نفسها في المتصفح (assets/js/evidence.js و assets/js/brief.js).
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
  // للمعاينة أثناء العمل: --preview ملف يكتب الملف المختوم في مكان آخر ولا يمسّ ملفَي المستودع،
  // و --only evidence أو --only platform يبني قوالب صفحة واحدة ويضع مكان الأخرى قسماً فارغاً.
  const flag = (name) => { const i = flags.indexOf(name); return i >= 0 ? flags[i + 1] : null; };
  const preview = flag("--preview"), only = flag("--only");
  if (only && !preview) fail("الخيار --only للمعاينة فقط: أضف --preview ملف.");
  if (only && only !== "evidence" && only !== "platform") fail("القيمة المقبولة بعد --only: evidence أو platform.");
  const wantEvidence = only !== "platform", wantPlatform = only !== "evidence";
  const templates = [...(wantEvidence ? [TEMPLATE, TEMPLATE_EN] : []), ...(wantPlatform ? [PLATFORM, PLATFORM_EN] : [])];
  for (const f of templates)
    if (!existsSync(join(ROOT, f))) fail("ملف العمل " + f + " غير موجود. نفّذ أولاً: node scripts/evidence.mjs unpack");

  const tmp = mkdtempSync(join(tmpdir(), "evidence-"));
  try {
    const cfg = join(tmp, "evidence.yml");
    writeFileSync(cfg, "include: " + JSON.stringify(templates) + "\n");
    const out = join(tmp, "site");
    jekyll(out, cfg);
    const read = (dir, mark, name) => {
      const page = join(out, dir, "index.html");
      if (!existsSync(page)) fail("لم يُبنَ القالب " + name + ".");
      const html = readFileSync(page, "utf8");
      if (!html.includes(mark) || /<html[\s>]/i.test(html)) fail("ناتج القالب " + name + " غير متوقَّع.");
      return html;
    };
    const stub = (id) => '<section class="section" id="' + id + '"></section>';
    const parts = {
      html: wantEvidence ? read("evidence-content", 'id="summary"', TEMPLATE) : stub("summary"),
      html_en: wantEvidence ? read("evidence-content-en", 'id="summary"', TEMPLATE_EN) : stub("summary"),
      platform: wantPlatform ? read("platform-content", 'id="explorer"', PLATFORM) : stub("explorer"),
      platform_en: wantPlatform ? read("en/platform-content", 'id="explorer"', PLATFORM_EN) : stub("explorer"),
    };

    const base = (readFileSync(join(ROOT, "_config.yml"), "utf8").match(/^baseurl:\s*"?([^"\n]*)"?/m) || [])[1] || "";
    const files = {};
    const wanted = new Set(["assets/data/map.json"]);
    for (const m of Object.values(parts).join("\n").matchAll(/(?:href|data-src)="([^"#?]+)"/g)) {
      const rel = (m[1].startsWith(base + "/") ? m[1].slice(base.length) : m[1]).replace(/^\//, "");
      if (/^(data|assets\/data)\//.test(rel)) wanted.add(decodeURIComponent(rel));
    }
    for (const rel of [...wanted].sort()) {
      if (!existsSync(join(out, rel))) fail("ملف مذكور في الصفحة وغير موجود: " + rel);
      files[rel] = readFileSync(join(out, rel), "utf8");
    }
    const bundle = Buffer.from(JSON.stringify({ v: 2, built: new Date().toISOString(), ...parts, files }), "utf8");
    if (preview) {
      writeFileSync(preview, sealBin(bundle));
      console.log("معاينة: كُتب " + preview + " (" + Math.round(bundle.length / 1024) + " ك.ب قبل الختم)" + (only ? "، قوالب " + only + " فقط" : "") + ". لم يُمسّ ملفا المستودع.");
      rmSync(tmp, { recursive: true, force: true });
      process.exit(0);
    }
    mkdirSync(join(ROOT, dirname(SITE_BIN)), { recursive: true });
    writeFileSync(join(ROOT, SITE_BIN), sealBin(bundle));

    const list = workspaceFiles();
    mkdirSync(join(ROOT, dirname(SRC_BIN)), { recursive: true });
    writeFileSync(join(ROOT, SRC_BIN), sealBin(archive(list)));

    const kb = (p) => Math.round(statSync(join(ROOT, p)).size / 1024) + " ك.ب";
    console.log("كُتب " + SITE_BIN + " (" + kb(SITE_BIN) + "): الصفحتان باللغتين و" + Object.keys(files).length + " ملف تنزيل");
    console.log("كُتب " + SRC_BIN + " (" + kb(SRC_BIN) + "): " + list.length + " ملف عمل");
    console.log("ارفع الملفين إلى المستودع. ملفات العمل المقروءة لا تُرفع (git يتجاهلها).");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
} else if (cmd === "unpack") {
  if (!existsSync(join(ROOT, SRC_BIN))) fail("الملف " + SRC_BIN + " غير موجود.");
  let items;
  try { items = extract(openBin(readFileSync(join(ROOT, SRC_BIN)), privateKey(await platformPassword()))); } catch (e) { fail(e.message + "."); }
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
