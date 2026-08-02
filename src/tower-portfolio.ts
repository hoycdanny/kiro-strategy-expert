/**
 * 塔的成本效率 η、貪心購買模擬、塔位飽和的隱形難度牆、逐波塔效率排名。
 *
 * 對應 `tower-defense.md` §4 與 §7。
 *
 * 這個模組解決 `wave-curve.ts` 的最大簡化：那裡把 η 當定值，但實際上塔有
 * 升級階梯且塔位有上限，所以塔位填滿的那一刻邊際 η 會階梯式下降，產生一道
 * 設計者沒有設計的難度牆。`tower-defense.md` §4.3 說「正確的通用做法是用貪心
 * 購買模擬算出每一波的實際可達 DPS」——`perWaveDps` 就是那件事。
 */

import {
  type CheckResult,
  type Finding,
  assertNonNegative,
  assertPositive,
  finding,
} from "./types.ts";
import { formatTable, fixed } from "./report.ts";
import { cumulativeIncome, type IncomeSpec } from "./wave-curve.ts";

export interface LadderStep {
  label: string;
  cost: number;
  /** 這一階相對於前一階增加的 DPS。第 0 階是新建塔的絕對 DPS。 */
  dpsGain: number;
}

/** 單階的成本效率 η = DPS/金錢。 */
export const stepEta = (step: LadderStep): number =>
  assertPositive(step.dpsGain, `${step.label}.dpsGain`) /
  assertPositive(step.cost, `${step.label}.cost`);

export interface Purchase {
  slot: number;
  tier: number;
  label: string;
  cost: number;
  dpsGain: number;
  eta: number;
}

export interface GreedyResult {
  spent: number;
  goldLeft: number;
  dps: number;
  purchases: Purchase[];
  /** 每一階被買了幾次。 */
  tierCounts: number[];
  /** 實際綜合 η = dps / spent。 */
  blendedEta: number;
  /** 塔位是否已全部建滿基礎塔。 */
  slotsFull: boolean;
}

/**
 * 貪心購買：按 η 降序買到錢用完，受塔位上限與階梯前置約束。
 *
 * 前置約束是關鍵：某個塔位要買第 k 階，必須已經有第 k−1 階。所以即使
 * 升級的 η 高於新建（`tower-defense.md` §4.3 的第二種修法），空塔位的
 * 唯一候選仍然是新建。
 *
 * 貪心解是 DPS 的**上界**，代表已看過攻略的最優玩家。實際玩家會更低。
 */
export const greedyBuy = (input: {
  gold: number;
  ladder: LadderStep[];
  slots: number;
}): GreedyResult => {
  const { ladder } = input;
  const slots = Math.floor(assertPositive(input.slots, "slots"));
  assertNonNegative(input.gold, "gold");
  if (ladder.length === 0) throw new RangeError("ladder 至少需要一階（新建塔）");

  const levels = new Array<number>(slots).fill(0);
  const tierCounts = new Array<number>(ladder.length).fill(0);
  const purchases: Purchase[] = [];
  let gold = input.gold;
  let dps = 0;

  for (;;) {
    let bestSlot = -1;
    let bestEta = -Infinity;

    for (let slot = 0; slot < slots; slot += 1) {
      const tier = levels[slot]!;
      if (tier >= ladder.length) continue;
      const step = ladder[tier]!;
      if (step.cost > gold) continue;
      const eta = stepEta(step);
      if (eta > bestEta) {
        bestEta = eta;
        bestSlot = slot;
      }
    }

    if (bestSlot === -1) break;

    const tier = levels[bestSlot]!;
    const step = ladder[tier]!;
    gold -= step.cost;
    dps += step.dpsGain;
    levels[bestSlot] = tier + 1;
    tierCounts[tier] = (tierCounts[tier] ?? 0) + 1;
    purchases.push({
      slot: bestSlot,
      tier,
      label: step.label,
      cost: step.cost,
      dpsGain: step.dpsGain,
      eta: bestEta,
    });
  }

  const spent = input.gold - gold;
  return {
    spent,
    goldLeft: gold,
    dps,
    purchases,
    tierCounts,
    blendedEta: spent > 0 ? dps / spent : 0,
    slotsFull: levels.every((l) => l >= 1),
  };
};

/**
 * 塔位飽和的波次：第一個累積收入足以把所有塔位填滿基礎塔的波次。
 * `tower-defense.md` §4.2
 *
 * 從這一波起玩家的邊際 η 從新建的值掉到升級的值，D(n) 的成長率突然變慢。
 */
export const saturationWave = (input: {
  slots: number;
  baseCost: number;
  income: IncomeSpec;
  maxWaves: number;
}): number | null => {
  const needed = input.slots * input.baseCost;
  for (let n = 1; n <= input.maxWaves; n += 1) {
    if (cumulativeIncome(input.income, n) >= needed) return n;
  }
  return null;
};

/**
 * 每一波的實際可達 DPS（含覆蓋率）。這是要餵給 `wave-curve.ts` 的
 * `dpsOverride` 的值，取代「η 為定值」的估計。
 */
