import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  bonusVisibility,
  checkDifficultyLadder,
  reactionLatencyTest,
  resourceBonusAudit,
  suggestedKnowledgeDelay,
  type LadderSpec,
} from "../../src/ai-fairness.ts";

const HEALTHY_LADDER: LadderSpec = {
  bonusDisclosed: true,
  engagementSize: 20,
  levels: [
    { name: "easy", referenceWinRate: 0.82, resourceBonus: 1, knowledgeModel: "belief-state" },
    { name: "normal", referenceWinRate: 0.55, resourceBonus: 1.05, knowledgeModel: "belief-state" },
    { name: "hard", referenceWinRate: 0.3, resourceBonus: 1.1, knowledgeModel: "belief-state" },
    { name: "extreme", referenceWinRate: 0.1, resourceBonus: 1.15, knowledgeModel: "belief-state" },
  ],
};

describe("加成可察覺性（ai-opponent.md §4.1、§4.2）", () => {
  test("20 隻交戰下 1.15× / 1.35× / 1.50× 分別多 3 / 7 / 10 隻", () => {
    const cases: [number, number][] = [
      [1.15, 3],
      [1.35, 7],
      [1.5, 10],
    ];
    for (const [bonus, extra] of cases) {
      const v = bonusVisibility({ bonus, engagementSize: 20 });
      assert.ok(Math.abs(v.extraUnits - extra) < 1e-9, `${bonus}× → ${v.extraUnits}`);
    }
  });

  test("tier 分級對應文件的三段界線", () => {
    assert.equal(bonusVisibility({ bonus: 1.1, engagementSize: 20 }).tier, "hard-to-detect");
    assert.equal(bonusVisibility({ bonus: 1.15, engagementSize: 20 }).tier, "hard-to-detect");
    assert.equal(bonusVisibility({ bonus: 1.25, engagementSize: 20 }).tier, "advanced-players-notice");
    assert.equal(bonusVisibility({ bonus: 1.5, engagementSize: 20 }).tier, "obvious");
  });

  test("額外單位數隨交戰規模等比放大（可用自己的規模重算）", () => {
    const small = bonusVisibility({ bonus: 1.3, engagementSize: 10 });
    const large = bonusVisibility({ bonus: 1.3, engagementSize: 40 });
    assert.ok(Math.abs(large.extraUnits - small.extraUnits * 4) < 1e-9);
  });
});

describe("反應延遲測試（ai-opponent.md §5.1）", () => {
  test("反應快於任何偵查可能達成的時間 → 可被證明", () => {
    const r = reactionLatencyTest({ tStart: 180, tReact: 185, minScoutTime: 40 });
    assert.equal(r.deltaReact, 5);
    assert.equal(r.provable, true);
    assert.equal(r.shortfall, 35);
  });

  test("反應慢於最短偵查時間 → 不可被證明", () => {
    const r = reactionLatencyTest({ tStart: 180, tReact: 230, minScoutTime: 40 });
    assert.equal(r.provable, false);
  });

  test("延遲全知的初版 τ = 偵查往返時間 / 2", () => {
    assert.equal(suggestedKnowledgeDelay(60), 30);
  });
});

describe("資源加成反推測試（ai-opponent.md §5.3）", () => {
  test("軍隊價值超出可見採集者能支撐的上界 → 可被反推證明", () => {
    const r = resourceBonusAudit({
      actualArmyValue: 3000,
      visibleWorkers: 10,
      yieldPerWorker: 0.7,
      elapsed: 300,
    });
    assert.equal(r.legalMaxArmyValue, 2100);
    assert.equal(r.provable, true);
    assert.ok(Math.abs(r.impliedBonus - 3000 / 2100) < 1e-9);
  });

  test("落在上界內 → 不可被反推", () => {
    const r = resourceBonusAudit({
      actualArmyValue: 1800,
      visibleWorkers: 10,
      yieldPerWorker: 0.7,
      elapsed: 300,
    });
    assert.equal(r.provable, false);
  });
});

