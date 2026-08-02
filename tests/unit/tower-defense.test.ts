import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  availableDps,
  checkWaveCurve,
  corridorFor,
  cumulativeIncome,
  decouplingDivergence,
  effectiveIncomeGrowth,
  geometricStartingGold,
  leakFraction,
  longestMonotoneRun,
  pressureRatio,
  scanWaves,
  targetWaveHp,
  type WaveSpec,
} from "../../src/wave-curve.ts";
import {
  checkTowerDominance,
  checkTowerPortfolio,
  greedyBuy,
  perWaveDps,
  saturationWave,
  stepEta,
} from "../../src/tower-portfolio.ts";
import { INCOME_TD, LADDER_TD, WAVE_PARAMS } from "../fixtures.ts";

describe("累積收入 G(n)（tower-defense.md §3.2）", () => {
  test("等比求和封閉形式重現文件表格", () => {
    const cases: [number, number][] = [
      [1, 200],
      [5, 664.1],
      [10, 1557.9],
      [15, 2997.5],
      [20, 5315.9],
    ];
    for (const [wave, expected] of cases) {
      const actual = cumulativeIncome(INCOME_TD, wave);
      assert.ok(Math.abs(actual - expected) < 0.1, `G(${wave}) = ${actual}，文件為 ${expected}`);
    }
  });

  test("growth = 1 退化成線性，不會除以零", () => {
    const flat = { startingGold: 100, baseIncome: 50, growth: 1 };
    assert.equal(cumulativeIncome(flat, 1), 100);
    assert.equal(cumulativeIncome(flat, 5), 300);
  });

  test("wave 必須為正", () => {
    assert.throws(() => cumulativeIncome(INCOME_TD, 0), RangeError);
  });
});

describe("H(n) 是 G(n) 的等比放大（tower-defense.md §2.1）", () => {
  test("H(n) = 2.7 × G(n)，即驗算捷徑", () => {
    const factor = WAVE_PARAMS.pTarget * WAVE_PARAMS.eta * WAVE_PARAMS.coverage * WAVE_PARAMS.exposure;
    assert.ok(Math.abs(factor - 2.7) < 1e-12, `係數應為 2.7，實得 ${factor}`);

    for (const wave of [1, 5, 10, 15, 20]) {
      const gold = cumulativeIncome(INCOME_TD, wave);
      const hp = targetWaveHp({
        gold,
        eta: WAVE_PARAMS.eta,
        coverage: WAVE_PARAMS.coverage,
        exposure: WAVE_PARAMS.exposure,
        pTarget: WAVE_PARAMS.pTarget,
      });
      assert.ok(Math.abs(hp - 2.7 * gold) < 1e-9, `H(${wave}) 與 2.7×G(${wave}) 不符`);
    }
  });

  test("D(20) 與 H(20) 符合文件", () => {
    const gold = cumulativeIncome(INCOME_TD, 20);
    const dps = availableDps(gold, WAVE_PARAMS.eta, WAVE_PARAMS.coverage);
    assert.ok(Math.abs(dps - 1594.8) < 0.1, `D(20) = ${dps}`);
    const hp = targetWaveHp({ ...WAVE_PARAMS, gold });
    assert.ok(Math.abs(hp - 14353) < 1, `H(20) = ${hp}`);
  });

  test("理想耦合曲線的 P(n) 恆等於 pTarget", () => {
    const spec: WaveSpec = { waves: 20, income: INCOME_TD, ...WAVE_PARAMS };
    for (const row of scanWaves(spec)) {
      assert.ok(
        Math.abs(row.pressure - WAVE_PARAMS.pTarget) < 1e-9,
        `第 ${row.wave} 波 P = ${row.pressure}`,
      );
      assert.equal(row.inCorridor, true);
    }
  });
});

describe("壓力比與漏怪（tower-defense.md §1.1、§1.2）", () => {
  test("P = H / (D × L)", () => {
    assert.ok(Math.abs(pressureRatio(1200, 100, 12) - 1) < 1e-12);
    assert.ok(Math.abs(pressureRatio(600, 100, 12) - 0.5) < 1e-12);
  });

  test("漏出比例 ≈ 1 − 1/P，P ≤ 1 時為 0", () => {
    assert.equal(leakFraction(0.75), 0);
    assert.equal(leakFraction(1), 0);
    assert.ok(Math.abs(leakFraction(1.25) - 0.2) < 1e-12);
    assert.ok(Math.abs(leakFraction(2) - 0.5) < 1e-12);
  });

  test("走廊值符合文件", () => {
    assert.deepEqual(corridorFor("normal"), { min: 0.6, max: 0.85 });
    assert.deepEqual(corridorFor("hard"), { min: 0.85, max: 0.95 });
    assert.deepEqual(corridorFor("boss"), { min: 0.9, max: 1.0 });
  });
});

