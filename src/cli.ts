/**
 * 命令列入口。
 *
 * 用途：把 steering 裡的公式變成可執行的檢查，讓數值結論能被獨立重算。
 * 這一層是引擎中立的——輸入是設計規格的 JSON，輸出是檢查報告，
 * 不接觸任何遊戲引擎。
 *
 * 用法：
 *   node src/cli.ts <command> <input.json>
 *   node src/cli.ts selftest
 *   node src/cli.ts --help
 *
 * 輸入檔的格式範例在 `templates/`；每個 command 對應一個範本類別。
 */

import { readFileSync } from "node:fs";
import process from "node:process";

import { type CheckResult, hasErrors } from "./types.ts";
import { formatCheckResult, formatTable, fixed } from "./report.ts";
import {
  buildMatrix,
  checkMatrix,
  formatMatrix,
  formatSquadTable,
  type UnitStat,
} from "./counter-matrix.ts";
import { checkSupport, equilibriumFromUnits, formatEquilibrium } from "./equilibrium.ts";
import { checkCounterTiming, counterViability, freeFireWindow, ttc } from "./ttc.ts";
import {
  checkWaveCurve,
  cumulativeIncome,
  decouplingDivergence,
  formatWaveTable,
  pressureRatio,
  scanWaves,
  targetWaveHp,
  availableDps,
  type WaveSpec,
} from "./wave-curve.ts";
import {
  checkTowerDominance,
  checkTowerPortfolio,
  formatPurchaseSummary,
  greedyBuy,
  perWaveDps,
  saturationWave,
  type PortfolioSpec,
  type TowerPerWave,
} from "./tower-portfolio.ts";
import {
  checkEconomy,
  diminishingTotal,
  expansionPayback,
  expansionPaybackAt,
  formatDiminishingTable,
  marginalYield,
  maxProfitableExpansions,
  runawayMultiplier,
  upkeepSoftCap,
  workerDoublingTime,
  type EconomySpec,
} from "./economy.ts";
import {
  alphaStrikeTrace,
  checkTurnStructure,
  formatAlphaStrikeTrace,
  planCombinations,
  requiredSampleSize,
  type TurnSpec,
} from "./turn-structure.ts";
import {
  bonusVisibility,
  checkDifficultyLadder,
  formatLadder,
  type LadderSpec,
} from "./ai-fairness.ts";
import {
  checkMapGeometry,
  chokepointAdvantage,
  highGroundFreeDamage,
  rushTime,
  scoutValue,
  type MapSpec,
} from "./map-geometry.ts";

const readJson = (path: string): unknown => {
  const raw = path === "-" ? readFileSync(0, "utf8") : readFileSync(path, "utf8");
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    throw new SyntaxError(
      `${path} 不是合法的 JSON：${error instanceof Error ? error.message : String(error)}`,
    );
  }
};

/** 範本檔可以帶 `$comment` 與 `$schema` 欄位；解析前先剝掉。 */
const stripMeta = <T,>(value: unknown): T => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value as T;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (key.startsWith("$")) continue;
    out[key] = v;
  }
  return out as T;
};

const emit = (result: CheckResult, extra?: string): number => {
  if (extra) {
    console.log(extra);
    console.log("");
  }
  console.log(formatCheckResult(result));
  return hasErrors(result) ? 1 : 0;
};

// ---------------------------------------------------------------- commands

const cmdCounterMatrix = (path: string): number => {
  const input = stripMeta<{ units: UnitStat[]; budget?: number }>(readJson(path));
  const options = input.budget === undefined ? {} : { budget: input.budget };
  const matrix = buildMatrix(input.units, options);
  const detail = [
    "等資源部隊規模（可覆核交換率的中間值）",
    formatSquadTable(matrix),
    "",
    `交換率矩陣（預算 C = ${matrix.budget}，行 = 攻方，列 = 守方）`,
    formatMatrix(matrix),
  ].join("\n");
  return emit(checkMatrix(input.units, options), detail);
};

