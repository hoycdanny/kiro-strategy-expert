import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  alphaStrikeExposure,
  alphaStrikeTrace,
  checkTurnStructure,
  firstPlayerAdvantage,
  lethalityVerdict,
  planCombinations,
  requiredSampleSize,
  roundsToDecisive,
} from "../../src/turn-structure.ts";

describe("alpha strike（turn-structure.md §1.1）", () => {
  test("L = 0.30 重現文件的逐回合中間值", () => {
    const trace = alphaStrikeTrace({ lethality: 0.3, rounds: 3 });
    const expected = [
      { first: 0.79, second: 0.7 },
      { first: 0.651, second: 0.463 },
      { first: 0.571, second: 0.268 },
    ];
    expected.forEach((exp, i) => {
      assert.ok(Math.abs(trace[i]!.first - exp.first) < 0.001, `R${i + 1} 先手 ${trace[i]!.first}`);
      assert.ok(Math.abs(trace[i]!.second - exp.second) < 0.001, `R${i + 1} 後手 ${trace[i]!.second}`);
    });
  });

  test("L = 0.10 重現文件的四回合比率", () => {
    const trace = alphaStrikeTrace({ lethality: 0.1, rounds: 4 });
    const expectedFirst = [0.91, 0.829, 0.756, 0.692];
    const expectedSecond = [0.9, 0.809, 0.726, 0.65];
    expectedFirst.forEach((value, i) => {
      assert.ok(Math.abs(trace[i]!.first - value) < 0.001, `R${i + 1} 先手 ${trace[i]!.first}`);
      assert.ok(
        Math.abs(trace[i]!.second - expectedSecond[i]!) < 0.001,
        `R${i + 1} 後手 ${trace[i]!.second}`,
      );
    });
  });

  test("先手方在任何回合都不落後（alpha strike 的方向性）", () => {
    for (const L of [0.05, 0.1, 0.2, 0.3, 0.45]) {
      for (const row of alphaStrikeTrace({ lethality: L, rounds: 8 })) {
        assert.ok(row.first >= row.second, `L=${L} R${row.round} 先手反而落後`);
      }
    }
  });

  test("殺傷率越高，發散越快", () => {
    const slow = alphaStrikeTrace({ lethality: 0.1, rounds: 5 });
    const fast = alphaStrikeTrace({ lethality: 0.3, rounds: 5 });
    for (let i = 0; i < 5; i += 1) {
      assert.ok(fast[i]!.ratio > slow[i]!.ratio, `第 ${i + 1} 回合的比率應隨 L 上升`);
    }
  });

  test("L = 0.30 在第 3 回合達到 2 倍優勢", () => {
    assert.equal(roundsToDecisive({ lethality: 0.3 }), 3);
  });

  test("L 很低時 50 回合內達不到 2 倍", () => {
    assert.equal(roundsToDecisive({ lethality: 0.02, maxRounds: 50 }), null);
  });

  test("後手被殲滅後追蹤即停止，先手戰力不會反向回升", () => {
    const trace = alphaStrikeTrace({ lethality: 0.3, rounds: 12 });
    const last = trace.at(-1)!;
    assert.equal(last.second, 0, "最後一列應是後手被殲滅");
    assert.equal(last.ratio, Number.POSITIVE_INFINITY);
    assert.ok(trace.length < 12, "殲滅後應提早結束，不要繼續產生無意義的回合");

    // 先手戰力必須全程單調不增——負的 second 曾經讓它回升過。
    for (let i = 1; i < trace.length; i += 1) {
      assert.ok(
        trace[i]!.first <= trace[i - 1]!.first + 1e-12,
        `第 ${i + 1} 回合先手戰力由 ${trace[i - 1]!.first} 回升到 ${trace[i]!.first}`,
      );
    }
  });

  test("極高殺傷率下兩個回合內結束（L < 1 時第一回合殺不完）", () => {
    // L = 0.99 的第一回合只把後手打到 0.01，要到第二回合才歸零。
    // 這是模型的性質：L < 1 時先手的單回合齊射無法殲滅對手。
    const trace = alphaStrikeTrace({ lethality: 0.99, rounds: 5 });
    assert.equal(trace.length, 2);
    assert.ok(Math.abs(trace[0]!.second - 0.01) < 1e-12);
    assert.equal(trace[1]!.second, 0);
  });

  test("L 必須落在 (0, 1)", () => {
    assert.throws(() => alphaStrikeTrace({ lethality: 0, rounds: 3 }), RangeError);
    assert.throws(() => alphaStrikeTrace({ lethality: 1, rounds: 3 }), RangeError);
  });

  test("判準：≤0.15 可接受、>0.25 決定勝負", () => {
    assert.equal(lethalityVerdict(0.1), "acceptable");
    assert.equal(lethalityVerdict(0.15), "acceptable");
    assert.equal(lethalityVerdict(0.2), "marginal");
    assert.equal(lethalityVerdict(0.3), "decisive");
  });
});