describe("累積金錢的等效成長率（tower-defense.md §2.2 的 g）", () => {
  test("每波收入成長 1.10，但 G₀=200 時累積金錢的等效成長率是 1.188", () => {
    const g = effectiveIncomeGrowth(INCOME_TD, 20);
    assert.ok(Math.abs(g - 1.1884) < 0.001, `實得 ${g}`);
    assert.ok(g > INCOME_TD.growth, "G₀ 偏小時累積金錢成長得比每波收入快");
  });

  test("G₀ = I₁/(g−1) 時 G(n) 成為純等比，等效成長率等於 growth", () => {
    const g0 = geometricStartingGold({ baseIncome: 100, growth: 1.1 });
    assert.ok(Math.abs(g0 - 1000) < 1e-9, `G₀ 應為 1000，實得 ${g0}`);

    const geometric = { startingGold: g0, baseIncome: 100, growth: 1.1 };
    assert.ok(Math.abs(effectiveIncomeGrowth(geometric, 20) - 1.1) < 1e-9);
    // 逐波驗算：G(n) 應恰為 G(1) × 1.1^(n-1)
    for (const n of [2, 5, 10, 20]) {
      const expected = cumulativeIncome(geometric, 1) * 1.1 ** (n - 1);
      assert.ok(Math.abs(cumulativeIncome(geometric, n) - expected) < 1e-6, `G(${n})`);
    }
  });

  test("用等效成長率代入 (h/g)^(n-1) 才會等於實際的 P(20)/P(1)", () => {
    const hp = Array.from({ length: 20 }, (_unused, i) => 540 * 1.25 ** i);
    const result = checkWaveCurve({ waves: 20, income: INCOME_TD, ...WAVE_PARAMS, hp });
    const actualRatio = result.metrics.P_ratio_last_over_first!;

    const withEffective = decouplingDivergence({
      hpGrowth: 1.25,
      incomeGrowth: effectiveIncomeGrowth(INCOME_TD, 20),
      wave: 20,
    });
    assert.ok(
      Math.abs(withEffective - actualRatio) < 0.01,
      `等效成長率算出 ${withEffective}，實際 ${actualRatio}`,
    );

    // 用每波收入成長率會嚴重高估（11.3 對 2.61）
    const withPerWave = decouplingDivergence({ hpGrowth: 1.25, incomeGrowth: 1.1, wave: 20 });
    assert.ok(withPerWave > actualRatio * 4, `每波成長率算出 ${withPerWave} 應遠大於實際`);
  });

  test("growth ≤ 1 時沒有純等比的起始金錢", () => {
    assert.equal(
      geometricStartingGold({ baseIncome: 100, growth: 1 }),
      Number.POSITIVE_INFINITY,
    );
  });

  test("wave ≤ 1 時等效成長率為 1", () => {
    assert.equal(effectiveIncomeGrowth(INCOME_TD, 1), 1);
  });
});

describe("脫鉤偏移（tower-defense.md §2.2）", () => {
  test("HP 成長 1.25 對收入 1.10：第 20 波約 11.3 倍", () => {
    const value = decouplingDivergence({ hpGrowth: 1.25, incomeGrowth: 1.1, wave: 20 });
    assert.ok(Math.abs(value - 11.3) < 0.1, `實得 ${value}`);
  });

  test("HP 成長 1.05 對收入 1.10：第 20 波只有 41%", () => {
    const value = decouplingDivergence({ hpGrowth: 1.05, incomeGrowth: 1.1, wave: 20 });
    assert.ok(Math.abs(value - 0.41) < 0.01, `實得 ${value}`);
  });

  test("成長率相同時第一波與最後一波的壓力比不變", () => {
    assert.equal(decouplingDivergence({ hpGrowth: 1.1, incomeGrowth: 1.1, wave: 30 }), 1);
  });
});