const cmdEquilibrium = (path: string): number => {
  const input = stripMeta<{ units: UnitStat[]; budget?: number; iterations?: number }>(
    readJson(path),
  );
  const options: { budget?: number; iterations?: number } = {};
  if (input.budget !== undefined) options.budget = input.budget;
  if (input.iterations !== undefined) options.iterations = input.iterations;
  const result = equilibriumFromUnits(input.units, options);
  return emit(checkSupport(input.units, options), formatEquilibrium(result));
};

const cmdWaveCurve = (path: string): number => {
  const spec = stripMeta<WaveSpec>(readJson(path));
  const rows = scanWaves(spec);
  const every = Math.max(1, Math.floor(spec.waves / 10));
  return emit(checkWaveCurve(spec), formatWaveTable(rows, every));
};

const cmdTowerPortfolio = (path: string): number => {
  const spec = stripMeta<PortfolioSpec>(readJson(path));
  const finalGold = cumulativeIncome(spec.income, spec.waves);
  const result = greedyBuy({ gold: finalGold, ladder: spec.ladder, slots: spec.slots });
  const detail = [
    `第 ${spec.waves} 波的貪心購買結果（G = ${fixed(finalGold, 1)}）`,
    formatPurchaseSummary(result, spec.ladder),
    "",
    `實際 DPS ${fixed(result.dps, 1)}、花費 ${fixed(result.spent, 1)}、` +
      `剩餘 ${fixed(result.goldLeft, 1)}、綜合 η ${fixed(result.blendedEta, 3)}`,
  ].join("\n");
  return emit(checkTowerPortfolio(spec), detail);
};

const cmdTowerDominance = (path: string): number => {
  const input = stripMeta<{ towers: TowerPerWave[] }>(readJson(path));
  return emit(checkTowerDominance(input.towers));
};

const cmdEconomy = (path: string): number => {
  const spec = stripMeta<EconomySpec>(readJson(path));
  let detail: string | undefined;
  if (spec.diminishing) {
    detail = [
      "遞減報酬逐座明細",
      formatDiminishingTable({
        base: spec.diminishing.base,
        d: spec.diminishing.d,
        cityCost: spec.diminishing.cityCost,
        count: 12,
      }),
    ].join("\n");
  }
  return emit(checkEconomy(spec), detail);
};

const cmdTurn = (path: string): number => {
  const spec = stripMeta<TurnSpec>(readJson(path));
  const trace = alphaStrikeTrace({ lethality: spec.lethality, rounds: 6 });
  const detail = [
    `alpha strike 逐回合追蹤（L = ${spec.lethality}）`,
    formatAlphaStrikeTrace(trace),
  ].join("\n");
  return emit(checkTurnStructure(spec), detail);
};

const cmdAiLadder = (path: string): number => {
  const spec = stripMeta<LadderSpec>(readJson(path));
  return emit(checkDifficultyLadder(spec), formatLadder(spec));
};

const cmdMap = (path: string): number => {
  const spec = stripMeta<MapSpec>(readJson(path));
  return emit(checkMapGeometry(spec));
};

const cmdTtc = (path: string): number => {
  const input = stripMeta<{ cases: Parameters<typeof checkCounterTiming>[0] }>(readJson(path));
  return emit(checkCounterTiming(input.cases));
};

// ---------------------------------------------------------------- selftest

interface Expectation {
  label: string;
  reference: string;
  actual: number;
  expected: number;
  tolerance: number;
}

const SELFTEST_UNITS: UnitStat[] = [
  { id: "I", name: "步兵", cost: 50, hp: 100, dps: 10, speed: 3, range: 1 },
  { id: "S", name: "長槍", cost: 60, hp: 120, dps: 8, speed: 3, range: 1, dpsVs: { C: 20 } },
  { id: "C", name: "騎兵", cost: 120, hp: 250, dps: 25, speed: 6, range: 1 },
  { id: "A", name: "弓兵", cost: 75, hp: 70, dps: 14, speed: 3, range: 5 },
];

const SELFTEST_INCOME = { startingGold: 200, baseIncome: 100, growth: 1.1 };
const SELFTEST_LADDER = [
  { label: "基礎塔", cost: 100, dpsGain: 50 },
  { label: "升級 1", cost: 150, dpsGain: 60 },
  { label: "升級 2", cost: 250, dpsGain: 90 },
  { label: "升級 3", cost: 400, dpsGain: 130 },
];

