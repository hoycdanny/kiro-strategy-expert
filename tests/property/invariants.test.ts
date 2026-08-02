/**
 * 不變量測試：在隨機輸入下檢查模型的結構性質。
 *
 * 用固定種子的 LCG 而不是 Math.random，因為失敗必須可重現——
 * 這與 `verification-policy.md` §5 對「隨機種子」的要求一致。
 *
 * 這些性質不是文件裡的具體數值，而是公式本身必須成立的關係。數值範例的驗證
 * 在 `tests/unit/`，跨文件的一致性驗證在 `node src/cli.ts selftest`。
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { buildMatrix, exchangeRate, reciprocityError } from "../../src/counter-matrix.ts";
import { logPayoff, solveEquilibrium, strategyUtilities } from "../../src/equilibrium.ts";
import {
  cumulativeIncome,
  decouplingDivergence,
  leakFraction,
  pressureRatio,
} from "../../src/wave-curve.ts";
import { greedyBuy } from "../../src/tower-portfolio.ts";
import { diminishingTotal, marginalYield, runawayMultiplier } from "../../src/economy.ts";
import { alphaStrikeTrace, requiredSampleSize } from "../../src/turn-structure.ts";
import { LADDER_TD, makeRng, randRange, randomUnits } from "../fixtures.ts";

const RUNS = 200;

describe("交換率的結構性質", () => {
  test("反倒數性質對任意單位組合成立：E(A,B) × E(B,A) = 1", () => {
    const rng = makeRng(20260802);
    for (let run = 0; run < RUNS; run += 1) {
      const units = randomUnits(rng, 2 + Math.floor(rng() * 4));
      const m = buildMatrix(units, { budget: 1200 });
      assert.ok(
        reciprocityError(m) < 1e-9,
        `run ${run} 反倒數偏差 ${reciprocityError(m)}：${JSON.stringify(units)}`,
      );
    }
  });

  test("交換率恆為正且有限", () => {
    const rng = makeRng(7);
    for (let run = 0; run < RUNS; run += 1) {
      const [a, b] = randomUnits(rng, 2);
      const e = exchangeRate(a!, b!, 1200);
      assert.ok(e > 0 && Number.isFinite(e), `run ${run} 得到 ${e}`);
    }
  });

  test("提高單位 HP 不會降低它對他人的交換率（單調性）", () => {
    const rng = makeRng(99);
    for (let run = 0; run < RUNS; run += 1) {
      const [a, b] = randomUnits(rng, 2);
      const before = exchangeRate(a!, b!, 1200);
      const after = exchangeRate({ ...a!, hp: a!.hp * 1.5 }, b!, 1200);
      assert.ok(after >= before - 1e-9, `run ${run}：${before} → ${after}`);
    }
  });

  test("row_min ≤ 任一格 ≤ row_max", () => {
    const rng = makeRng(1234);
    for (let run = 0; run < 50; run += 1) {
      const units = randomUnits(rng, 3 + Math.floor(rng() * 3));
      const m = buildMatrix(units, { budget: 1500 });
      for (let i = 0; i < m.ids.length; i += 1) {
        for (let j = 0; j < m.ids.length; j += 1) {
          if (i === j) continue;
          assert.ok(m.E[i]![j]! >= m.rowMin[i]! - 1e-12);
          assert.ok(m.E[i]![j]! <= m.rowMax[i]! + 1e-12);
        }
      }
    }
  });
});

describe("均衡的結構性質", () => {
  test("機率為機率分佈，且均衡收益接近零（反對稱零和）", () => {
    const rng = makeRng(555);
    for (let run = 0; run < 25; run += 1) {
      const units = randomUnits(rng, 3 + Math.floor(rng() * 3));
      const m = buildMatrix(units, { budget: 1500 });
      const u = logPayoff(m.E);
      const p = solveEquilibrium(u, { iterations: 20_000 });

      const sum = p.reduce((s, v) => s + v, 0);
      assert.ok(Math.abs(sum - 1) < 1e-9, `run ${run} 總和 ${sum}`);
      for (const value of p) assert.ok(value >= 0, `run ${run} 出現負機率 ${value}`);

      // support 內的策略收益應接近均衡值 0；容差反映 O(1/√T) 的收斂率。
      const util = strategyUtilities(u, p);
      p.forEach((prob, i) => {
        if (prob > 0.05) {
          assert.ok(Math.abs(util[i]!) < 0.05, `run ${run} 策略 ${i} 收益 ${util[i]}`);
        }
      });
    }
  });
});

describe("塔防公式的結構性質", () => {
  test("G(n) 對 n 嚴格遞增（收入只會累積）", () => {
    const rng = makeRng(31337);
    for (let run = 0; run < RUNS; run += 1) {
      const spec = {
        startingGold: randRange(rng, 0, 500),
        baseIncome: randRange(rng, 10, 300),
        growth: randRange(rng, 1, 1.3),
      };
      let prev = cumulativeIncome(spec, 1);
      for (let n = 2; n <= 30; n += 1) {
        const current = cumulativeIncome(spec, n);
        assert.ok(current > prev, `run ${run} G(${n}) 未遞增`);
        prev = current;
      }
    }
  });

  test("P(n) 與 H 成正比、與 D 和 L 成反比", () => {
    const rng = makeRng(424242);
    for (let run = 0; run < RUNS; run += 1) {
      const hp = randRange(rng, 100, 20_000);
      const dps = randRange(rng, 10, 3000);
      const exposure = randRange(rng, 1, 40);
      const base = pressureRatio(hp, dps, exposure);
      assert.ok(Math.abs(pressureRatio(hp * 2, dps, exposure) - base * 2) < 1e-6);
      assert.ok(Math.abs(pressureRatio(hp, dps * 2, exposure) - base / 2) < 1e-6);
      assert.ok(Math.abs(pressureRatio(hp, dps, exposure * 2) - base / 2) < 1e-6);
    }
  });

  test("漏出比例落在 [0, 1)，且對 P 遞增", () => {
    const rng = makeRng(606);
    for (let run = 0; run < RUNS; run += 1) {
      const p = randRange(rng, 0.1, 8);
      const leak = leakFraction(p);
      assert.ok(leak >= 0 && leak < 1, `P=${p} 得到 ${leak}`);
      if (p > 1) assert.ok(leakFraction(p + 0.5) > leak);
    }
  });

  test("成長率相等時脫鉤偏移恆為 1", () => {
    const rng = makeRng(808);
    for (let run = 0; run < RUNS; run += 1) {
      const g = randRange(rng, 1.01, 1.4);
      const wave = 2 + Math.floor(rng() * 40);
      const value = decouplingDivergence({ hpGrowth: g, incomeGrowth: g, wave });
      assert.ok(Math.abs(value - 1) < 1e-9, `run ${run} 得到 ${value}`);
    }
  });

  test("貪心購買永不超支、DPS 隨預算單調不減", () => {
    const rng = makeRng(2468);
    for (let run = 0; run < RUNS; run += 1) {
      const gold = randRange(rng, 100, 20_000);
      const slots = 1 + Math.floor(rng() * 30);
      const result = greedyBuy({ gold, ladder: LADDER_TD, slots });
      assert.ok(result.spent <= gold + 1e-9, `run ${run} 超支`);
      assert.ok(result.goldLeft >= -1e-9, `run ${run} 剩餘為負`);
      assert.ok(result.dps >= 0);

      const richer = greedyBuy({ gold: gold * 1.5, ladder: LADDER_TD, slots });
      assert.ok(richer.dps >= result.dps - 1e-9, `run ${run} 錢變多但 DPS 下降`);

      const roomier = greedyBuy({ gold, ladder: LADDER_TD, slots: slots + 5 });
      assert.ok(roomier.dps >= result.dps - 1e-9, `run ${run} 塔位變多但 DPS 下降`);
    }
  });

  test("貪心購買的每個塔位都從第 0 階連續升級", () => {
    const rng = makeRng(1357);
    for (let run = 0; run < 50; run += 1) {
      const result = greedyBuy({
        gold: randRange(rng, 100, 15_000),
        ladder: LADDER_TD,
        slots: 1 + Math.floor(rng() * 20),
      });
      const perSlot = new Map<number, number[]>();
      for (const p of result.purchases) {
        const list = perSlot.get(p.slot) ?? [];
        list.push(p.tier);
        perSlot.set(p.slot, list);
      }
      for (const tiers of perSlot.values()) {
        tiers.forEach((tier, index) => assert.equal(tier, index));
      }
    }
  });
});

describe("經濟公式的結構性質", () => {
  test("d < 1 時總產出嚴格小於線性成長，且收斂到 base/(1−d)", () => {
    const rng = makeRng(97531);
    for (let run = 0; run < RUNS; run += 1) {
      const base = randRange(rng, 1, 50);
      const d = randRange(rng, 0.5, 0.99);
      const count = 2 + Math.floor(rng() * 30);
      const total = diminishingTotal({ base, d, count });
      assert.ok(total < base * count, `run ${run}：${total} 應小於 ${base * count}`);
      assert.ok(total < base / (1 - d) + 1e-9, `run ${run} 超過上界`);
    }
  });

  test("邊際產出逐座遞減", () => {
    const rng = makeRng(864);
    for (let run = 0; run < RUNS; run += 1) {
      const base = randRange(rng, 1, 50);
      const d = randRange(rng, 0.5, 0.99);
      for (let k = 1; k < 12; k += 1) {
        const now = marginalYield({ base, d, index: k });
        const next = marginalYield({ base, d, index: k + 1 });
        assert.ok(next < now, `run ${run} 第 ${k + 1} 座未遞減`);
      }
    }
  });

  test("runaway 倍率隨勝場數遞增，零優勢時恆為 1", () => {
    const rng = makeRng(159);
    for (let run = 0; run < RUNS; run += 1) {
      const edge = randRange(rng, 0.01, 0.3);
      const wins = 1 + Math.floor(rng() * 15);
      assert.ok(
        runawayMultiplier({ edgePerWin: edge, wins: wins + 1 }) >
          runawayMultiplier({ edgePerWin: edge, wins }),
      );
      assert.equal(runawayMultiplier({ edgePerWin: 0, wins }), 1);
    }
  });
});

describe("回合制公式的結構性質", () => {
  test("先手戰力恆不低於後手，且雙方戰力單調遞減", () => {
    const rng = makeRng(112233);
    for (let run = 0; run < RUNS; run += 1) {
      const L = randRange(rng, 0.02, 0.45);
      const trace = alphaStrikeTrace({ lethality: L, rounds: 10 });
      let prevFirst = 1;
      let prevSecond = 1;
      for (const row of trace) {
        // 含殲滅回合一起檢查：戰力不得回升、不得為負。
        assert.ok(row.first >= 0 && row.second >= 0, `L=${L} R${row.round} 出現負戰力`);
        assert.ok(row.first >= row.second - 1e-12, `L=${L} R${row.round} 先手落後`);
        assert.ok(row.first <= prevFirst + 1e-12, `L=${L} 先手戰力回升`);
        assert.ok(row.second <= prevSecond + 1e-12, `L=${L} 後手戰力回升`);
        prevFirst = row.first;
        prevSecond = row.second;
      }
    }
  });

  test("樣本量與 ε² 成反比", () => {
    const rng = makeRng(773);
    for (let run = 0; run < 100; run += 1) {
      const epsilon = randRange(rng, 0.002, 0.05);
      const n1 = requiredSampleSize({ epsilon });
      const n2 = requiredSampleSize({ epsilon: epsilon / 2 });
      assert.ok(Math.abs(n2 / n1 - 4) < 0.05, `ε=${epsilon} 比值 ${n2 / n1}`);
    }
  });

  test("p 偏離 0.5 時所需樣本量下降（0.5 是最壞情況）", () => {
    const worst = requiredSampleSize({ epsilon: 0.01, p: 0.5 });
    for (const p of [0.1, 0.25, 0.75, 0.9]) {
      assert.ok(requiredSampleSize({ epsilon: 0.01, p }) < worst, `p=${p}`);
    }
  });
});
