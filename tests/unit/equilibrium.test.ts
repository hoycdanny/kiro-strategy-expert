import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  checkSupport,
  detectThreeCycle,
  equilibriumFromUnits,
  logPayoff,
  solveEquilibrium,
  solveThreeCycle,
  strategyUtilities,
} from "../../src/equilibrium.ts";
import { buildMatrix, type UnitStat } from "../../src/counter-matrix.ts";
import { supportFloor } from "../../src/types.ts";
import { UNITS_IJSCA } from "../fixtures.ts";

/** `unit-counters.md` §4.1 排除死單位弓兵後的 I/S/C 循環。 */
const CYCLE_UNITS = UNITS_IJSCA.filter((u) => u.id !== "A");

describe("對數收益（unit-counters.md §4.1）", () => {
  test("取 ln 後矩陣變成反對稱，對角線為 0", () => {
    const m = buildMatrix(UNITS_IJSCA, { budget: 600 });
    const u = logPayoff(m.E);
    for (let i = 0; i < u.length; i += 1) {
      assert.equal(u[i]![i], 0);
      for (let j = i + 1; j < u.length; j += 1) {
        assert.ok(
          Math.abs(u[i]![j]! + u[j]![i]!) < 1e-12,
          `u(${i},${j}) 與 u(${j},${i}) 不反對稱`,
        );
      }
    }
  });
});

describe("三單位封閉解（unit-counters.md §4.1）", () => {
  test("p = (b, c, a) / (a + b + c)", () => {
    const p = solveThreeCycle(0.4055, 0.4292, 0.0816);
    const sum = 0.4055 + 0.4292 + 0.0816;
    assert.ok(Math.abs(p[0]! - 0.4292 / sum) < 1e-12);
    assert.ok(Math.abs(p[1]! - 0.0816 / sum) < 1e-12);
    assert.ok(Math.abs(p[2]! - 0.4055 / sum) < 1e-12);
  });

  test("重現文件的 46.8% / 8.9% / 44.3%", () => {
    const result = equilibriumFromUnits(CYCLE_UNITS, { budget: 600, iterations: 50_000 });
    const cf = result.closedForm;
    assert.ok(cf, "應偵測到三單位循環並給出封閉解");
    assert.ok(Math.abs(cf[0]! - 0.468) < 0.001, `p_I = ${cf[0]}`);
    assert.ok(Math.abs(cf[1]! - 0.089) < 0.001, `p_S = ${cf[1]}`);
    assert.ok(Math.abs(cf[2]! - 0.443) < 0.001, `p_C = ${cf[2]}`);
  });

  test("封閉解讓三個策略的收益都為 0（均衡的定義）", () => {
    const m = buildMatrix(CYCLE_UNITS, { budget: 600 });
    const u = logPayoff(m.E);
    const cf = equilibriumFromUnits(CYCLE_UNITS, { budget: 600, iterations: 1000 }).closedForm!;
    for (const value of strategyUtilities(u, cf)) {
      assert.ok(Math.abs(value) < 1e-9, `策略收益應為 0，實得 ${value}`);
    }
  });

  test("強度總和非正時報錯，而不是回傳無意義的機率", () => {
    assert.throws(() => solveThreeCycle(0, 0, 0), RangeError);
    assert.throws(() => solveThreeCycle(-0.5, 0.1, 0.1), RangeError);
  });

  test("偵測循環方向：反向循環也能解", () => {
    const forward = detectThreeCycle([
      [Number.NaN, 1.5, 0.8],
      [0.667, Number.NaN, 1.4],
      [1.25, 0.714, Number.NaN],
    ]);
    assert.deepEqual(forward?.order, [0, 1, 2]);

    const backward = detectThreeCycle([
      [Number.NaN, 0.667, 1.25],
      [1.5, Number.NaN, 0.714],
      [0.8, 1.4, Number.NaN],
    ]);
    assert.deepEqual(backward?.order, [0, 2, 1]);
  });

  test("沒有循環時回傳 null", () => {
    assert.equal(
      detectThreeCycle([
        [Number.NaN, 1.5, 1.4],
        [0.667, Number.NaN, 1.2],
        [0.714, 0.833, Number.NaN],
      ]),
      null,
    );
  });
});

describe("一般 N 的數值解", () => {
  test("regret matching 收斂到與封閉解相同的均衡", () => {
    const result = equilibriumFromUnits(CYCLE_UNITS, { budget: 600, iterations: 200_000 });
    for (let i = 0; i < 3; i += 1) {
      assert.ok(
        Math.abs(result.probabilities[i]! - result.closedForm![i]!) < 0.01,
        `策略 ${i} 數值解 ${result.probabilities[i]} 與封閉解 ${result.closedForm![i]} 差距過大`,
      );
    }
  });

  test("機率非負且總和為 1", () => {
    const m = buildMatrix(UNITS_IJSCA, { budget: 600 });
    const p = solveEquilibrium(logPayoff(m.E), { iterations: 20_000 });
    const sum = p.reduce((s, v) => s + v, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `總和 ${sum}`);
    for (const value of p) assert.ok(value >= 0, `機率不可為負：${value}`);
  });

  test("策略少於 2 個時報錯", () => {
    assert.throws(() => solveEquilibrium([[0]]), RangeError);
  });
});

describe("support 檢查（unit-counters.md §4.2）", () => {
  test("support 下界為 1/(2N)", () => {
    assert.equal(supportFloor(3), 1 / 6);
    assert.equal(supportFloor(4), 1 / 8);
  });

  test("長槍的 8.9% 低於 N=3 的門檻 16.7%，被判為裝飾單位", () => {
    const result = checkSupport(CYCLE_UNITS, { budget: 600, iterations: 100_000 });
    const decorative = result.findings.filter((f) => f.code === "DECORATIVE_UNIT");
    assert.equal(decorative.length, 1, "應只有長槍不合格");
    assert.match(decorative[0]!.subject, /^S/);
    assert.equal(decorative[0]!.severity, "error");
  });

  test("附上封閉解覆核的 info，讓使用者能判斷 iterations 是否足夠", () => {
    const result = checkSupport(CYCLE_UNITS, { budget: 600, iterations: 50_000 });
    assert.ok(result.findings.some((f) => f.code === "EQUILIBRIUM_CROSSCHECK"));
  });

  test("單位池過大時警示門檻失去篩選力", () => {
    const many: UnitStat[] = Array.from({ length: 10 }, (_unused, i) => ({
      id: `U${i}`,
      cost: 50 + i * 5,
      hp: 100 + i * 10,
      dps: 10 + i,
    }));
    const result = checkSupport(many, { budget: 900, iterations: 5000 });
    assert.ok(result.findings.some((f) => f.code === "SUPPORT_POOL_TOO_WIDE"));
  });
});