/**
 * 對照 steering 裡每一個逐步推導的範例。
 *
 * 這是本 Power 的核心一致性保證：**文件的算式與工具的實作互相驗證**。
 * 任何一邊漂移，這個測試就會失敗。
 */
const buildExpectations = (): Expectation[] => {
  const out: Expectation[] = [];
  const push = (
    label: string,
    reference: string,
    actual: number,
    expected: number,
    tolerance: number,
  ): void => {
    out.push({ label, reference, actual, expected, tolerance });
  };

  // --- unit-counters.md §2：交換率矩陣
  const m = buildMatrix(SELFTEST_UNITS, { budget: 600 });
  const idx = (id: string): number => m.ids.indexOf(id);
  const E = (a: string, b: string): number => m.E[idx(a)]![idx(b)]!;
  push("E(I,S)", "unit-counters.md §2", E("I", "S"), 1.5, 0.005);
  push("E(I,C)", "unit-counters.md §2", E("I", "C"), 0.92, 0.005);
  push("E(I,A)", "unit-counters.md §2", E("I", "A"), 2.3, 0.005);
  push("E(S,C)", "unit-counters.md §2", E("S", "C"), 1.54, 0.005);
  push("E(S,A)", "unit-counters.md §2", E("S", "A"), 1.53, 0.005);
  push("E(C,A)", "unit-counters.md §2", E("C", "A"), 2.49, 0.005);
  push("row_min(I)", "unit-counters.md §2", m.rowMin[idx("I")]!, 0.92, 0.005);
  push("row_max(A)", "unit-counters.md §2", m.rowMax[idx("A")]!, 0.65, 0.005);

  // --- unit-counters.md §4.1：均衡（排除死單位弓兵後的 I/S/C 循環）
  const cycleUnits = SELFTEST_UNITS.filter((u) => u.id !== "A");
  const eq = equilibriumFromUnits(cycleUnits, { budget: 600, iterations: 200_000 });
  const cf = eq.closedForm ?? [];
  push("p_I（封閉解）", "unit-counters.md §4.1", cf[0] ?? Number.NaN, 0.468, 0.001);
  push("p_S（封閉解）", "unit-counters.md §4.1", cf[1] ?? Number.NaN, 0.089, 0.001);
  push("p_C（封閉解）", "unit-counters.md §4.1", cf[2] ?? Number.NaN, 0.443, 0.001);
  push("p_S（regret matching）", "unit-counters.md §4.1", eq.probabilities[1]!, 0.089, 0.01);

  // --- unit-counters.md §5.3：免費開火窗口
  const ff = freeFireWindow({ rangeA: 5, rangeB: 1, speedB: 3, dpsA: 112 });
  push("免費開火秒數", "unit-counters.md §5.3", ff.seconds, 1.333, 0.005);
  push("免費傷害", "unit-counters.md §5.3", ff.damage, 149.3, 0.5);

  // --- unit-counters.md §6.1：TTC
  const viability = counterViability({
    detect: 190,
    tech: 60,
    build: 75,
    travel: 20,
    threatLethal: 260,
  });
  push("TTC", "unit-counters.md §6.1", viability.ttc, 155, 0.001);
  push("反制就緒時間", "unit-counters.md §6.1", viability.readyAt, 345, 0.001);
  push("相剋是否成立（0 = 不成立）", "unit-counters.md §6.1", viability.viable ? 1 : 0, 0, 0.001);

  // --- tower-defense.md §3.3：波次曲線
  const g20 = cumulativeIncome(SELFTEST_INCOME, 20);
  const d20 = availableDps(g20, 0.5, 0.6);
  const h20 = targetWaveHp({ gold: g20, eta: 0.5, coverage: 0.6, exposure: 12, pTarget: 0.75 });
  push("G(20)", "tower-defense.md §3.3", g20, 5315.9, 0.5);
  push("D(20)", "tower-defense.md §3.3", d20, 1594.8, 0.5);
  push("H(20)", "tower-defense.md §3.3", h20, 14353, 1);
  push("G(5)", "tower-defense.md §3.3", cumulativeIncome(SELFTEST_INCOME, 5), 664.1, 0.5);

  // --- tower-defense.md §2.2：脫鉤偏移
  push(
    "(1.25/1.10)^19",
    "tower-defense.md §2.2",
    decouplingDivergence({ hpGrowth: 1.25, incomeGrowth: 1.1, wave: 20 }),
    11.3,
    0.1,
  );
  push(
    "(1.05/1.10)^19",
    "tower-defense.md §2.2",
    decouplingDivergence({ hpGrowth: 1.05, incomeGrowth: 1.1, wave: 20 }),
    0.41,
    0.01,
  );

  // --- tower-defense.md §4.2：塔位飽和與貪心購買
  const greedy = greedyBuy({ gold: g20, ladder: SELFTEST_LADDER, slots: 12 });
  push("貪心購買實際 DPS", "tower-defense.md §4.2", greedy.dps, 2130, 0.5);
  push("實際/估計 DPS 比", "tower-defense.md §4.2", greedy.dps / (g20 * 0.5), 0.801, 0.001);
  push(
    "P(20) 代入實際 DPS",
    "tower-defense.md §4.2",
    pressureRatio(h20, greedy.dps * 0.6, 12),
    0.94,
    0.005,
  );
  const sat = saturationWave({ slots: 12, baseCost: 100, income: SELFTEST_INCOME, maxWaves: 30 });
  push("塔位飽和波次", "tower-defense.md §4.2", sat ?? -1, 9, 0.001);

  // --- resource-economy.md §2.2、§3.1、§4.1
  push(
    "採集者倍增時間",
    "resource-economy.md §2.2",
    workerDoublingTime({ workerCost: 50, workerYield: 0.7 }),
    49.5,
    0.1,
  );
  push(
    "擴張回收期",
    "resource-economy.md §3.1",
    expansionPayback({ cost: 400, addedFlow: 8 }),
    50,
    0.001,
  );
  push(
    "維持費軟上限 A*",
    "resource-economy.md §4.1",
    upkeepSoftCap({ income: 20, upkeepRate: 0.01 }),
    2000,
    0.001,
  );

  // --- resource-economy.md §4.4：遞減報酬
  push(
    "10 座城市總產出倍數",
    "resource-economy.md §4.4",
    diminishingTotal({ base: 1, d: 0.9, count: 10 }),
    6.51,
    0.01,
  );
  push(
    "第 10 座邊際產出",
    "resource-economy.md §4.4",
    marginalYield({ base: 1, d: 0.9, index: 10 }),
    0.387,
    0.001,
  );
  push(
    "第 10 座回收期",
    "resource-economy.md §4.4",
    expansionPaybackAt({ firstPayback: 50, d: 0.9, index: 10 }),
    129,
    0.5,
  );
  push(
    "剩餘 300 秒的最大擴張數",
    "resource-economy.md §4.4",
    maxProfitableExpansions({ firstPayback: 50, d: 0.9, remainingTime: 300 }),
    18,
    0.001,
  );

  // --- resource-economy.md §5：runaway
  push("ρ_5", "resource-economy.md §5", runawayMultiplier({ edgePerWin: 0.1, wins: 5 }), 1.61, 0.005);
  push("ρ_10", "resource-economy.md §5", runawayMultiplier({ edgePerWin: 0.1, wins: 10 }), 2.59, 0.005);

  // --- turn-structure.md §1.1：alpha strike
  const high = alphaStrikeTrace({ lethality: 0.3, rounds: 3 });
  push("L=0.30 R1 先手剩餘", "turn-structure.md §1.1", high[0]!.first, 0.79, 0.001);
  push("L=0.30 R1 比率", "turn-structure.md §1.1", high[0]!.ratio, 1.13, 0.005);
  push("L=0.30 R2 比率", "turn-structure.md §1.1", high[1]!.ratio, 1.41, 0.005);
  push("L=0.30 R3 比率", "turn-structure.md §1.1", high[2]!.ratio, 2.13, 0.005);
  const low = alphaStrikeTrace({ lethality: 0.1, rounds: 4 });
  push("L=0.10 R1 比率", "turn-structure.md §1.1", low[0]!.ratio, 1.011, 0.001);
  // 文件表格四捨五入到小數三位，逐回合累積後比率差約 0.002，故放寬容差。
  push("L=0.10 R4 比率", "turn-structure.md §1.1", low[3]!.ratio, 1.065, 0.003);
  push("L=0.10 R4 先手剩餘", "turn-structure.md §1.1", low[3]!.first, 0.692, 0.001);

  // --- turn-structure.md §2.1、§3.2
  push("4^6 種組合", "turn-structure.md §2.1", planCombinations({ units: 6, actionsPerUnit: 4 }), 4096, 0.001);
  push(
    "4^12 種組合",
    "turn-structure.md §2.1",
    planCombinations({ units: 12, actionsPerUnit: 4 }),
    16_777_216,
    0.001,
  );
  push("ε=0.01 所需局數", "turn-structure.md §3.2", requiredSampleSize({ epsilon: 0.01 }), 9604, 0.001);
  push("ε=0.005 所需局數", "turn-structure.md §3.2", requiredSampleSize({ epsilon: 0.005 }), 38416, 0.001);

  // --- map-and-vision.md §4.1、§5、§2.2、§6.1
  push("t_rush（d=120）", "map-and-vision.md §4.1", rushTime({ tech: 0, build: 45, distance: 120, speed: 4 }), 75, 0.001);
  push("t_rush（d=60）", "map-and-vision.md §4.1", rushTime({ tech: 0, build: 45, distance: 60, speed: 4 }), 60, 0.001);
  push("t_rush（d=40）", "map-and-vision.md §4.1", rushTime({ tech: 0, build: 45, distance: 40, speed: 4 }), 55, 0.001);
  push("隘口守方優勢", "map-and-vision.md §5", chokepointAdvantage({ width: 3, rangedOverflow: 6 }), 3, 0.001);
  push(
    "V_scout",
    "map-and-vision.md §2.2",
    scoutValue({ eInformed: 1.5, eUninformed: 1, batchValue: 300 }),
    150,
    0.001,
  );
  const hg = highGroundFreeDamage({ visionHigh: 3, visionLow: 0, attackerSpeed: 3, defenderDps: 140 });
  push("高地免費秒數", "map-and-vision.md §6.1", hg.seconds, 1, 0.001);
  push("高地免費傷害", "map-and-vision.md §6.1", hg.damage, 140, 0.001);

  // --- ai-opponent.md §4.1：加成可察覺性
  push("1.15× 額外單位", "ai-opponent.md §4.1", bonusVisibility({ bonus: 1.15, engagementSize: 20 }).extraUnits, 3, 0.001);
  push("1.35× 額外單位", "ai-opponent.md §4.1", bonusVisibility({ bonus: 1.35, engagementSize: 20 }).extraUnits, 7, 0.001);
  push("1.50× 額外單位", "ai-opponent.md §4.1", bonusVisibility({ bonus: 1.5, engagementSize: 20 }).extraUnits, 10, 0.001);

  return out;
};

