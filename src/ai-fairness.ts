/**
 * AI 對手：難度來源的公平性、加成可察覺性、難度階梯量測。
 *
 * 對應 `ai-opponent.md` §2–§5 與 `verification-policy.md` §2.5、§2.7。
 *
 * 能力邊界：本模組不涉及演算法實作（MCTS、行為樹、GOAP、influence map）。
 * 它回答的是「你的作弊會不會被玩家證明」與「你的難度階梯是否單調」——
 * 兩者都是可精確計算的。
 */

import {
  CORRIDORS,
  THRESHOLDS,
  type CheckResult,
  type Corridor,
  type Finding,
  assertPositive,
  finding,
  inCorridor,
} from "./types.ts";
import { formatTable, fixed } from "./report.ts";

export type BonusTier = "hard-to-detect" | "advanced-players-notice" | "obvious";

export interface BonusVisibility {
  bonus: number;
  engagementSize: number;
  /** 加成造成的額外單位數。 */
  extraUnits: number;
  tier: BonusTier;
}

/**
 * 資源加成的可察覺性　`ai-opponent.md` §4.1、§4.2
 *
 * 軍隊規模大致與累積資源成正比，所以加成 k 倍會表現為軍隊規模約 k 倍，
 * 而玩家在一場交戰中能直接看到雙方單位數：
 *
 *   extraUnits = engagementSize × (bonus − 1)
 *
 * 信心等級：算術 `HIGH`（可用你自己的交戰規模重算）。
 * **tier 的門檻屬 `UNVERIFIED`**——那是關於人類感知的斷言，本 Power 無真人
 * 測試能力。要取得可信界線就做 A/B 試玩：兩組玩家分別對上 1.15× 與 1.35×
 * 的 AI，之後問他們覺得 AI 有沒有作弊。
 */
export const bonusVisibility = (input: {
  bonus: number;
  engagementSize: number;
}): BonusVisibility => {
  const extraUnits = input.engagementSize * (input.bonus - 1);
  let tier: BonusTier;
  if (input.bonus <= THRESHOLDS.aiBonusSafe) tier = "hard-to-detect";
  else if (input.bonus <= THRESHOLDS.aiBonusObvious) tier = "advanced-players-notice";
  else tier = "obvious";
  return { bonus: input.bonus, engagementSize: input.engagementSize, extraUnits, tier };
};

export interface ReactionLatencyResult {
  deltaReact: number;
  minScout: number;
  /** true 代表玩家可以證明 AI 有資訊優勢（錄一段影片就夠）。 */
  provable: boolean;
  /** 距離「不可證明」還差幾秒。 */
  shortfall: number;
}

/**
 * 反應延遲測試　`ai-opponent.md` §5.1
 *
 * 在完全不讓 AI 任何單位取得視野的條件下執行一個隱藏行為，量測 AI 開始反制
 * 的時間：
 *
 *   Δ_react = t_react − t_start
 *   判準：若 Δ_react < Δ_min_scout → AI 的資訊優勢是可被證明的
 *
 * 因為在物理上不存在任何合法途徑能讓 AI 在那個時間點知道這件事。
 * 信心等級：`HIGH`（確定性的時間比較）。
 */
export const reactionLatencyTest = (input: {
  tStart: number;
  tReact: number;
  minScoutTime: number;
}): ReactionLatencyResult => {
  const deltaReact = input.tReact - input.tStart;
  return {
    deltaReact,
    minScout: input.minScoutTime,
    provable: deltaReact < input.minScoutTime,
    shortfall: input.minScoutTime - deltaReact,
  };
};

export interface ResourceAuditResult {
  actualArmyValue: number;
  /** 由玩家可觀測的採集者數量反推的合法上界。 */
  legalMaxArmyValue: number;
  provable: boolean;
  impliedBonus: number;
}

/**
 * 資源加成可察覺性測試　`ai-opponent.md` §5.3
 *
 *   若 實際軍隊價值 > 可見採集者數 × 單位產出 × 經過時間 → 加成可被反推證明
 *
 * 這是為什麼建議把加成移到不可觀測的量上——加成在可觀測的量上時，
 * 玩家能用算術證明它，這種證明無法被反駁。
 */
export const resourceBonusAudit = (input: {
  actualArmyValue: number;
  visibleWorkers: number;
  yieldPerWorker: number;
  elapsed: number;
}): ResourceAuditResult => {
  const legalMax = input.visibleWorkers * input.yieldPerWorker * input.elapsed;
  return {
    actualArmyValue: input.actualArmyValue,
    legalMaxArmyValue: legalMax,
    provable: input.actualArmyValue > legalMax,
    impliedBonus: legalMax > 0 ? input.actualArmyValue / legalMax : Number.POSITIVE_INFINITY,
  };
};

