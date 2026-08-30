// i18n 消息规范化：扁平点号键 → 嵌套结构（next-intl 要求；i18next 原始语义一致）
// 幂等：已嵌套的键跳过。验证：叶子值数量不变。
const fs = require("fs");
const path = require("path");

const DIR = "/home/fmangela/pkmanager/web/messages";

function setPath(obj, pathParts, value) {
  let cur = obj;
  for (let i = 0; i < pathParts.length - 1; i++) {
    const p = pathParts[i];
    if (typeof cur[p] !== "object" || cur[p] === null || Array.isArray(cur[p])) cur[p] = {};
    cur = cur[p];
  }
  const last = pathParts[pathParts.length - 1];
  // 若最后一段指向已存在的对象（冲突），回退为扁平键保留
  if (cur[last] !== undefined && typeof cur[last] === "object") {
    cur[last + "\u0000"] = value;
    return;
  }
  cur[last] = value;
}

function nest(obj) {
  const out = {};
  let flatCount = 0;
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "object" && v !== null && !Array.isArray(v)) {
      // 已嵌套子对象（不应出现于 i18next 源，保留原样）
      out[k] = nest(v);
    } else if (k.includes(".")) {
      setPath(out, k.split("."), v);
      flatCount++;
    } else {
      out[k] = v;
    }
  }
  return out;
}

function countLeaves(o) {
  let n = 0;
  for (const v of Object.values(o)) {
    if (typeof v === "object" && v !== null && !Array.isArray(v)) n += countLeaves(v);
    else n++;
  }
  return n;
}

let changed = false;
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith(".json"))) {
  const file = path.join(DIR, f);
  const m = JSON.parse(fs.readFileSync(file, "utf8"));
  const before = countLeaves(m);
  for (const ns of Object.keys(m)) {
    m[ns] = nest(m[ns]);
  }
  const after = countLeaves(m);
  if (before !== after) {
    console.error(`✗ ${f}: leaf count changed ${before} → ${after}`);
    process.exit(1);
  }
  fs.writeFileSync(file, JSON.stringify(m, null, 2) + "\n", "utf8");
  console.log(`✓ ${f}: ${before} leaves preserved`);
  changed = true;
}
console.log(changed ? "ALL NORMALIZED" : "NO CHANGE");