describe("難度階梯（verification-policy.md §2.5）", () => {
  test("健康的階梯沒有 error", () => {
    const result = checkDifficultyLadder(HEALTHY_LADDER);
    assert.equal(result.findings.filter((f) => f.severity === "error").length, 0);
  });

  test("階梯反轉 → error", () => {
    const inverted: LadderSpec = {
      ...HEALTHY_LADDER,
      levels: [
        { name: "normal", referenceWinRate: 0.5, knowledgeModel: "belief-state" },
        { name: "hard", referenceWinRate: 0.6, knowledgeModel: "belief-state" },
      ],
    };
    const found = checkDifficultyLadder(inverted).findings.find((f) => f.code === "LADDER_INVERTED");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /資源閒置/);
  });

  test("相鄰難度落差超過 30 個百分點 → 警示階梯太陡", () => {
    const steep: LadderSpec = {
      ...HEALTHY_LADDER,
      levels: [
        { name: "easy", referenceWinRate: 0.85, knowledgeModel: "belief-state" },
        { name: "hard", referenceWinRate: 0.3, knowledgeModel: "belief-state" },
      ],
    };
    assert.ok(
      checkDifficultyLadder(steep).findings.some((f) => f.code === "LADDER_STEP_TOO_STEEP"),
    );
  });

  test("勝率落在走廊外 → 警示（並說明走廊屬 MEDIUM）", () => {
    const off: LadderSpec = {
      ...HEALTHY_LADDER,
      levels: [{ name: "normal", referenceWinRate: 0.95, knowledgeModel: "belief-state" }],
    };
    const found = checkDifficultyLadder(off).findings.find(
      (f) => f.code === "WIN_RATE_OUT_OF_CORRIDOR",
    );
    assert.equal(found?.confidence, "MEDIUM");
  });

  test("未公開的顯眼加成是 error；公開後降為 warning", () => {
    const levels = [
      { name: "hard", referenceWinRate: 0.3, resourceBonus: 1.5, knowledgeModel: "belief-state" as const },
    ];
    const hidden = checkDifficultyLadder({ levels, engagementSize: 20, bonusDisclosed: false });
    const disclosed = checkDifficultyLadder({ levels, engagementSize: 20, bonusDisclosed: true });

    const hiddenFound = hidden.findings.find((f) => f.code === "BONUS_OBVIOUS");
    const disclosedFound = disclosed.findings.find((f) => f.code === "BONUS_OBVIOUS");
    assert.equal(hiddenFound?.severity, "error");
    assert.equal(disclosedFound?.severity, "warning");
    assert.match(hiddenFound!.message, /公開它/);
  });

  test("全知 AI → error，並建議先改用延遲全知", () => {
    const result = checkDifficultyLadder({
      levels: [{ name: "hard", referenceWinRate: 0.3, knowledgeModel: "omniscient" }],
    });
    const found = result.findings.find((f) => f.code === "OMNISCIENT_AI");
    assert.equal(found?.severity, "error");
    assert.match(found!.message, /延遲全知/);
  });

  test("以欺敵為核心但沒有 belief state → error", () => {
    const result = checkDifficultyLadder({
      deceptionIsCore: true,
      levels: [{ name: "hard", referenceWinRate: 0.3, knowledgeModel: "delayed-omniscient" }],
    });
    assert.ok(result.findings.some((f) => f.code === "DECEPTION_NEEDS_BELIEF_STATE"));
  });

  test("進階玩家可察覺的加成標為 UNVERIFIED（人類感知斷言）", () => {
    const result = checkDifficultyLadder({
      engagementSize: 20,
      levels: [{ name: "hard", referenceWinRate: 0.3, resourceBonus: 1.25, knowledgeModel: "belief-state" }],
    });
    const found = result.findings.find((f) => f.code === "BONUS_NOTICEABLE");
    assert.equal(found?.confidence, "UNVERIFIED");
  });

  test("假設清單說明參考策略必須凍結", () => {
    const result = checkDifficultyLadder(HEALTHY_LADDER);
    assert.ok(result.assumptions.some((a) => a.includes("凍結")));
  });
});