/**
 * 延遲全知的初版 τ：偵查單位往返時間的一半。`ai-opponent.md` §3.2
 *
 * 信心等級：`MEDIUM`——這是幾何近似不是觀測值。有真人數據時應改用
 * 「人類玩家在你的地圖上偵查到對手基地變化的典型延遲」。
 */
export const suggestedKnowledgeDelay = (scoutRoundTripTime: number): number =>
  scoutRoundTripTime / 2;

export type DifficultyName = "easy" | "normal" | "hard" | "extreme";

export interface DifficultyLevel {
  name: DifficultyName | string;
  /** 固定參考策略對這一級的勝率。 */
  referenceWinRate: number;
  /** 這一級給 AI 的資源加成倍率。 */
  resourceBonus?: number;
  /** 這一級的 AI 知識模型。 */
  knowledgeModel?: "omniscient" | "delayed-omniscient" | "belief-state";
  /** 延遲全知的 τ 秒數。 */
  knowledgeDelay?: number;
}

const CORRIDOR_BY_NAME: Record<string, Corridor> = {
  easy: CORRIDORS.winRateEasy,
  normal: CORRIDORS.winRateNormal,
  hard: CORRIDORS.winRateHard,
  extreme: CORRIDORS.winRateExtreme,
};

export interface LadderSpec {
  levels: DifficultyLevel[];
  /** 一場典型交戰的單位數，用於算加成的可察覺性。 */
  engagementSize?: number;
  /** 遊戲是否以欺敵／奇襲為核心（決定 belief state 是否為必需）。 */
  deceptionIsCore?: boolean;
  /** 加成是否對玩家公開。公開的加成是規則，隱藏的加成是欺騙。 */
  bonusDisclosed?: boolean;
}

/**
 * AI 難度階梯量化　`verification-policy.md` §2.5、`ai-opponent.md` §4.4
 *
 * 判準：
 *   勝率必須單調遞減 W(簡單) > W(普通) > W(困難) > W(極難)
 *   相鄰難度的勝率差不應超過 30 個百分點
 *
 * 階梯反轉是真實會發生的 bug：高難度給了 AI 更多資源，但它的作戰層不會用，
 * 資源閒置卻犧牲了其他行為品質。只有量測才會發現。
 */