describe("曲線形狀檢查（tower-defense.md §1.3）", () => {
  test("最長單調區段計算正確", () => {
    assert.equal(longestMonotoneRun([1, 2, 3, 2, 3], "rising"), 3);
    assert.equal(longestMonotoneRun([5, 4, 3, 4, 3], "falling"), 3);
    assert.equal(longestMonotoneRun([1, 1, 1], "rising"), 1);
  });

  test("HP 成長率高於收入 → 抓出單調上升且回報漏怪", () => {
    const hp = Array.from({ length: 20 }, (_unused, i) => 540 * 1.25 ** i);
    const result = checkWaveCurve({ waves: 20, income: INCOME_TD, ...WAVE_PARAMS, hp });
    const codes = result.findings.map((f) => f.code);
    assert.ok(codes.includes("CURVE_MONOTONE_RISING"));
    assert.ok(codes.includes("WAVE_LEAKS"));
  });

  test("HP 成長率低於收入 → 抓出單調下降", () => {
    const hp = Array.from({ length: 20 }, (_unused, i) => 540 * 1.05 ** i);
    const result = checkWaveCurve({ waves: 20, income: INCOME_TD, ...WAVE_PARAMS, hp });
    assert.ok(result.findings.some((f) => f.code === "CURVE_MONOTONE_FALLING"));
  });

  test("有 Boss 波但未代入 D_single 時提出警示", () => {
    const kinds = Array.from({ length: 20 }, (_unused, i) =>
      i === 19 ? ("boss" as const) : ("normal" as const),
    );
    const result = checkWaveCurve({ waves: 20, income: INCOME_TD, ...WAVE_PARAMS, kinds });
    assert.ok(result.findings.some((f) => f.code === "BOSS_NEEDS_SINGLE_TARGET_DPS"));
  });

  test("假設清單會說明 η 是定值還是外部代入", () => {
    const constant = checkWaveCurve({ waves: 10, income: INCOME_TD, ...WAVE_PARAMS });
    assert.ok(constant.assumptions.some((a) => a.includes("η 為定值")));

    const overridden = checkWaveCurve({
      waves: 10,
      income: INCOME_TD,
      ...WAVE_PARAMS,
      dpsOverride: new Array(10).fill(500),
    });
    assert.ok(overridden.assumptions.some((a) => a.includes("外部代入")));
  });
});

