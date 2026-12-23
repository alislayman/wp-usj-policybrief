#!/usr/bin/env node
// إدارة كلمة مرور المنصة (من دون أي مكتبة خارجية، Node 18 أو أحدث). للمنصة كلمة مرور واحدة.
//
//   node scripts/protect-keys.mjs platform
//       يغيّر كلمة مرور المنصة: يولّد زوج مفاتيح جديداً ويحفظه في _protect/platform.json (المفتاح الخاص محفوظ
//       مشفَّراً بالكلمة الجديدة)، ثم يعيد ختم المحتوى المختوم (نص الورقة، صفحتا الأدلة والمنصة التفاعلية، ملفات
//       العمل) بالمفتاح الجديد. يحتاج إلى الكلمة الحالية ليفتح المحتوى المختوم، ثم إلى الكلمة الجديدة.
//
// الكلمتان تُطلبان في الطرفية، أو تُقرآن من متغيّرَي البيئة OLD_PLATFORM_PASSWORD و PLATFORM_PASSWORD.
// لا تكتب كلمة المرور في أي ملف داخل المستودع.
// ختم نص الورقة: node scripts/seal.mjs brief نص.md (لا يحتاج إلى كلمة مرور).
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCipheriv, generateKeyPairSync, pbkdf2Sync, randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { openBin, openJson, privateKey as openPrivate, sealBin, sealJson } from "./seal.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ITER = 600000;

// يجب أن تطابق الدالة نفسها في المتصفح (_protect/shell.html و assets/js/brief.js).
export function normalize(pw) {
  return pw.normalize("NFKC").trim().toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function seal(plain, password) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = pbkdf2Sync(Buffer.from(normalize(password), "utf8"), salt, ITER, 32, "sha256");
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  return { kdf: "PBKDF2-SHA256", iter: ITER, salt: salt.toString("base64"), iv: iv.toString("base64"), ct: ct.toString("base64") };
}

function ask(label) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const out = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (s) => { if (s.includes(label)) out(s); };
    rl.question(label, (v) => { rl.close(); process.stdout.write("\n"); resolve(v); });
  });
}

async function password(envName, label) {
  const v = process.env[envName] || (await ask(label));
  if (normalize(v).length < 8) { console.error("كلمة المرور قصيرة (أقل من 8 أحرف)."); process.exit(1); }
  return v;
}

const SEALED_JSON = ["_data/brief_enc.json", "_data/brief_enc_en.json"];
const SEALED_BIN = ["assets/secure/evidence.bin", "_private/evidence-src.bin"];

const [cmd] = process.argv.slice(2);
if (cmd === "platform") {
  const cfgPath = join(ROOT, "_protect", "platform.json");
  const sealed = [...SEALED_JSON, ...SEALED_BIN].filter((f) => existsSync(join(ROOT, f)));
  // 1. افتح المحتوى المختوم بالمفتاح الحالي قبل تبديله.
  const plain = {};
  if (existsSync(cfgPath) && sealed.length) {
    const old = process.env.OLD_PLATFORM_PASSWORD || (await ask("كلمة مرور المنصة الحالية: "));
    let priv;
    try { priv = openPrivate(old); } catch (e) { console.error(e.message + "."); process.exit(1); }
    for (const f of sealed) {
      const raw = readFileSync(join(ROOT, f));
      try { plain[f] = SEALED_JSON.includes(f) ? openJson(JSON.parse(raw.toString("utf8")), priv) : openBin(raw, priv); }
      catch (e) { console.error("تعذّر فتح " + f + " بالمفتاح الحالي. لم يُغيَّر شيء."); process.exit(1); }
    }
  }
  // 2. زوج مفاتيح جديد محمي بالكلمة الجديدة.
  const pw = await password("PLATFORM_PASSWORD", "كلمة مرور المنصة الجديدة: ");
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pub = publicKey.export({ type: "spki", format: "der" }).toString("base64");
  const out = {
    v: 1,
    note: "المفتاح العام يُستخدم عند البناء لتشفير الصفحات ولختم المحتوى. المفتاح الخاص محفوظ مشفَّراً بكلمة مرور المنصة.",
    publicKey: pub,
    privateKey: seal(privateKey.export({ type: "pkcs8", format: "der" }), pw),
  };
  mkdirSync(join(ROOT, "_protect"), { recursive: true });
  writeFileSync(cfgPath, JSON.stringify(out, null, 2) + "\n");
  writeFileSync(join(ROOT, "_data", "platform_pub.json"), JSON.stringify({
    note: "المفتاح العام للمنصة (نسخة من _protect/platform.json). يستخدمه محرّر الورقة في المتصفح لختم النص. ليس سراً.",
    publicKey: pub }, null, 2) + "\n");
  // 3. أعد ختم المحتوى بالمفتاح الجديد.
  for (const f of Object.keys(plain)) {
    if (SEALED_JSON.includes(f)) writeFileSync(join(ROOT, f), JSON.stringify(sealJson(plain[f], publicKey)) + "\n");
    else writeFileSync(join(ROOT, f), sealBin(plain[f], publicKey));
  }
  console.log("كُتب _protect/platform.json و _data/platform_pub.json، وأُعيد ختم " + Object.keys(plain).length + " ملف. ارفع هذه الملفات كلها معاً.");
} else if (process.argv[1] && process.argv[1].endsWith("protect-keys.mjs")) {
  console.error("الاستخدام:\n  node scripts/protect-keys.mjs platform");
  process.exit(1);
}
