import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  buildMatrix,
  buildSquad,
  checkMatrix,
  exchangeRate,
  formatMatrix,
  reciprocityError,
  timeToKill,
  type UnitStat,
} from "../../src/counter-matrix.ts";
import { displayWidth } from "../../src/report.ts";
import { UNITS_IJSCA } from "../fixtures.ts";

const byId = (id: string): UnitStat => {
  const found = UNITS_IJSCA.find((u) => u.id === id);
  if (!found) throw new Error(`fixture 缺少單位 ${id}`);
  return found;
};

describe("等資源部隊規模（unit-counters.md §2）", () => {
  test("預算 600 的部隊規模與總 HP 符合文件", () => {
    const cases: [string, number, number][] = [
      ["I", 12, 1200],
      ["S", 10, 1200],
      ["C", 5, 1250],
      ["A", 8, 560],
    ];
    for (const [id, count, totalHp] of cases) {
      const squad = buildSquad(byId(id), 600);
      assert.equal(squad.count, count, `${id} 數量`);
      assert.equal(squad.totalHp, totalHp, `${id} 總 HP`);
    }
  });

  test("dpsVs 覆寫套用於指定目標，其他目標用基礎 DPS", () => {
    const spear = buildSquad(byId("S"), 600);
    assert.equal(spear.dpsAgainst("C"), 200, "長槍對騎兵");
    assert.equal(spear.dpsAgainst("I"), 80, "長槍對步兵");
  });

  test("預算買不到一隻時明確報錯", () => {
    assert.throws(() => buildSquad(byId("C"), 100), RangeError);
  });
});

describe("殺敵時間與交換率（unit-counters.md §1.1）", () => {
  test("T(X→Y) 與文件的十二個值一致", () => {
    const expected: [string, string, number][] = [
      ["I", "S", 10.0],
      ["S", "I", 15.0],
      ["I", "C", 10.42],
      ["C", "I", 9.6],
      ["I", "A", 4.67],
      ["A", "I", 10.71],
      ["S", "C", 6.25],
      ["C", "S", 9.6],
      ["S", "A", 7.0],
      ["A", "S", 10.71],
      ["C", "A", 4.48],
      ["A", "C", 11.16],
    ];
    for (const [attacker, defender, value] of expected) {
      const actual = timeToKill(byId(attacker), byId(defender), 600);
      assert.ok(
        Math.abs(actual - value) < 0.005,
        `T(${attacker}→${defender}) = ${actual}，文件為 ${value}`,
      );
    }
  });

  test("E(A,B) = T(B→A) / T(A→B)", () => {
    const e = exchangeRate(byId("I"), byId("S"), 600);
    const expected = timeToKill(byId("S"), byId("I"), 600) / timeToKill(byId("I"), byId("S"), 600);
    assert.equal(e, expected);
    assert.ok(Math.abs(e - 1.5) < 1e-12, `E(I,S) 應為 1.5，實得 ${e}`);
  });

  test("反倒數性質由公式保證，誤差在浮點精度內", () => {
    const m = buildMatrix(UNITS_IJSCA, { budget: 600 });
    assert.ok(reciprocityError(m) < 1e-12, `反倒數偏差 ${reciprocityError(m)}`);
  });
});