const cmdSelftest = (): number => {
  const expectations = buildExpectations();
  const rows = expectations.map((e) => {
    const diff = Math.abs(e.actual - e.expected);
    const pass = diff <= e.tolerance;
    return {
      pass,
      row: [
        pass ? "PASS" : "FAIL",
        e.label,
        fixed(e.actual, 4),
        fixed(e.expected, 4),
        diff.toExponential(1),
        e.reference,
      ] as (string | number)[],
    };
  });

  console.log("=== steering 逐步推導範例的一致性驗證 ===");
  console.log("");
  console.log(
    "本測試把每一份 steering 裡已寫出中間值的範例重算一次。任何一邊漂移都會失敗——",
  );
  console.log("文件的算式與工具的實作互相驗證。");
  console.log("");
  console.log(
    formatTable(
      ["結果", "項目", "實算", "文件值", "誤差", "依據"],
      rows.map((r) => r.row),
      ["left", "left", "right", "right", "right", "left"],
    ),
  );
  console.log("");

  const failed = rows.filter((r) => !r.pass).length;
  console.log(`共 ${rows.length} 項，通過 ${rows.length - failed} 項，失敗 ${failed} 項。`);
  if (failed > 0) {
    console.log("");
    console.log("失敗代表 steering 的算式與 src/ 的實作不一致。兩者必有一錯，請比對後修正。");
  }
  return failed > 0 ? 1 : 0;
};

