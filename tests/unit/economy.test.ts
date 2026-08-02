import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  checkEconomy,
  decisivePointRatio,
  diminishingTotal,
  expansionPayback,
  expansionPaybackAt,
  expansionVerdict,
  marginalYield,
  maxProfitableExpansions,
  runawayMultiplier,
  upkeepSoftCap,
  workerDoublingTime,
} from "../../src/economy.ts";

describe("複利採集（resource-economy.md §2.2）", () => {
  test("倍增時間 = ln2 × c_w / r_w ≈ 49.5 秒", () => {
    const t = workerDoublingTime({ workerCost: 50, workerYield: 0.7 });
    assert.ok(Math.abs(t - 49.5) < 0.05, `實得 ${t}`);
  });

  test("產出為零或負時報錯，而不是回傳 Infinity", () => {
    assert.throws(() => workerDoublingTime({ workerCost: 50, workerYield: 0 }), RangeError);
    assert.throws(() => workerDoublingTime({ workerCost: 0, workerYield: 1 }), RangeError);
  });
});

describe("擴張回收期（resource-economy.md §3.1）", () => {
  test("T_payback = C_exp / r_exp = 50 秒", () => {
    assert.equal(expansionPayback({ cost: 400, addedFlow: 8 }), 50);
  });

  test("t_rush = 90 時貪是正解；t_rush = 60 時變成有風險；t_rush = 40 時不可行", () => {
    assert.equal(expansionVerdict({ payback: 50, threatTime: 90 }).verdict, "greedy-is-correct");
    assert.equal(expansionVerdict({ payback: 50, threatTime: 60 }).verdict, "risky");
    assert.equal(expansionVerdict({ payback: 50, threatTime: 40 }).verdict, "not-viable");
  });

  test("回收比例與餘裕同時輸出，讓使用者知道差多少", () => {
    const v = expansionVerdict({ payback: 50, threatTime: 60 });
    assert.ok(Math.abs(v.recovered - 1.2) < 1e-9);
    assert.equal(v.margin, 10);
  });
});

describe("負回饋（resource-economy.md §4）", () => {
  test("固定維持費的軟上限 A* = I / τ = 2000", () => {
    assert.equal(upkeepSoftCap({ income: 20, upkeepRate: 0.01 }), 2000);
  });

  test("上限與收入成正比（保留發展經濟的誘因）", () => {
    const low = upkeepSoftCap({ income: 20, upkeepRate: 0.01 });
    const high = upkeepSoftCap({ income: 40, upkeepRate: 0.01 });
    assert.equal(high, low * 2);
  });
});

describe("4X 遞減報酬（resource-economy.md §4.4）", () => {
  test("d = 0.9 時 10 座城市總產出是 6.51 倍，不是 10 倍", () => {
    const total = diminishingTotal({ base: 1, d: 0.9, count: 10 });
    assert.ok(Math.abs(total - 6.5132) < 0.001, `實得 ${total}`);
  });

  test("第 10 座的邊際產出只有第 1 座的 38.7%", () => {
    const marginal = marginalYield({ base: 1, d: 0.9, index: 10 });
    assert.ok(Math.abs(marginal - 0.3874) < 0.001, `實得 ${marginal}`);
  });

  test("第 10 座的回收期 T_10 = 50 × (1/0.9)^9 ≈ 129 秒", () => {
    const t = expansionPaybackAt({ firstPayback: 50, d: 0.9, index: 10 });
    assert.ok(Math.abs(t - 129.06) < 0.1, `實得 ${t}`);
  });

  test("剩餘 300 秒時最多擴張到第 18 座", () => {
    assert.equal(maxProfitableExpansions({ firstPayback: 50, d: 0.9, remainingTime: 300 }), 18);
  });

  test("邊際產出的累加等於總產出（自我一致）", () => {
    let sum = 0;
    for (let k = 1; k <= 15; k += 1) sum += marginalYield({ base: 3, d: 0.85, index: k });
    const total = diminishingTotal({ base: 3, d: 0.85, count: 15 });
    assert.ok(Math.abs(sum - total) < 1e-9, `逐項 ${sum} 對封閉解 ${total}`);
  });

  test("d ≥ 1 時沒有遞減，擴張數無上限", () => {
    assert.equal(
      maxProfitableExpansions({ firstPayback: 50, d: 1, remainingTime: 300 }),
      Number.POSITIVE_INFINITY,
    );
    assert.equal(diminishingTotal({ base: 2, d: 1, count: 5 }), 10);
  });

  test("剩餘時間不足第一座的回收期時回傳 0", () => {
    assert.equal(maxProfitableExpansions({ firstPayback: 50, d: 0.9, remainingTime: 10 }), 0);
  });
});

describe("runaway 與決勝點（resource-economy.md §5、§6）", () => {
  test("每次 +10% 優勢，5 次後 1.61 倍、10 次後 2.59 倍", () => {
    assert.ok(Math.abs(runawayMultiplier({ edgePerWin: 0.1, wins: 5 }) - 1.6105) < 0.001);
    assert.ok(Math.abs(runawayMultiplier({ edgePerWin: 0.1, wins: 10 }) - 2.5937) < 0.001);
  });

  test("決勝點走廊判讀", () => {
    assert.equal(decisivePointRatio({ tDecisive: 80, tTotal: 100 }).verdict, "healthy");
    assert.equal(decisivePointRatio({ tDecisive: 60, tTotal: 100 }).verdict, "late-game-long");
    assert.equal(decisivePointRatio({ tDecisive: 30, tTotal: 100 }).verdict, "too-early");
  });
});

describe("整合檢查", () => {
  test("擴張太便宜時警示開局公式化", () => {
    const result = checkEconomy({
      subtype: "rts",
      expansion: { cost: 400, addedFlow: 8, threatTime: 120 },
    });
    assert.ok(result.findings.some((f) => f.code === "EXPANSION_FREE"));
  });

  test("4X 缺負回饋時報 error", () => {
    const result = checkEconomy({ subtype: "4x", hasNegativeFeedback: false });
    const found = result.findings.find((f) => f.code === "NO_NEGATIVE_FEEDBACK");
    assert.equal(found?.severity, "error");
  });

  test("RTS 套用 4X 的遞減報酬時提出跨子類型誤用警示", () => {
    const result = checkEconomy({
      subtype: "rts",
      diminishing: { base: 10, d: 0.9, cityCost: 500, remainingTime: 300 },
    });
    assert.ok(result.findings.some((f) => f.code === "RTS_DIMINISHING_MISAPPLIED"));
  });

  test("d 太接近 1 時抓出遞減不足", () => {
    const result = checkEconomy({
      subtype: "4x",
      diminishing: { base: 10, d: 0.99, cityCost: 500, remainingTime: 3000 },
    });
    assert.ok(result.findings.some((f) => f.code === "DIMINISHING_TOO_WEAK"));
  });

  test("決勝點過早時報 error 並給兩條修法", () => {
    const result = checkEconomy({
      subtype: "4x",
      hasNegativeFeedback: true,
      decisive: { tDecisive: 900, tTotal: 3600 },
    });
    const found = result.findings.find((f) => f.code === "DECISIVE_POINT_TOO_EARLY");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /縮短局長/);
  });

  test("報告一律附上假設與未檢查項目", () => {
    const result = checkEconomy({ subtype: "4x", hasNegativeFeedback: true });
    assert.ok(result.assumptions.length > 0);
    assert.ok(result.notChecked.length > 0);
  });
});
