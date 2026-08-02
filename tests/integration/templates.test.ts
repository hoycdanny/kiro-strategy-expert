/**
 * 範本整合測試。
 *
 * 每個 `templates/**\/*.json` 都必須：
 *   1. 是合法 JSON
 *   2. 宣告 `$command`（哪個 CLI command 吃它）與 `$comment`（它示範什麼）
 *   3. 宣告 `$expectedCodes`，且實跑出來的 finding 代碼**完全相符**
 *
 * 第 3 點是重點：範本的 `$comment` 會描述「跑起來會看到什麼」，若工具的判準改了
 * 而範本沒跟上，說明文字就會變成謊言。這個測試讓那件事變成 CI 失敗。
 *
 * 代碼格式是 `<severity 首字母大寫>:<code>`，例如 `E:DEAD_UNIT`、`W:NO_PREDATOR`、
 * `I:WORKER_DOUBLING`。同一個代碼在多個對象上觸發時只計一次。
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { CheckResult } from "../../src/types.ts";
import { checkMatrix } from "../../src/counter-matrix.ts";
import { checkSupport } from "../../src/equilibrium.ts";
import { checkCounterTiming } from "../../src/ttc.ts";
import { checkWaveCurve } from "../../src/wave-curve.ts";
import { checkTowerDominance, checkTowerPortfolio } from "../../src/tower-portfolio.ts";
import { checkEconomy } from "../../src/economy.ts";
import { checkTurnStructure } from "../../src/turn-structure.ts";
import { checkDifficultyLadder } from "../../src/ai-fairness.ts";
import { checkMapGeometry } from "../../src/map-geometry.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATES = join(ROOT, "templates");

type Raw = Record<string, unknown>;

const stripMeta = (value: Raw): Raw => {
  const out: Raw = {};
  for (const [key, v] of Object.entries(value)) {
    if (!key.startsWith("$")) out[key] = v;
  }
  return out;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- 範本是外部 JSON，型別在 CLI 端收斂 */
const RUNNERS: Record<string, (data: any) => CheckResult> = {
  "counter-matrix": (d) => checkMatrix(d.units, d.budget === undefined ? {} : { budget: d.budget }),
  equilibrium: (d) => checkSupport(d.units, { budget: d.budget, iterations: 100_000 }),
  ttc: (d) => checkCounterTiming(d.cases),
  "wave-curve": (d) => checkWaveCurve(d),
  "tower-portfolio": (d) => checkTowerPortfolio(d),
  "tower-dominance": (d) => checkTowerDominance(d.towers),
  economy: (d) => checkEconomy(d),
  turn: (d) => checkTurnStructure(d),
  "ai-ladder": (d) => checkDifficultyLadder(d),
  map: (d) => checkMapGeometry(d),
};
/* eslint-enable @typescript-eslint/no-explicit-any */

const SEVERITY_PREFIX = { error: "E", warning: "W", info: "I" } as const;

const codesOf = (result: CheckResult): string[] =>
  [...new Set(result.findings.map((f) => `${SEVERITY_PREFIX[f.severity]}:${f.code}`))].sort();

/** 從 `$command` / `$thenTry` 取出 command 名稱：`node src/cli.ts <command> <file>`。 */
const commandOf = (line: unknown): string | undefined => {
  if (typeof line !== "string") return undefined;
  return line.trim().split(/\s+/)[2];
};

interface TemplateCase {
  relPath: string;
  raw: Raw;
  data: Raw;
}

const collect = (): TemplateCase[] => {
  const cases: TemplateCase[] = [];
  for (const entry of readdirSync(TEMPLATES, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const file of readdirSync(join(TEMPLATES, entry.name))) {
      if (!file.endsWith(".json")) continue;
      const relPath = `templates/${entry.name}/${file}`;
      const raw = JSON.parse(readFileSync(join(ROOT, relPath), "utf8")) as Raw;
      cases.push({ relPath, raw, data: stripMeta(raw) });
    }
  }
  return cases.sort((a, b) => a.relPath.localeCompare(b.relPath));
};

const CASES = collect();