// ---------------------------------------------------------------- dispatch

const COMMANDS: Record<string, { needsFile: boolean; run: (path: string) => number; help: string }> = {
  "counter-matrix": {
    needsFile: true,
    run: cmdCounterMatrix,
    help: "交換率矩陣 + 無敵解／死單位／無天敵檢查（templates/counter-matrices/）",
  },
  equilibrium: {
    needsFile: true,
    run: cmdEquilibrium,
    help: "混合策略均衡與 support 檢查，抓裝飾單位（templates/counter-matrices/）",
  },
  ttc: {
    needsFile: true,
    run: cmdTtc,
    help: "TTC 反制時機檢查：相剋在實戰中來不來得及",
  },
  "wave-curve": {
    needsFile: true,
    run: cmdWaveCurve,
    help: "塔防 P(n) 曲線掃描與走廊檢查（templates/wave-curves/）",
  },
  "tower-portfolio": {
    needsFile: true,
    run: cmdTowerPortfolio,
    help: "塔成本效率 η、貪心購買、塔位飽和的隱形難度牆（templates/wave-curves/）",
  },
  "tower-dominance": {
    needsFile: true,
    run: cmdTowerDominance,
    help: "逐波塔效率排名（塔防版的無敵解檢測）",
  },
  economy: {
    needsFile: true,
    run: cmdEconomy,
    help: "採集複利、擴張回收期、遞減報酬、runaway、決勝點（templates/economy-models/）",
  },
  turn: {
    needsFile: true,
    run: cmdTurn,
    help: "alpha strike、AP 進位、先後手優勢與樣本量（templates/turn-structures/）",
  },
  "ai-ladder": {
    needsFile: true,
    run: cmdAiLadder,
    help: "AI 難度階梯單調性與加成可察覺性（templates/ai-difficulty/）",
  },
  map: {
    needsFile: true,
    run: cmdMap,
    help: "t_rush、隘口守方優勢、偵查成本效益、視野模型誤用",
  },
  selftest: {
    needsFile: false,
    run: () => cmdSelftest(),
    help: "重算 steering 裡所有逐步推導的範例，驗證文件與工具一致",
  },
};

