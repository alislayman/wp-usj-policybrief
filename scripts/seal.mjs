#!/usr/bin/env node
// المحتوى المختوم: نص الورقة وصفحتا «الأدلة» و«المنصة التفاعلية» وملفات العمل.
//
// المستودع عام، فلا يُحفظ فيه هذا المحتوى مقروءاً. يُحفظ مشفَّراً بمفتاح عشوائي (AES-256-GCM)، والمفتاح نفسه
// مغلَّف بالمفتاح العام للمنصة (RSA-OAEP، من _protect/platform.json). من يدخل بكلمة مرور المنصة يحمل
// متصفحه المفتاح الخاص، فيُفتح المحتوى تلقائياً من دون كلمة مرور ثانية.
//
//   - التشفير (الختم) لا يحتاج إلى أي كلمة مرور: يكفيه المفتاح العام الموجود في المستودع.
//   - الفتح خارج المتصفح يحتاج إلى كلمة مرور المنصة (المتغيّر PLATFORM_PASSWORD أو تُطلب في الطرفية).
//
// الاستخدام (Node 18 أو أحدث، بلا مكتبات خارجية):
//
//   node scripts/seal.mjs brief نص.md                    يختم النص العربي في _data/brief_enc.json
//   node scripts/seal.mjs brief نص.md --en               يختم النص الإنجليزي في _data/brief_enc_en.json
//   node scripts/seal.mjs brief نص.md --figs رسوم.json   يختم النص مع رسومه البيانية
//   node scripts/seal.mjs brief نص.md --stats            يأخذ الرسوم المذكورة في النص من _data/fire_stats.json
//   node scripts/seal.mjs brief نص.md --full             يختم النسخة الموسّعة في _data/brief_full_enc.json (ومع --en في brief_full_enc_en.json)
//                                                        (أو fire_stats_en.json مع --en). يحتاج إلى ملفات العمل: evidence.mjs unpack
//   node scripts/seal.mjs open-brief [--en] ملف.md       يفتح النص المختوم ويكتبه في ملف (يحتاج كلمة المرور)
//
// صيغة JSON:    { v: 2, alg: "RSA-OAEP-256+A256GCM", wk, iv, ct }   (القيم base64، ووسم التحقق في آخر ct)
// صيغة الملفات: WPE2 (4 بايت) ثم طول المفتاح المغلَّف (2) ثم المفتاح المغلَّف ثم IV (12) ثم النص المشفَّر ثم الوسم (16)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { constants, createCipheriv, createDecipheriv, createPrivateKey, createPublicKey, pbkdf2Sync, privateDecrypt, publicEncrypt, randomBytes } from "node:crypto";
import { createInterface } from "node:readline";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MAGIC = Buffer.from("WPE2");
const ALG = "RSA-OAEP-256+A256GCM";
const OAEP = { padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" };

export function normalize(pw) {
  return pw.normalize("NFKC").trim().toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}
const platform = () => JSON.parse(readFileSync(join(ROOT, "_protect", "platform.json"), "utf8"));

export function publicKey(cfg = platform()) {
  return createPublicKey({ key: Buffer.from(cfg.publicKey, "base64"), format: "der", type: "spki" });
}
// المفتاح الخاص محفوظ في _protect/platform.json مشفَّراً بكلمة مرور المنصة.
export function privateKey(password, cfg = platform()) {
  const p = cfg.privateKey;
  const key = pbkdf2Sync(Buffer.from(normalize(password), "utf8"), Buffer.from(p.salt, "base64"), p.iter, 32, "sha256");
  const ct = Buffer.from(p.ct, "base64");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(p.iv, "base64"));
  d.setAuthTag(ct.subarray(ct.length - 16));
  let der;
  try { der = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]); }
  catch (e) { throw new Error("كلمة مرور المنصة غير صحيحة"); }
  return createPrivateKey({ key: der, format: "der", type: "pkcs8" });
}

function encrypt(plain, pub) {
  const dk = randomBytes(32), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", dk, iv);
  const ct = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  return { wk: publicEncrypt({ key: pub, ...OAEP }, dk), iv, ct };
}
function decrypt(wk, iv, ct, priv) {
  const dk = privateDecrypt({ key: priv, ...OAEP }, wk);
  const d = createDecipheriv("aes-256-gcm", dk, iv);
  d.setAuthTag(ct.subarray(ct.length - 16));
  return Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
}