export const checkDifficultyLadder = (spec: LadderSpec): CheckResult => {
  const findings: Finding[] = [];
  const metrics: Record<string, number> = { levels: spec.levels.length };
  const engagementSize = spec.engagementSize ?? 20;

  spec.levels.forEach((level, i) => {
    metrics[`winRate(${level.name})`] = level.referenceWinRate;

    const corridor = CORRIDOR_BY_NAME[level.name];
    if (corridor && !inCorridor(level.referenceWinRate, corridor)) {
      findings.push(
        finding(
          "warning",
          "WIN_RATE_OUT_OF_CORRIDOR",
          `難度 ${level.name}`,
          `參考策略勝率 ${(level.referenceWinRate * 100).toFixed(1)}% 落在建議區間 ` +
            `[${(corridor.min * 100).toFixed(0)}%, ${(corridor.max * 100).toFixed(0)}%] 之外。` +
            `區間屬 MEDIUM（設計慣例），目標族群不同時要調整——硬核策略遊戲的「普通」` +
            `通常比休閒作品的「困難」更難。`,
          "ai-opponent.md §4.4",
          "MEDIUM",
        ),
      );
    }

    if (i > 0) {
      const prev = spec.levels[i - 1]!;
      const gap = prev.referenceWinRate - level.referenceWinRate;
      metrics[`gap(${prev.name}→${level.name})`] = gap;

      if (gap <= 0) {
        findings.push(
          finding(
            "error",
            "LADDER_INVERTED",
            `${prev.name} → ${level.name}`,
            `勝率沒有下降（${(prev.referenceWinRate * 100).toFixed(1)}% → ` +
              `${(level.referenceWinRate * 100).toFixed(1)}%）→ 階梯反轉。` +
              `常見原因是這一級啟用的加成組合讓 AI 的行為層級變差` +
              `（給了更多資源但作戰層不會用，資源閒置卻犧牲了行為品質）。`,
            "verification-policy.md §2.5",
            "HIGH",
          ),
        );
      } else if (gap > THRESHOLDS.ladderStepMax) {
        findings.push(
          finding(
            "warning",
            "LADDER_STEP_TOO_STEEP",
            `${prev.name} → ${level.name}`,
            `勝率差 ${(gap * 100).toFixed(1)} 個百分點，超過建議上界 ` +
              `${(THRESHOLDS.ladderStepMax * 100).toFixed(0)}。階梯太陡，玩家找不到適合的級別。`,
            "verification-policy.md §2.5",
            "MEDIUM",
          ),
        );
      }
    }

    if (level.resourceBonus !== undefined && level.resourceBonus > 1) {
      const v = bonusVisibility({ bonus: level.resourceBonus, engagementSize });
      metrics[`extraUnits(${level.name})`] = v.extraUnits;

      if (v.tier === "obvious") {
        findings.push(
          finding(
            spec.bonusDisclosed ? "warning" : "error",
            "BONUS_OBVIOUS",
            `難度 ${level.name}`,
            `資源加成 ${level.resourceBonus}× 在 ${engagementSize} 隻的交戰中` +
              `讓對手多約 ${v.extraUnits.toFixed(0)} 隻，任何會看單位數量的玩家都會察覺。` +
              (spec.bonusDisclosed
                ? `加成已公開，所以它是規則而不是欺騙——但仍建議把幅度降到 ${THRESHOLDS.aiBonusSafe}× 以下` +
                  `或改用不可觀測的量。`
                : `而且加成未公開 → 玩家會歸因為「遊戲騙人」。` +
                  `最低成本的公平性改善是**公開它**（像塔防的波次變強一樣，變成公開的規則）。`) +
              `更好的做法是把加成移到玩家無法觀測與比對的量上：AI 的決策延遲、偵查效率、` +
              `組成選擇品質、犯錯頻率。`,
            "ai-opponent.md §4.2、§4.3",
            "MEDIUM",
          ),
        );
      } else if (v.tier === "advanced-players-notice") {
        findings.push(
          finding(
            "warning",
            "BONUS_NOTICEABLE",
            `難度 ${level.name}`,
            `資源加成 ${level.resourceBonus}× 讓對手多約 ${v.extraUnits.toFixed(0)} 隻` +
              `（交戰規模 ${engagementSize}）。進階玩家會察覺——他們知道自己的產出量` +
              `該對應多少部隊。門檻值屬 UNVERIFIED，要真實界線就做 A/B 試玩。`,
            "ai-opponent.md §4.2",
            "UNVERIFIED",
          ),
        );
      }
    }

    if (level.knowledgeModel === "omniscient") {
      findings.push(
        finding(
          "error",
          "OMNISCIENT_AI",
          `難度 ${level.name}`,
          `全圖全知的 AI 會對它不可能知道的事做出反應，反應延遲測試一定會抓到` +
            `（Δ_react < Δ_min_scout），玩家錄一段影片就能證明。` +
            `最低成本的改善是改用延遲全知（τ ≈ 偵查往返時間 / 2）——省掉整個 belief state ` +
            `的實作，但外顯行為接近公平。`,
          "ai-opponent.md §3.1、§5.1",
          "HIGH",
        ),
      );
    }

    if (spec.deceptionIsCore && level.knowledgeModel !== "belief-state") {
      findings.push(
        finding(
          "error",
          "DECEPTION_NEEDS_BELIEF_STATE",
          `難度 ${level.name}`,
          `遊戲以欺敵／奇襲為核心，但 AI 用的是 ${level.knowledgeModel ?? "未申報"} 的知識模型。` +
            `全知與延遲全知會讓整個資訊層機制對 AI 無效——玩家的假動作沒有作用對象。` +
            `真 belief state 在這種遊戲不是可選項。`,
          "ai-opponent.md §3.3",
          "HIGH",
        ),
      );
    }
  });

  return {
    title: "AI 難度階梯與公平性檢查",
    subtype: "any",
    findings,
    metrics,
    assumptions: [
      "參考策略是固定的（不變的 build order 與交戰邏輯），且在整個驗證週期內凍結",
      `交戰規模 ${engagementSize} 隻用於估算加成的可察覺性——請代入你自己的數據`,
      "軍隊規模與累積資源成正比",
    ],
    notChecked: [
      "玩家的實際察覺門檻（屬 UNVERIFIED，需要 A/B 試玩）",
      "AI 各行為層級的品質（策略／作戰／戰術／微操）——需要逐層觀察",
      "反應延遲測試與資源加成反推測試的實際執行（用 reactionLatencyTest 與 resourceBonusAudit）",
    ],
  };
};

export const formatLadder = (spec: LadderSpec): string =>
  formatTable(
    ["難度", "參考勝率", "與前一級差", "資源加成", "知識模型"],
    spec.levels.map((level, i) => {
      const prev = i > 0 ? spec.levels[i - 1] : undefined;
      const gap = prev ? prev.referenceWinRate - level.referenceWinRate : Number.NaN;
      return [
        level.name,
        `${(level.referenceWinRate * 100).toFixed(1)}%`,
        prev ? `${(gap * 100).toFixed(1)}pp` : "—",
        level.resourceBonus ? `${fixed(level.resourceBonus, 2)}×` : "—",
        level.knowledgeModel ?? "未申報",
      ];
    }),
    ["left", "right", "right", "right", "left"],
  );
