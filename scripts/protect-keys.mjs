#!/usr/bin/env node
// إدارة كلمتَي المرور (من دون أي مكتبة خارجية، Node 18 أو أحدث).
//
//   node scripts/protect-keys.mjs platform
//       يولّد زوج مفاتيح جديداً للمنصة ويحفظه في _protect/platform.json
//       (المفتاح الخاص محفوظ مشفَّراً بكلمة مرور المنصة). استخدمه لتغيير كلمة مرور المنصة.
//
//   node scripts/protect-keys.mjs brief path/to/brief.md
//       يشفّر نص الورقة (Markdown) بكلمة مرور الورقة ويحفظه في _data/brief_enc.json
//
// كلمة المرور تُطلب في الطرفية، أو تُقرأ من متغيّر البيئة PLATFORM_PASSWORD أو BRIEF_PASSWORD.
// لا تكتب كلمة المرور في أي ملف داخل المستودع.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCipheriv, generateKeyPairSync, pbkdf2Sync, randomBytes } from "node:crypto";
import { createInterface } from "node:readline";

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

const [cmd, file] = process.argv.slice(2);
if (cmd === "platform") {
  const pw = await password("PLATFORM_PASSWORD", "كلمة مرور المنصة الجديدة: ");
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const out = {
    v: 1,
    note: "المفتاح العام يُستخدم عند البناء لتشفير الصفحات. المفتاح الخاص محفوظ مشفَّراً بكلمة مرور المنصة.",
    publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    privateKey: seal(privateKey.export({ type: "pkcs8", format: "der" }), pw),
  };
  mkdirSync(join(ROOT, "_protect"), { recursive: true });
  writeFileSync(join(ROOT, "_protect", "platform.json"), JSON.stringify(out, null, 2) + "\n");
  console.log("كُتب الملف _protect/platform.json");
} else if (cmd === "brief" && file) {
  const pw = await password("BRIEF_PASSWORD", "كلمة مرور الورقة: ");
  const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const out = { v: 1, ...seal(Buffer.from(text, "utf8"), pw) };
  writeFileSync(join(ROOT, "_data", "brief_enc.json"), JSON.stringify(out) + "\n");
  console.log("كُتب الملف _data/brief_enc.json (" + text.length + " حرفاً)");
} else if (process.argv[1] && process.argv[1].endsWith("protect-keys.mjs")) {
  console.error("الاستخدام:\n  node scripts/protect-keys.mjs platform\n  node scripts/protect-keys.mjs brief path/to/brief.md");
  process.exit(1);
}