export function sealJson(plain, pub = publicKey()) {
  const e = encrypt(Buffer.from(plain), pub);
  return { v: 2, alg: ALG, wk: e.wk.toString("base64"), iv: e.iv.toString("base64"), ct: e.ct.toString("base64") };
}
export function openJson(env, priv) {
  if (!env || env.v !== 2 || !env.wk) throw new Error("صيغة غير معروفة");
  return decrypt(Buffer.from(env.wk, "base64"), Buffer.from(env.iv, "base64"), Buffer.from(env.ct, "base64"), priv);
}
export function sealBin(plain, pub = publicKey()) {
  const e = encrypt(Buffer.from(plain), pub);
  const len = Buffer.alloc(2); len.writeUInt16BE(e.wk.length);
  return Buffer.concat([MAGIC, len, e.wk, e.iv, e.ct]);
}
export function openBin(buf, priv) {
  if (buf.length < 50 || !buf.subarray(0, 4).equals(MAGIC)) throw new Error("ملف غير معروف الصيغة");
  const n = buf.readUInt16BE(4);
  return decrypt(buf.subarray(6, 6 + n), buf.subarray(6 + n, 18 + n), buf.subarray(18 + n), priv);
}

function ask(label) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (s) => { if (s.includes(label)) out(s); };
    rl.question(label, (v) => { rl.close(); process.stdout.write("\n"); resolve(v); });
  });
}
export async function platformPassword(envName = "PLATFORM_PASSWORD", label = "كلمة مرور المنصة: ") {
  return process.env[envName] || (await ask(label));
}

// نص الورقة يُختم مع رسومه البيانية في حمولة واحدة: { v: 1, md, figs }.
export function briefPayload(md, figs) {
  return Buffer.from(JSON.stringify({ v: 1, md: md.replace(/\r\n/g, "\n"), figs: figs || {} }), "utf8");
}
export function briefFile(en, full) { return join(ROOT, "_data", (full ? "brief_full_enc" : "brief_enc") + (en ? "_en" : "") + ".json"); }

if (process.argv[1] && process.argv[1].endsWith("seal.mjs")) {
  const [cmd, ...rest] = process.argv.slice(2);
  const en = rest.includes("--en");
  const full = rest.includes("--full");          // النسخة الموسّعة: تُحفظ في ملف مستقل وتُفتح في الصفحة بالرابط ?v=full
  const figsAt = rest.indexOf("--figs");
  const figsFile = figsAt >= 0 ? rest[figsAt + 1] : null;
  const file = rest.find((a, i) => !a.startsWith("--") && !(figsAt >= 0 && i === figsAt + 1));
  if (cmd === "brief" && file) {
    const md = readFileSync(file, "utf8");
    const keys = [...new Set([...md.matchAll(/\[\[chart:([a-z0-9_]+)/g)].map((m) => m[1]))];
    let figs = figsFile ? JSON.parse(readFileSync(figsFile, "utf8")) : {};
    if (rest.includes("--stats")) {
      // كل رسم يُنسخ بإعداده كما هو في ملف الأرقام: { type, cfg }
      const statsFile = join(ROOT, "_data", en ? "fire_stats_en.json" : "fire_stats.json");
      if (!existsSync(statsFile)) { console.error("ملف الأرقام غير موجود: نفّذ أولاً node scripts/evidence.mjs unpack"); process.exit(1); }
      const charts = JSON.parse(readFileSync(statsFile, "utf8")).charts || {};
      figs = {};
      for (const k of keys) if (charts[k]) figs[k] = { type: charts[k].type || "columns", cfg: charts[k] };
    }
    const missing = keys.filter((k) => !figs[k]);
    if (missing.length) { console.error("رسوم مذكورة في النص وغير موجودة في ملف الرسوم: " + missing.join(", ")); process.exit(1); }
    writeFileSync(briefFile(en, full), JSON.stringify(sealJson(briefPayload(md, figs))) + "\n");
    console.log("كُتب _data/" + (full ? "brief_full_enc" : "brief_enc") + (en ? "_en" : "") + ".json" + " (" + md.length + " حرفاً، " + Object.keys(figs).length + " رسماً)");
  } else if (cmd === "open-brief" && file) {
    if (!existsSync(briefFile(en, full))) { console.error("الملف المختوم غير موجود."); process.exit(1); }
    let plain;
    try { plain = openJson(JSON.parse(readFileSync(briefFile(en, full), "utf8")), privateKey(await platformPassword())); }
    catch (e) { console.error(e.message + "."); process.exit(1); }
    const payload = JSON.parse(plain.toString("utf8"));
    writeFileSync(file, payload.md, { mode: 0o600 });
    if (figsFile) writeFileSync(figsFile, JSON.stringify(payload.figs || {}), { mode: 0o600 });
    console.log("فُتح النص وكُتب في " + file);
  } else {
    console.error("الاستخدام:\n  node scripts/seal.mjs brief نص.md [--en] [--figs رسوم.json | --stats]\n  node scripts/seal.mjs open-brief [--en] ملف.md [--figs رسوم.json]");
    process.exit(1);
  }
}