export const perWaveDps = (input: {
  waves: number;
  income: IncomeSpec;
  ladder: LadderStep[];
  slots: number;
  coverage: number;
}): number[] => {
  const out: number[] = [];
  for (let n = 1; n <= input.waves; n += 1) {
    const gold = cumulativeIncome(input.income, n);
    const result = greedyBuy({ gold, ladder: input.ladder, slots: input.slots });
    out.push(result.dps * input.coverage);
  }
  return out;
};

export interface PortfolioSpec {
  ladder: LadderStep[];
  slots: number;
  income: IncomeSpec;
  waves: number;
  coverage: number;
  /** 用於對比「假設 η 恆定」的估計值。 */
  assumedEta?: number;
}

export const checkTowerPortfolio = (spec: PortfolioSpec): CheckResult => {
  const findings: Finding[] = [];
  const base = spec.ladder[0]!;
  const baseEta = stepEta(base);
  const upgradeEtas = spec.ladder.slice(1).map(stepEta);

  if (upgradeEtas.length > 0 && upgradeEtas.every((eta) => eta < baseEta)) {
    findings.push(
      finding(
        "warning",
        "UPGRADE_TRAP",
        "升級階梯",
        `新建塔的 η = ${fixed(baseEta, 3)} 高於所有升級階（最高 ${fixed(Math.max(...upgradeEtas), 3)}）。` +
          `在塔位充足的地圖上，最優解是無限鋪基礎塔，升級系統會變成裝飾品——玩家一旦發現就不會再升級。` +
          `修法之一是讓第一階升級的 η 不低於新建（`+
          `例如升級 1 改為與基礎塔同成本但 DPS 增益略高），代價是單塔可能過強。`,
        "tower-defense.md §4.1",
        "HIGH",
      ),
    );
  }

  const saturation = saturationWave({
    slots: spec.slots,
    baseCost: base.cost,
    income: spec.income,
    maxWaves: spec.waves,
  });

  const metrics: Record<string, number> = {
    baseEta,
    slots: spec.slots,
    ladderTiers: spec.ladder.length,
  };

  if (saturation !== null) {
    metrics.saturationWave = saturation;
    const marginal = upgradeEtas[0] ?? baseEta;
    findings.push(
      finding(
        saturation < spec.waves / 2 ? "warning" : "info",
        "SLOT_SATURATION",
        `第 ${saturation} 波`,
        `塔位在第 ${saturation} 波飽和（填滿 ${spec.slots} 個塔位需要 ` +
          `${spec.slots} × ${base.cost} = ${spec.slots * base.cost} 金）。` +
          `從這一波起邊際 η 從 ${fixed(baseEta, 3)} 掉到 ${fixed(marginal, 3)}，` +
          `D(n) 的成長率會突然變慢。若 H(n) 是照恆定 η 設計的，這裡會出現一道` +
          `你沒有設計的難度牆——H(n) 的斜率必須在飽和波次前後改變。`,
        "tower-defense.md §4.2",
        "HIGH",
      ),
    );
  } else {
    findings.push(
      finding(
        "info",
        "SLOT_NEVER_SATURATES",
        "塔位",
        `在 ${spec.waves} 波內累積收入不足以填滿 ${spec.slots} 個塔位，η 不會因飽和而下降。`,
        "tower-defense.md §4.2",
        "HIGH",
      ),
    );
  }

  const finalGold = cumulativeIncome(spec.income, spec.waves);
  const actual = greedyBuy({ gold: finalGold, ladder: spec.ladder, slots: spec.slots });
  metrics[`G(${spec.waves})`] = finalGold;
  metrics[`DPS_actual(${spec.waves})`] = actual.dps;
  metrics.blendedEta = actual.blendedEta;

  const assumedEta = spec.assumedEta ?? baseEta;
  const estimated = finalGold * assumedEta;
  const ratio = estimated > 0 ? actual.dps / estimated : 1;
  metrics[`DPS_estimated(${spec.waves})`] = estimated;
  metrics.actualOverEstimated = ratio;

  if (ratio < 0.9) {
    findings.push(
      finding(
        "error",
        "HIDDEN_DIFFICULTY_WALL",
        `第 ${spec.waves} 波`,
        `以恆定 η = ${fixed(assumedEta, 3)} 估計的 DPS 是 ${fixed(estimated, 1)}，` +
          `貪心購買的實際可達 DPS 只有 ${fixed(actual.dps, 1)}，比值 ${fixed(ratio, 3)}。` +
          `代表照恆定 η 設計的 H(n) 會讓實際難度高出約 ${((1 / ratio - 1) * 100).toFixed(0)}%。` +
          `請用 perWaveDps() 產生逐波實際 DPS，代入 wave-curve.ts 的 dpsOverride 重算整條 P(n)。`,
        "tower-defense.md §4.2",
        "HIGH",
      ),
    );
  }

  return {
    title: "塔成本效率與塔位飽和檢查",
    subtype: "tower-defense",
    findings,
    metrics,
    assumptions: [
      "貪心購買（按 η 降序）代表已看過攻略的最優玩家，是 DPS 的上界",
      "所有塔位等價（不考慮塔位的射程覆蓋差異）",
      `覆蓋率 u = ${spec.coverage} 對所有塔一致`,
      "升級的前置約束：第 k 階需要該塔位已有第 k−1 階",
    ],
    notChecked: [
      "塔位的幾何價值差異（交會點、能覆蓋多條路徑的位置）",
      "多種購買策略（新手只鋪基礎塔、直覺派只升級少數塔）",
      "Boss 波的 D_single（AoE 塔對單體的有效 DPS 塌縮）",
      "經濟塔（有經濟塔時 G(n) 變成玩家決策的函數且是複利的）",
    ],
  };
};