describe("貪心購買與塔位飽和（tower-defense.md §4）", () => {
  test("階梯 η 由文件推出：0.5 / 0.4 / 0.36 / 0.325", () => {
    const etas = LADDER_TD.map(stepEta);
    const expected = [0.5, 0.4, 0.36, 0.325];
    etas.forEach((eta, i) => {
      assert.ok(Math.abs(eta - expected[i]!) < 1e-9, `第 ${i} 階 η = ${eta}`);
    });
  });

  test("G(20) 的貪心購買重現 12 基礎 + 12 升級1 + 9 升級2 = 2130 DPS", () => {
    const gold = cumulativeIncome(INCOME_TD, 20);
    const result = greedyBuy({ gold, ladder: LADDER_TD, slots: WAVE_PARAMS.slots });
    assert.deepEqual(result.tierCounts, [12, 12, 9, 0]);
    assert.ok(Math.abs(result.dps - 2130) < 1e-9, `DPS = ${result.dps}`);
    assert.ok(Math.abs(result.spent - 5250) < 1e-9, `花費 = ${result.spent}`);
    assert.ok(result.goldLeft >= 0 && result.goldLeft < 250);
  });

  test("實際 DPS 只有恆定 η 估計的 80.1%", () => {
    const gold = cumulativeIncome(INCOME_TD, 20);
    const result = greedyBuy({ gold, ladder: LADDER_TD, slots: WAVE_PARAMS.slots });
    const ratio = result.dps / (gold * WAVE_PARAMS.eta);
    assert.ok(Math.abs(ratio - 0.801) < 0.001, `比值 ${ratio}`);
  });

  test("代入實際 DPS 後 P(20) 從 0.75 升到 0.94", () => {
    const gold = cumulativeIncome(INCOME_TD, 20);
    const hp = targetWaveHp({ ...WAVE_PARAMS, gold });
    const result = greedyBuy({ gold, ladder: LADDER_TD, slots: WAVE_PARAMS.slots });
    const p = pressureRatio(hp, result.dps * WAVE_PARAMS.coverage, WAVE_PARAMS.exposure);
    assert.ok(Math.abs(p - 0.936) < 0.005, `P(20) = ${p}`);
  });

  test("塔位在第 9 波飽和（G(8) < 1200 ≤ G(9)）", () => {
    assert.ok(cumulativeIncome(INCOME_TD, 8) < 1200);
    assert.ok(cumulativeIncome(INCOME_TD, 9) >= 1200);
    assert.equal(
      saturationWave({ slots: 12, baseCost: 100, income: INCOME_TD, maxWaves: 30 }),
      9,
    );
  });

  test("永不飽和時回傳 null", () => {
    assert.equal(
      saturationWave({ slots: 500, baseCost: 100, income: INCOME_TD, maxWaves: 10 }),
      null,
    );
  });

  test("升級 η 全低於新建時抓出升級陷阱", () => {
    const result = checkTowerPortfolio({
      ladder: LADDER_TD,
      slots: WAVE_PARAMS.slots,
      income: INCOME_TD,
      waves: 20,
      coverage: WAVE_PARAMS.coverage,
      assumedEta: WAVE_PARAMS.eta,
    });
    const codes = result.findings.map((f) => f.code);
    assert.ok(codes.includes("UPGRADE_TRAP"));
    assert.ok(codes.includes("SLOT_SATURATION"));
    assert.ok(codes.includes("HIDDEN_DIFFICULTY_WALL"));
  });

  test("§4.3 的修法（升級 η ≥ 新建）消除升級陷阱與難度牆", () => {
    const fixed = [
      { label: "基礎塔", cost: 100, dpsGain: 50 },
      { label: "升級 1", cost: 100, dpsGain: 55 },
      { label: "升級 2", cost: 100, dpsGain: 52 },
      { label: "升級 3", cost: 100, dpsGain: 51 },
    ];
    const result = checkTowerPortfolio({
      ladder: fixed,
      slots: WAVE_PARAMS.slots,
      income: INCOME_TD,
      waves: 20,
      coverage: WAVE_PARAMS.coverage,
      assumedEta: 0.5,
    });
    const codes = result.findings.map((f) => f.code);
    assert.equal(codes.includes("UPGRADE_TRAP"), false);
    assert.equal(codes.includes("HIDDEN_DIFFICULTY_WALL"), false);
  });

  test("貪心購買不超支、遵守塔位上限與階梯前置", () => {
    const result = greedyBuy({ gold: 4000, ladder: LADDER_TD, slots: 5 });
    assert.ok(result.spent <= 4000);
    const perSlot = new Map<number, number[]>();
    for (const p of result.purchases) {
      const list = perSlot.get(p.slot) ?? [];
      list.push(p.tier);
      perSlot.set(p.slot, list);
    }
    assert.ok(perSlot.size <= 5, "使用的塔位數不可超過上限");
    for (const [slot, tiers] of perSlot) {
      tiers.forEach((tier, index) => {
        assert.equal(tier, index, `塔位 ${slot} 的購買順序必須從第 0 階連續遞增`);
      });
    }
  });

  test("perWaveDps 逐波遞增且可直接餵給 wave-curve 的 dpsOverride", () => {
    const dps = perWaveDps({
      waves: 20,
      income: INCOME_TD,
      ladder: LADDER_TD,
      slots: WAVE_PARAMS.slots,
      coverage: WAVE_PARAMS.coverage,
    });
    assert.equal(dps.length, 20);
    for (let i = 1; i < dps.length; i += 1) {
      assert.ok(dps[i]! >= dps[i - 1]!, `第 ${i + 1} 波的可達 DPS 不應下降`);
    }
    const result = checkWaveCurve({
      waves: 20,
      income: INCOME_TD,
      ...WAVE_PARAMS,
      dpsOverride: dps,
    });
    assert.ok(result.metrics["P_max"]! > WAVE_PARAMS.pTarget, "代入實際 DPS 後難度應高於設計意圖");
  });

  test("ladder 為空時報錯", () => {
    assert.throws(() => greedyBuy({ gold: 100, ladder: [], slots: 3 }), RangeError);
  });
});

describe("逐波塔效率排名（tower-defense.md §7）", () => {
  test("在所有波次都排第一的塔被判為無敵解", () => {
    const result = checkTowerDominance([
      { id: "always-best", cost: 100, damagePerWave: [500, 500, 500] },
      { id: "mid", cost: 100, damagePerWave: [200, 200, 200] },
      { id: "worst", cost: 100, damagePerWave: [50, 50, 50] },
    ]);
    const codes = result.findings.map((f) => f.code);
    assert.ok(codes.includes("DOMINANT_TOWER"));
    assert.ok(codes.includes("NEVER_BUILT_TOWER"));
  });

  test("波次組成多樣時沒有無敵解", () => {
    const result = checkTowerDominance([
      { id: "aoe", cost: 100, damagePerWave: [600, 100, 600] },
      { id: "single", cost: 100, damagePerWave: [100, 600, 100] },
    ]);
    assert.equal(result.findings.length, 0);
  });

  test("波次長度不一致或塔太少時報錯", () => {
    assert.throws(
      () =>
        checkTowerDominance([
          { id: "a", cost: 100, damagePerWave: [1, 2] },
          { id: "b", cost: 100, damagePerWave: [1] },
        ]),
      RangeError,
    );
    assert.throws(
      () => checkTowerDominance([{ id: "a", cost: 100, damagePerWave: [1] }]),
      RangeError,
    );
  });
});
