import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  checkMapGeometry,
  chokepointAdvantage,
  chokepointAdvantageFixedForce,
  highGroundFreeDamage,
  multiPathDilution,
  rushTime,
  scoutValue,
} from "../../src/map-geometry.ts";
import {
  checkCounterTiming,
  counterViability,
  freeFireWindow,
  ttc,
  turnBasedTtcShare,
} from "../../src/ttc.ts";

describe("最早攻擊時間（map-and-vision.md §4.1）", () => {
  test("t_rush = t_tech + t_build + d/v，三種距離重現文件", () => {
    const base = { tech: 0, build: 45, speed: 4 };
    assert.equal(rushTime({ ...base, distance: 120 }), 75);
    assert.equal(rushTime({ ...base, distance: 60 }), 60);
    assert.equal(rushTime({ ...base, distance: 40 }), 55);
  });

  test("只改地圖距離就能翻轉開局的正解", () => {
    const base = { tech: 0, build: 45, speed: 4 };
    const far = checkMapGeometry({
      subtype: "rts",
      rush: { ...base, distance: 120 },
      expansionPayback: 50,
    });
    const near = checkMapGeometry({
      subtype: "rts",
      rush: { ...base, distance: 40 },
      expansionPayback: 50,
    });
    assert.ok(far.metrics.expansionRecoveredAtRush! > 1);
    assert.ok(near.metrics.expansionRecoveredAtRush! < 1.2);
  });

  test("速度為零時報錯", () => {
    assert.throws(() => rushTime({ tech: 0, build: 45, distance: 100, speed: 0 }), RangeError);
  });
});

describe("隘口（map-and-vision.md §5）", () => {
  test("守方優勢 = (w + r) / w，w=3、r=6 時為 3.0", () => {
    assert.equal(chokepointAdvantage({ width: 3, rangedOverflow: 6 }), 3);
  });

  test("隘口寬度是旋鈕：遠程數量固定時 w 由 3 加到 6 讓優勢從 3.0 降到 2.0", () => {
    assert.equal(chokepointAdvantage({ width: 3, rangedOverflow: 6 }), 3);
    assert.equal(chokepointAdvantage({ width: 6, rangedOverflow: 6 }), 2);
  });

  test("守方總兵力固定時 w 由 3 加到 6 讓優勢從 3.0 降到 1.5（§5.1 的讀法）", () => {
    assert.equal(chokepointAdvantageFixedForce({ width: 3, defendersEngaged: 9 }), 3);
    assert.equal(chokepointAdvantageFixedForce({ width: 6, defendersEngaged: 9 }), 1.5);
    assert.throws(
      () => chokepointAdvantageFixedForce({ width: 0, defendersEngaged: 9 }),
      RangeError,
    );
  });

  test("單一窄隘口 + 只有一條路徑 → 進攻在數學上不划算（error）", () => {
    const result = checkMapGeometry({
      subtype: "rts",
      chokepoint: { width: 3, rangedOverflow: 6 },
      attackPaths: 1,
    });
    const found = result.findings.find((f) => f.code === "ATTACK_NEVER_WORTH_IT");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /2 條獨立攻擊路徑/);
  });

  test("兩條攻擊路徑消除該 error", () => {
    const result = checkMapGeometry({
      subtype: "rts",
      chokepoint: { width: 3, rangedOverflow: 6 },
      attackPaths: 2,
    });
    assert.equal(result.findings.some((f) => f.code === "ATTACK_NEVER_WORTH_IT"), false);
  });

  test("多路徑稀釋有效 DPS：m 條路徑等於難度乘以 m", () => {
    assert.equal(multiPathDilution(1200, 2), 600);
    assert.throws(() => multiPathDilution(1200, 0), RangeError);
  });
});

describe("偵查成本效益（map-and-vision.md §2.2）", () => {
  test("V_scout = (E_informed − E_uninformed) × 批次價值 = 150", () => {
    assert.equal(scoutValue({ eInformed: 1.5, eUninformed: 1, batchValue: 300 }), 150);
  });

  test("偵查成本高於期望價值 → 相剋系統不被使用（error）", () => {
    const result = checkMapGeometry({
      subtype: "rts",
      visionModel: "active-fog",
      scout: { cost: 200, eInformed: 1.5, eUninformed: 1, batchValue: 300 },
    });
    const found = result.findings.find((f) => f.code === "SCOUTING_NOT_WORTH_IT");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /萬用單位/);
  });

  test("偵查成本佔軍隊價值超過 10% 時警示", () => {
    const result = checkMapGeometry({
      subtype: "rts",
      visionModel: "active-fog",
      scout: { cost: 50, eInformed: 1.5, eUninformed: 1, batchValue: 300, armyValue: 300 },
    });
    assert.ok(result.findings.some((f) => f.code === "SCOUT_COST_SHARE"));
  });
});