/**
 * 逐波塔效率排名——塔防版的「無敵解」檢測。`tower-defense.md` §7
 *
 * 塔防沒有交換率矩陣，對應的失衡是「某座塔在所有波次都是最佳選擇」。
 * 判準結構與 `unit-counters.md` §3 相同（看列的最大／最小值），但量測的
 * 對象不同：那裡是單位間的交換率，這裡是塔對波次的效率。
 */
export interface TowerPerWave {
  id: string;
  cost: number;
  /** 該塔對每一波造成的實際傷害（已考慮敵人數量、HP、速度、抗性）。 */
  damagePerWave: number[];
}

export const checkTowerDominance = (towers: TowerPerWave[]): CheckResult => {
  if (towers.length < 2) throw new RangeError("逐波效率排名至少需要 2 座塔");
  const waveCount = towers[0]!.damagePerWave.length;
  for (const t of towers) {
    if (t.damagePerWave.length !== waveCount) {
      throw new RangeError(`塔 ${t.id} 的 damagePerWave 長度與其他塔不一致`);
    }
  }

  const findings: Finding[] = [];
  /** etaEff[towerIndex][wave] */
  const etaEff = towers.map((t) =>
    t.damagePerWave.map((damage) => damage / assertPositive(t.cost, `${t.id}.cost`)),
  );

  const firstCount = new Array<number>(towers.length).fill(0);
  const topHalfCount = new Array<number>(towers.length).fill(0);
  const half = Math.ceil(towers.length / 2);

  for (let w = 0; w < waveCount; w += 1) {
    const ranked = towers
      .map((t, i) => ({ i, eta: etaEff[i]![w]! }))
      .sort((a, b) => b.eta - a.eta);
    firstCount[ranked[0]!.i] = (firstCount[ranked[0]!.i] ?? 0) + 1;
    for (let r = 0; r < half; r += 1) {
      const idx = ranked[r]!.i;
      topHalfCount[idx] = (topHalfCount[idx] ?? 0) + 1;
    }
  }

  towers.forEach((tower, i) => {
    if (firstCount[i] === waveCount) {
      findings.push(
        finding(
          "error",
          "DOMINANT_TOWER",
          tower.id,
          `在全部 ${waveCount} 波都是 η_eff 最高的塔 → 它是無敵解，其他塔是裝飾品。` +
            `修法是讓不同波次的組成偏好不同的塔（快速低 HP 群 → AoE；少數高 HP → 單體；` +
            `高抗性 → 破甲；空中 → 防空）。波次組成的多樣性就是塔多樣性的來源——` +
            `波次組成單一時，不論塔設計得多豐富，玩家都只會用一種。`,
          "tower-defense.md §7",
          "HIGH",
        ),
      );
    }
    if (topHalfCount[i] === 0) {
      findings.push(
        finding(
          "error",
          "NEVER_BUILT_TOWER",
          tower.id,
          `在全部 ${waveCount} 波都不在 η_eff 前段（前 ${half} 名）→ 它永遠不該被建造。`,
          "tower-defense.md §7",
          "HIGH",
        ),
      );
    }
  });

  const metrics: Record<string, number> = { towers: towers.length, waves: waveCount };
  towers.forEach((tower, i) => {
    metrics[`rank1Waves(${tower.id})`] = firstCount[i]!;
    metrics[`topHalfWaves(${tower.id})`] = topHalfCount[i]!;
  });

  return {
    title: "逐波塔效率排名（塔防版無敵解檢測）",
    subtype: "tower-defense",
    findings,
    metrics,
    assumptions: [
      "damagePerWave 已考慮該波的敵人數量（影響 AoE）、HP（影響過殺）、速度與抗性",
      "每座塔的塔位條件相同",
    ],
    notChecked: [
      "塔的組合綜效（減速塔提高其他塔的有效輸出）",
      "升級後的效率變化（此處只比較同一階）",
    ],
  };
};

export const formatPurchaseSummary = (result: GreedyResult, ladder: LadderStep[]): string =>
  formatTable(
    ["階", "名稱", "成本", "DPS增益", "η", "購買次數", "小計金錢", "小計DPS"],
    ladder.map((step, tier) => {
      const count = result.tierCounts[tier] ?? 0;
      return [
        tier,
        step.label,
        step.cost,
        step.dpsGain,
        fixed(stepEta(step), 3),
        count,
        count * step.cost,
        count * step.dpsGain,
      ];
    }),
    ["right", "left", "right", "right", "right", "right", "right", "right"],
  );
