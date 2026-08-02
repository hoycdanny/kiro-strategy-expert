/**
 * 驗證所有 JSON 資產可解析，且必要欄位存在。
 *
 * 這一層抓的是 `npm test` 抓不到的東西：hook 檔不在測試的掃描範圍內，而範本的
 * JSON 語法錯誤會讓整份測試檔載入失敗、錯誤訊息不好讀。這裡先做一次快速檢查。
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const failures = [];
let checked = 0;

const parse = (path) => {
  checked += 1;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    failures.push(`${path}: JSON 解析失敗 — ${error.message}`);
    return undefined;
  }
};

const walk = (dir) => {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
};

// --- 範本 -------------------------------------------------------------------

for (const path of walk("templates").filter((p) => p.endsWith(".json"))) {
  const data = parse(path);
  if (!data) continue;

  if (typeof data.$comment !== "string" || data.$comment.length < 60) {
    failures.push(`${path}: 缺少足夠長度的 $comment（範本必須說明它示範哪一條判準）`);
  }

  const isProtocol = path.includes("verification-protocols");

  if (isProtocol) {
    if (typeof data.$reference !== "string" || !data.$reference.includes("verification-policy.md")) {
      failures.push(`${path}: $reference 必須指向 verification-policy.md 的節號`);
    }
    for (const key of ["setup", "outputs", "acceptance", "cannotProve"]) {
      if (data[key] === undefined) failures.push(`${path}: 缺少 ${key}`);
    }
  } else {
    if (typeof data.$command !== "string") {
      failures.push(`${path}: 可執行範本必須宣告 $command`);
    }
    if (!Array.isArray(data.$expectedCodes)) {
      failures.push(`${path}: 可執行範本必須宣告 $expectedCodes（由整合測試強制比對）`);
    }
    if (data.$thenTry !== undefined && !Array.isArray(data.$expectedCodesSecond)) {
      failures.push(`${path}: 有 $thenTry 就必須有 $expectedCodesSecond`);
    }
  }
}

// --- Hooks ------------------------------------------------------------------

const v2 = parse("hooks/strategy-expert-auto-activate.json");
if (v2) {
  if (v2.version !== "v1") failures.push("hooks v2: version 應為 \"v1\"");
  const hook = v2.hooks?.[0];
  if (!hook) failures.push("hooks v2: hooks[] 為空");
  else {
    if (hook.trigger !== "UserPromptSubmit") {
      failures.push(`hooks v2: trigger 應為 UserPromptSubmit，實際 ${hook.trigger}`);
    }
    if (hook.action?.type !== "agent") {
      failures.push(`hooks v2: action.type 應為 agent，實際 ${hook.action?.type}`);
    }
  }
}

const legacy = parse("hooks/pre-strategy-tool.kiro.hook");
if (legacy) {
  if (legacy.when?.type !== "promptSubmit") {
    failures.push(`hooks legacy: when.type 應為 promptSubmit，實際 ${legacy.when?.type}`);
  }
  if (legacy.then?.type !== "askAgent") {
    failures.push(`hooks legacy: then.type 應為 askAgent，實際 ${legacy.then?.type}`);
  }
}

// 兩份 hook 都必須指向正確的 powerName 與入口 steering，否則安裝了也不會生效。
for (const [label, prompt] of [
  ["hooks v2", v2?.hooks?.[0]?.action?.prompt],
  ["hooks legacy", legacy?.then?.prompt],
]) {
  if (typeof prompt !== "string") {
    failures.push(`${label}: 缺少 prompt`);
    continue;
  }
  for (const needle of ["kiro-strategy-expert", "advisory-engagement.md"]) {
    if (!prompt.includes(needle)) failures.push(`${label}: prompt 缺少 ${needle}`);
  }
}

// --- 設定檔 -----------------------------------------------------------------

for (const path of ["package.json", "tsconfig.json"]) parse(path);

// --- 結果 -------------------------------------------------------------------

if (failures.length > 0) {
  console.error(`JSON 驗證失敗（檢查了 ${checked} 個檔案）：\n`);
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}

console.log(`JSON 驗證通過：${checked} 個檔案。`);