const printHelp = (): void => {
  console.log("kiro-strategy-expert 平衡驗算工具（引擎中立）");
  console.log("");
  console.log("用法：node src/cli.ts <command> [input.json]");
  console.log("      node src/cli.ts <command> -        （從 stdin 讀取）");
  console.log("");
  console.log(
    formatTable(
      ["command", "說明"],
      Object.entries(COMMANDS).map(([name, c]) => [name, c.help]),
      ["left", "left"],
    ),
  );
  console.log("");
  console.log("結束碼：0 = 無 error 級發現；1 = 有 error 級發現或輸入錯誤。");
  console.log("");
  console.log("注意：本工具驗證的是**設計模型**，不是遊戲實作。它能證明「沒有無敵解」");
  console.log("「難度曲線在走廊內」，不能證明「好不好玩」——後者只能靠真人試玩。");
};

const main = (argv: string[]): number => {
  const [command, file] = argv;

  if (!command || command === "--help" || command === "-h" || command === "help") {
    printHelp();
    return command ? 0 : 1;
  }

  const entry = COMMANDS[command];
  if (!entry) {
    console.error(`未知的 command：${command}`);
    console.error("");
    printHelp();
    return 1;
  }

  if (entry.needsFile && !file) {
    console.error(`command「${command}」需要一個輸入 JSON 檔（或用 - 從 stdin 讀取）。`);
    console.error(`範例：node src/cli.ts ${command} templates/...json`);
    return 1;
  }

  try {
    return entry.run(file ?? "");
  } catch (error) {
    console.error(`執行失敗：${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
};

process.exitCode = main(process.argv.slice(2));