describe("結構與軍隊規模（turn-structure.md §1.3）", () => {
  test("IGOUGO 的先手打擊量隨軍隊規模成長，交替啟動不會", () => {
    assert.equal(alphaStrikeExposure({ structure: "igougo", armySize: 30 }), 30);
    assert.equal(
      alphaStrikeExposure({ structure: "alternate-activation", armySize: 30, unitsPerActivation: 2 }),
      2,
    );
  });
});

describe("決策廣度（turn-structure.md §2.1）", () => {
  test("4^6 = 4,096；4^12 ≈ 1,680 萬", () => {
    assert.equal(planCombinations({ units: 6, actionsPerUnit: 4 }), 4096);
    assert.equal(planCombinations({ units: 12, actionsPerUnit: 4 }), 16_777_216);
  });
});

describe("先後手量測（turn-structure.md §3）", () => {
  test("樣本量：ε=0.01 需 9,604 局；ε=0.005 需 38,416 局", () => {
    assert.equal(requiredSampleSize({ epsilon: 0.01 }), 9604);
    assert.equal(requiredSampleSize({ epsilon: 0.005 }), 38416);
  });

  test("精度加倍要付四倍成本（√n 的必然結果）", () => {
    const coarse = requiredSampleSize({ epsilon: 0.02 });
    const fine = requiredSampleSize({ epsilon: 0.01 });
    assert.ok(Math.abs(fine / coarse - 4) < 0.01, `比值 ${fine / coarse}`);
  });

  test("Δ 與 95% 信賴區間", () => {
    const r = firstPlayerAdvantage({ firstPlayerWins: 5200, games: 10_000 });
    assert.ok(Math.abs(r.delta - 0.02) < 1e-9);
    assert.ok(r.ci95 > 0 && r.ci95 < 0.02);
    assert.equal(r.significant, true);
    assert.equal(r.verdict, "competitive-ok");
  });

  test("走廊判讀：≤2% 競技可接受、>5% 需結構性補償", () => {
    assert.equal(firstPlayerAdvantage({ firstPlayerWins: 5100, games: 10_000 }).verdict, "competitive-ok");
    assert.equal(firstPlayerAdvantage({ firstPlayerWins: 5400, games: 10_000 }).verdict, "casual-ok");
    assert.equal(
      firstPlayerAdvantage({ firstPlayerWins: 5800, games: 10_000 }).verdict,
      "needs-structural-compensation",
    );
  });

  test("樣本不足時 significant 為 false（不可下結論）", () => {
    const r = firstPlayerAdvantage({ firstPlayerWins: 52, games: 100 });
    assert.equal(r.significant, false);
  });

  test("games 為零時報錯", () => {
    assert.throws(() => firstPlayerAdvantage({ firstPlayerWins: 0, games: 0 }), RangeError);
  });
});

describe("整合檢查", () => {
  test("IGOUGO + 高殺傷率 → error，並指出該改用交替啟動", () => {
    const result = checkTurnStructure({ structure: "igougo", lethality: 0.3 });
    const found = result.findings.find((f) => f.code === "ALPHA_STRIKE_DECISIVE");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /交替啟動/);
  });

  test("IGOUGO + AP 無上限進位 → error", () => {
    const result = checkTurnStructure({
      structure: "igougo",
      lethality: 0.1,
      apCarryover: "unlimited",
    });
    assert.ok(result.findings.some((f) => f.code === "AP_CARRYOVER_WITH_IGOUGO"));
  });

  test("主動權決定行動次數 → error", () => {
    const result = checkTurnStructure({
      structure: "initiative",
      lethality: 0.1,
      initiativeAffectsFrequency: true,
    });
    assert.ok(result.findings.some((f) => f.code === "INITIATIVE_AFFECTS_FREQUENCY"));
  });

  test("隨機 AP → 警示違反可歸因原則", () => {
    const result = checkTurnStructure({ structure: "igougo", lethality: 0.1, randomAp: true });
    const found = result.findings.find((f) => f.code === "RANDOM_AP");
    assert.match(found!.message, /可歸因/);
  });

  test("未提供實測數據時提醒先量測再補償，並算出所需局數", () => {
    const result = checkTurnStructure({ structure: "igougo", lethality: 0.1 });
    const found = result.findings.find((f) => f.code === "NOT_MEASURED");
    assert.match(found!.message, /9604/);
  });

  test("Δ 大時同時提醒檢查 L，因為兩者修法不同", () => {
    const result = checkTurnStructure({
      structure: "igougo",
      lethality: 0.3,
      measured: { firstPlayerWins: 5800, games: 10_000 },
    });
    const found = result.findings.find((f) => f.code === "FIRST_PLAYER_ADVANTAGE");
    assert.match(found!.message, /alpha strike/);
  });

  test("大軍隊規模的 IGOUGO 提醒在最大規模下量測", () => {
    const result = checkTurnStructure({ structure: "igougo", lethality: 0.1, armySize: 30 });
    assert.ok(result.findings.some((f) => f.code === "IGOUGO_SCALES_WITH_ARMY"));
  });
});