describe("矩陣結構", () => {
  test("對角線為 NaN，row_min/row_max 忽略對角線", () => {
    const m = buildMatrix(UNITS_IJSCA, { budget: 600 });
    for (let i = 0; i < m.ids.length; i += 1) {
      assert.ok(Number.isNaN(m.E[i]![i]!), `對角線 [${i}][${i}] 應為 NaN`);
      assert.ok(Number.isFinite(m.rowMin[i]!));
      assert.ok(Number.isFinite(m.rowMax[i]!));
      assert.ok(m.rowMin[i]! <= m.rowMax[i]!);
    }
  });

  test("row_min 與 row_max 符合文件表格", () => {
    const m = buildMatrix(UNITS_IJSCA, { budget: 600 });
    const expect = (id: string, min: number, max: number): void => {
      const i = m.ids.indexOf(id);
      assert.ok(Math.abs(m.rowMin[i]! - min) < 0.005, `row_min(${id}) = ${m.rowMin[i]}`);
      assert.ok(Math.abs(m.rowMax[i]! - max) < 0.005, `row_max(${id}) = ${m.rowMax[i]}`);
    };
    expect("I", 0.92, 2.3);
    expect("S", 0.67, 1.54);
    expect("C", 0.65, 2.49);
    expect("A", 0.4, 0.65);
  });

  test("單位少於 2 個或 id 重複時報錯", () => {
    assert.throws(() => buildMatrix([byId("I")]), RangeError);
    assert.throws(() => buildMatrix([byId("I"), byId("I")]), RangeError);
  });

  test("等寬輸出每行的顯示寬度一致（矩陣必須對齊才能讀 row_min）", () => {
    const m = buildMatrix(UNITS_IJSCA, { budget: 600 });
    const lines = formatMatrix(m).split("\n");
    assert.equal(lines.length, m.ids.length + 1);
    // 用顯示寬度而非 UTF-16 長度：全寬字元佔 1 個 code unit 但 2 個顯示欄位。
    const widths = new Set(lines.map((l) => displayWidth(l)));
    assert.equal(widths.size, 1, `各行顯示寬度不一致：${[...widths].join(",")}`);
  });
});

describe("三個失衡判準（unit-counters.md §3）", () => {
  const codes = (units: UnitStat[]): string[] =>
    checkMatrix(units, { budget: 600 }).findings.map((f) => f.code);

  test("文件範例：步兵無天敵、弓兵是死單位", () => {
    const found = checkMatrix(UNITS_IJSCA, { budget: 600 });
    const noPredator = found.findings.filter((f) => f.code === "NO_PREDATOR");
    const dead = found.findings.filter((f) => f.code === "DEAD_UNIT");

    assert.equal(noPredator.length, 1, "應只有步兵沒有天敵");
    assert.match(noPredator[0]!.subject, /^I/);
    assert.equal(dead.length, 1, "應只有弓兵是死單位");
    assert.match(dead[0]!.subject, /^A/);
    assert.equal(found.findings.some((f) => f.code === "DOMINANT_UNIT"), false);
  });

  test("無敵解會被抓出來（row_min ≥ 0.95）", () => {
    const overpowered: UnitStat[] = [
      { id: "X", cost: 50, hp: 400, dps: 40 },
      { id: "Y", cost: 50, hp: 100, dps: 10 },
      { id: "Z", cost: 50, hp: 90, dps: 12 },
    ];
    assert.ok(codes(overpowered).includes("DOMINANT_UNIT"));
  });

  test("申報非戰鬥價值可豁免死單位判準，但降級為 info 而非消失", () => {
    const withScout = UNITS_IJSCA.map((u) =>
      u.id === "A" ? { ...u, nonCombatRole: "唯一的偵查手段，提供持續視野" } : u,
    );
    const result = checkMatrix(withScout, { budget: 600 });
    const list = result.findings.map((f) => f.code);
    assert.ok(list.includes("DEAD_UNIT_EXEMPT"));
    assert.equal(list.includes("DEAD_UNIT"), false);
    const exempt = result.findings.find((f) => f.code === "DEAD_UNIT_EXEMPT");
    assert.equal(exempt?.severity, "info");
  });

  test("紙上相剋：反制者比獵物慢時提出警示", () => {
    const slowCounter: UnitStat[] = [
      { id: "Slow", cost: 60, hp: 300, dps: 30, speed: 2 },
      { id: "Fast", cost: 60, hp: 80, dps: 9, speed: 6 },
    ];
    assert.ok(codes(slowCounter).includes("PAPER_COUNTER"));
  });

  test("報告一律附上假設清單與未檢查項目", () => {
    const result = checkMatrix(UNITS_IJSCA, { budget: 600 });
    assert.ok(result.assumptions.length > 0);
    assert.ok(result.notChecked.length > 0);
    for (const f of result.findings) {
      assert.match(f.reference, /\.md §/, `finding ${f.code} 缺少 steering 依據`);
    }
  });
});