describe("高地與地形（map-and-vision.md §6）", () => {
  test("視野優勢 3、攻方速度 3、守方 140 DPS → 1 秒、140 傷害", () => {
    const r = highGroundFreeDamage({
      visionHigh: 3,
      visionLow: 0,
      attackerSpeed: 3,
      defenderDps: 140,
    });
    assert.equal(r.seconds, 1);
    assert.equal(r.damage, 140);
  });

  test("沒有視野優勢時免費傷害為零", () => {
    const r = highGroundFreeDamage({
      visionHigh: 3,
      visionLow: 5,
      attackerSpeed: 3,
      defenderDps: 140,
    });
    assert.equal(r.seconds, 0);
    assert.equal(r.damage, 0);
  });

  test("地形傷害加成不小於相剋走廊寬度 → 地形能翻轉相剋（error）", () => {
    const result = checkMapGeometry({ subtype: "rts", terrainDamageBonus: 1.25 });
    const found = result.findings.find((f) => f.code === "TERRAIN_BONUS_FLIPS_COUNTERS");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /視野加成/);
  });

  test("小幅加成不觸發", () => {
    const result = checkMapGeometry({ subtype: "rts", terrainDamageBonus: 1.1 });
    assert.equal(result.findings.some((f) => f.code === "TERRAIN_BONUS_FLIPS_COUNTERS"), false);
  });
});

describe("視野模型與對稱性的跨子類型誤用", () => {
  test("RTS 沒有迷霧 → error", () => {
    const result = checkMapGeometry({ subtype: "rts", visionModel: "none" });
    const found = result.findings.find((f) => f.code === "RTS_WITHOUT_FOG");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /主動出擊變成劣勢策略/);
  });

  test("塔防加迷霧 → 警示這是 RTS 準則的誤用", () => {
    const result = checkMapGeometry({ subtype: "tower-defense", visionModel: "active-fog" });
    assert.ok(result.findings.some((f) => f.code === "TD_FOG_MISAPPLIED"));
  });

  test("鏡像對稱 → 警示手性偏差", () => {
    const result = checkMapGeometry({ subtype: "rts", symmetry: "mirror" });
    assert.ok(result.findings.some((f) => f.code === "MIRROR_SYMMETRY_HANDEDNESS"));
  });

  test("點對稱不觸發手性警示", () => {
    const result = checkMapGeometry({ subtype: "rts", symmetry: "point" });
    assert.equal(
      result.findings.some((f) => f.code === "MIRROR_SYMMETRY_HANDEDNESS"),
      false,
    );
  });
});

describe("TTC（unit-counters.md §6）", () => {
  test("TTC = 科技 + 生產 + 行軍 = 155", () => {
    assert.equal(ttc({ tech: 60, build: 75, travel: 20 }), 155);
  });

  test("文件範例：就緒 345 > 致命 260 → 相剋不存在", () => {
    const v = counterViability({
      detect: 190,
      tech: 60,
      build: 75,
      travel: 20,
      threatLethal: 260,
    });
    assert.equal(v.readyAt, 345);
    assert.equal(v.viable, false);
    assert.equal(v.deficit, 85);
  });

  test("降低 t_detect 或 t_build 可讓相剋成立", () => {
    const fasterDetect = counterViability({
      detect: 100,
      tech: 60,
      build: 75,
      travel: 20,
      threatLethal: 260,
    });
    assert.equal(fasterDetect.viable, true);

    const parallelBuild = counterViability({
      detect: 190,
      tech: 60,
      build: 25,
      travel: 20,
      threatLethal: 300,
    });
    assert.equal(parallelBuild.viable, true);
  });

  test("餘裕不足 15% 時提出警示", () => {
    const result = checkCounterTiming([
      { label: "防空", detect: 100, tech: 20, build: 20, travel: 10, threatLethal: 160 },
    ]);
    assert.ok(result.findings.some((f) => f.code === "COUNTER_TIGHT"));
  });

  test("來不及時報 error 並給修法優先順序", () => {
    const result = checkCounterTiming([
      { label: "防空", detect: 190, tech: 60, build: 75, travel: 20, threatLethal: 260 },
    ]);
    const found = result.findings.find((f) => f.code === "COUNTER_TOO_LATE");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /先降 t_detect/);
  });

  test("負值輸入報錯", () => {
    assert.throws(() => ttc({ tech: -1, build: 10, travel: 10 }), RangeError);
  });

  test("免費開火窗口 = (range_A − range_B) / v_B", () => {
    const r = freeFireWindow({ rangeA: 5, rangeB: 1, speedB: 3, dpsA: 112 });
    assert.ok(Math.abs(r.seconds - 4 / 3) < 1e-12);
    assert.ok(Math.abs(r.damage - 149.333) < 0.01);
  });

  test("射程沒有優勢時窗口為零", () => {
    const r = freeFireWindow({ rangeA: 1, rangeB: 5, speedB: 3, dpsA: 112 });
    assert.equal(r.seconds, 0);
    assert.equal(r.damage, 0);
  });

  test("回合制的 TTC 佔比：5 回合／30 回合 = 1/6", () => {
    assert.ok(Math.abs(turnBasedTtcShare(5, 30) - 1 / 6) < 1e-12);
  });
});
