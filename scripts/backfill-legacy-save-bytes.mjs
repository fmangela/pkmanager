// CR-1 回填脚本：将旧架构磁盘存档/备份字节回填到 bytea（raw_save_data）
// [P4] 组合封装：@prisma/client（web/node_modules）+ node:fs + sidecar /v1/saves/parse 校验
// 依据：docs/SIDECAR-API.md §2.1 parse；迁移决策「Prisma 是 DB 唯一所有者，raw_save_data bytea」
// 用途：一次性数据修复（阶段 6 CR-1）；只回填 raw_save_data 为空的 legacy 行，可重复运行
// 校验顺序：存在 golden 副本则 sha256 比对 → 文件大小 >0 → sidecar parse 通过 → 写库
import { createRequire } from "module";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = "/home/fmangela/pkmanager";
const WEB = path.join(ROOT, "web");
const GOLDEN_DIR = path.join(ROOT, "data/golden/saves");
const SIDECAR = "http://127.0.0.1:5080/v1/saves/parse";

// 从 web/.env 读取 DATABASE_URL（脚本不依赖 shell 环境）
function loadDatabaseUrl() {
  const envPath = path.join(WEB, ".env");
  const raw = fs.readFileSync(envPath, "utf8");
  const m = raw.match(/^DATABASE_URL\s*=\s*"([^"]+)"/m);
  if (!m) throw new Error("web/.env 中未找到 DATABASE_URL");
  return m[1].replace(/\\"/g, '"');
}
process.env.DATABASE_URL = loadDatabaseUrl();

const require = createRequire(path.join(WEB, "package.json"));
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function sidecarParseOk(dataB64, filename) {
  try {
    const res = await fetch(SIDECAR, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data_b64: dataB64, filename }),
    });
    const body = await res.json().catch(() => null);
    const ok = res.ok && (body?.code === 0 || body?.success === true);
    if (ok) return { ok: true };
    return { ok: false, why: `sidecar ${res.status}: ${body?.message ?? body?.code ?? "parse 校验失败"}` };
  } catch (e) {
    return { ok: false, why: `sidecar 不可达: ${e.message}` };
  }
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function verifyFile(file, { fileSize, goldenFile }) {
  if (!fs.existsSync(file)) return { ok: false, why: "磁盘文件不存在" };
  const st = fs.statSync(file);
  if (st.size === 0) return { ok: false, why: "磁盘文件 0 字节" };
  if (fileSize != null && Number(st.size) !== Number(fileSize)) {
    return { ok: false, why: `大小不符 db=${fileSize} disk=${st.size}` };
  }
  if (goldenFile && fs.existsSync(goldenFile)) {
    const a = sha256(file);
    const b = sha256(goldenFile);
    if (a !== b) return { ok: false, why: `golden sha256 不一致 ${a.slice(0, 12)} vs ${b.slice(0, 12)}` };
  }
  return { ok: true };
}

async function main() {
  const report = { saves: [], backups: [], skipped: [] };

  // 1) save_files：rawSaveData 为空且 save_path 非空
  const saveRows = await prisma.saveFile.findMany({
    where: { savePath: { not: null } },
    select: { id: true, filename: true, fileSize: true, rawSaveData: true, savePath: true },
  });
  for (const row of saveRows) {
    if (row.rawSaveData && row.rawSaveData.length > 0) continue; // 已有字节则跳过
    const file = row.savePath;
    const golden = path.join(GOLDEN_DIR, `${row.id}.sav`);
    const v = verifyFile(file, { fileSize: row.fileSize, goldenFile: golden });
    if (!v.ok) { report.skipped.push(`save ${row.filename}(${row.id}): ${v.why}`); continue; }
    const b64 = fs.readFileSync(file).toString("base64");
    const p = await sidecarParseOk(b64, row.filename);
    if (!p.ok) { report.skipped.push(`save ${row.filename}(${row.id}): ${p.why}`); continue; }
    const buf = fs.readFileSync(file);
    const upd = await prisma.saveFile.updateMany({
      where: { id: row.id },
      data: { rawSaveData: buf },
    });
    report.saves.push(`${row.filename}(${row.id}) ${buf.length}B updated=${upd.count}`);
  }

  // 2) save_backups：rawSaveData 为空且 backup_path 非空
  const backupRows = await prisma.saveBackup.findMany({
    where: { backupPath: { not: null } },
    select: { id: true, label: true, rawSaveData: true, backupPath: true },
  });
  for (const row of backupRows) {
    if (row.rawSaveData && row.rawSaveData.length > 0) continue;
    const file = row.backupPath;
    if (!fs.existsSync(file)) { report.skipped.push(`backup ${row.id}: 磁盘文件不存在 ${file}`); continue; }
    const st = fs.statSync(file);
    if (st.size === 0) { report.skipped.push(`backup ${row.id}: 0 字节`); continue; }
    const b64 = fs.readFileSync(file).toString("base64");
    const p = await sidecarParseOk(b64, "backup.sav");
    if (!p.ok) { report.skipped.push(`backup ${row.id}(${row.label}): ${p.why}`); continue; }
    const buf = fs.readFileSync(file);
    const upd = await prisma.saveBackup.updateMany({
      where: { id: row.id },
      data: { rawSaveData: buf },
    });
    report.backups.push(`${row.id}(${row.label}) ${buf.length}B updated=${upd.count}`);
  }

  console.log("=== 回填结果 ===");
  console.log("saves 回填:", report.saves.length ? report.saves.join("\n  ") : "（无）");
  console.log("backups 回填:", report.backups.length ? report.backups.join("\n  ") : "（无）");
  console.log("跳过/失败:", report.skipped.length ? report.skipped.join("\n  ") : "（无）");
  await prisma.$disconnect();
  if (report.skipped.length > 0) process.exitCode = 2;
}

main().catch((e) => {
  console.error("回填失败:", e);
  process.exitCode = 1;
});