describe("範本目錄", () => {
  test("每個領域都有範本，且總數合理", () => {
    const dirs = new Set(CASES.map((c) => c.relPath.split("/")[1]));
    for (const expected of [
      "counter-matrices",
      "wave-curves",
      "economy-models",
      "turn-structures",
      "ai-difficulty",
      "map-geometry",
      "verification-protocols",
    ]) {
      assert.ok(dirs.has(expected), `缺少範本目錄 templates/${expected}/`);
    }
  });

  test("每個 CLI command 至少有一個對應範本", () => {
    const covered = new Set(
      CASES.flatMap((c) => [commandOf(c.raw.$command), commandOf(c.raw.$thenTry)]).filter(
        (v): v is string => typeof v === "string",
      ),
    );
    for (const command of Object.keys(RUNNERS)) {
      assert.ok(covered.has(command), `command「${command}」沒有任何範本`);
    }
  });
});

describe("每個範本的自我說明", () => {
  for (const { relPath, raw } of CASES) {
    test(`${relPath} 有 $comment 說明它示範什麼`, () => {
      assert.equal(typeof raw.$comment, "string", "缺少 $comment");
      assert.ok(
        String(raw.$comment).length > 60,
        "$comment 太短——範本的價值在於說明它示範哪一條判準以及為什麼",
      );
    });
  }
});

describe("可執行範本的實際發現與宣告一致", () => {
  const runnable = CASES.filter((c) => commandOf(c.raw.$command) !== undefined);

  for (const { relPath, raw, data } of runnable) {
    const command = commandOf(raw.$command)!;

    test(`${relPath} → ${command}`, () => {
      const runner = RUNNERS[command];
      assert.ok(runner, `$command 指向未知的 command：${command}`);
      assert.ok(Array.isArray(raw.$expectedCodes), `${relPath} 缺少 $expectedCodes`);

      const result = runner(data);
      assert.deepEqual(
        codesOf(result),
        [...(raw.$expectedCodes as string[])].sort(),
        `${relPath} 跑 ${command} 的實際發現與 $expectedCodes 不符。` +
          `若是工具判準有意改動，請同步更新範本的 $expectedCodes 與 $comment。`,
      );

      // 報告品質：假設清單與未檢查項目不可為空。
      assert.ok(result.assumptions.length > 0, "報告缺少模型假設清單");
      assert.ok(result.notChecked.length > 0, "報告缺少未檢查項目清單");
      for (const f of result.findings) {
        assert.match(f.reference, /\.md §/, `finding ${f.code} 缺少 steering 依據`);
      }
    });

    const second = commandOf(raw.$thenTry);
    if (second !== undefined) {
      test(`${relPath} → ${second}（第二個 command）`, () => {
        const runner = RUNNERS[second];
        assert.ok(runner, `$thenTry 指向未知的 command：${second}`);
        assert.ok(
          Array.isArray(raw.$expectedCodesSecond),
          `${relPath} 有 $thenTry 就必須有 $expectedCodesSecond`,
        );
        assert.deepEqual(
          codesOf(runner(data)),
          [...(raw.$expectedCodesSecond as string[])].sort(),
        );
      });
    }
  }
});

describe("模擬規格範本（不是 CLI 輸入）", () => {
  const specs = CASES.filter((c) => c.relPath.startsWith("templates/verification-protocols/"));

  test("每份規格都指向 verification-policy.md 的節號", () => {
    assert.ok(specs.length > 0, "verification-protocols 目錄是空的");
    for (const { relPath, raw } of specs) {
      assert.match(
        String(raw.$reference ?? ""),
        /verification-policy\.md §/,
        `${relPath} 的 $reference 必須指向 verification-policy.md 的節號`,
      );
    }
  });

  test("每份規格都有設定、輸出與驗收判準三段", () => {
    for (const { relPath, data } of specs) {
      for (const key of ["setup", "outputs", "acceptance"]) {
        assert.ok(data[key] !== undefined, `${relPath} 缺少 ${key}`);
      }
      assert.ok(
        Array.isArray(data.outputs) && (data.outputs as unknown[]).length > 0,
        `${relPath} 的 outputs 不可為空——沒有輸出清單的規格無法交付`,
      );
    }
  });

  test("每份規格都申明模擬證明不了什麼", () => {
    for (const { relPath, data } of specs) {
      assert.ok(
        Array.isArray(data.cannotProve) && (data.cannotProve as unknown[]).length > 0,
        `${relPath} 缺少 cannotProve——模擬給的是上界不是保證，這一段不可省略`,
      );
    }
  });
});
