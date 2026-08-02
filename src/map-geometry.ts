/**
 * 地圖幾何的平衡功能：最早攻擊時間、隘口、視野、偵查成本效益。
 *
 * 對應 `map-and-vision.md` §2、§4、§5、§6。
 *
 * 核心主張：**地圖不是美術決定，是平衡參數。** 同一組單位與經濟數值在不同
 * 地圖上會產生完全不同的最優策略。
 */

import {
  THRESHOLDS,
  type CheckResult,
  type Finding,
  assertPositive,
  finding,
} from "./types.ts";
import { fixed } from "./report.ts";
import { expansionVerdict } from "./economy.ts";

/**
 * t_rush = t_tech + t_build + d_spawn / v_unit　`map-and-vision.md` §4
 *
 * 這是地圖最重要的單一參數：它與擴張回收期共同決定「先擴張」可不可行。
 * 信心等級：`HIGH`（純算術）。
 */
export const rushTime = (input: {
  tech: number;
  build: number;
  distance: number;
  speed: number;
}): number =>
  input.tech + input.build + input.distance / assertPositive(input.speed, "speed");

/**
 * 隘口的守方優勢倍率　`map-and-vision.md` §5
 *
 *   攻方有效 DPS = w × d          （只有 w 隻能打到）
 *   守方有效 DPS = (w + r) × d    （w 隻近戰 + r 隻遠程越過前排射擊）
 *   守方優勢倍率 = (w + r) / w
 *
 * 信心等級：`HIGH`（在「只有接觸面能造成傷害」的假設下是算術）。
 *
 * 調整 `w` 時有兩種讀法，結果不同，要先講清楚你問的是哪一個：
 *
 *   1. **遠程數量固定**（本函式）：r 不隨 w 改變。w 由 3 加到 6、r = 6 時
 *      優勢由 3.0 降到 2.0。
 *   2. **守方總接戰兵力固定**（`chokepointAdvantageFixedForce`）：守方就是那
 *      9 隻，隘口變寬只是讓更多攻方能同時接戰。w = 6 時優勢降到 9/6 = 1.5。
 *
 * `map-and-vision.md` §5.1 的「w 從 3 加到 6，守方優勢從 3.0 降到 1.5」是第 2 種
 * 讀法。兩者都成立，取決於你的問題是「加遠程單位」還是「同一支部隊守更寬的口」。
 */
export const chokepointAdvantage = (input: {
  width: number;
  rangedOverflow: number;
}): number =>
  (assertPositive(input.width, "width") + input.rangedOverflow) / input.width;

/**
 * 守方總接戰兵力固定時的隘口優勢：defendersEngaged / w。
 *
 * 這是「同一支部隊要守更寬的隘口」的情形，也是 `map-and-vision.md` §5.1
 * 那句話的讀法。
 */
export const chokepointAdvantageFixedForce = (input: {
  width: number;
  defendersEngaged: number;
}): number => input.defendersEngaged / assertPositive(input.width, "width");

/**
 * 偵查的期望價值　`map-and-vision.md` §2.2
 *
 *   V_scout ≈ (E_informed − E_uninformed) × 受影響的生產批次價值
 *
 * 判準：若 偵查成本 > V_scout → 沒人偵查 → 相剋系統實際上不被使用。
 * 迷霧本身不足夠——偵查必須划算，否則玩家會放棄偵查改出萬用單位。
 */
export const scoutValue = (input: {
  eInformed: number;
  eUninformed: number;
  batchValue: number;
}): number => (input.eInformed - input.eUninformed) * input.batchValue;

/**
 * 高地視野優勢換算成免費傷害　`map-and-vision.md` §6.1
 *
 *   Δt_free = (vision_high − vision_low) / v_attacker
 *   免費傷害 = DPS_defender × Δt_free
 */
export const highGroundFreeDamage = (input: {
  visionHigh: number;
  visionLow: number;
  attackerSpeed: number;
  defenderDps: number;
}): { seconds: number; damage: number } => {
  const gap = input.visionHigh - input.visionLow;
  if (gap <= 0) return { seconds: 0, damage: 0 };
  const seconds = gap / assertPositive(input.attackerSpeed, "attackerSpeed");
  return { seconds, damage: input.defenderDps * seconds };
};

/**
 * 多路徑對有效 DPS 的稀釋　`tower-defense.md` §5.3
 *
 * 塔平均分配到 m 條路徑時，每條路徑的 D 約為 D_total / m，
 * 所以多路徑等於難度乘以 m。
 */
export const multiPathDilution = (totalDps: number, paths: number): number =>
  totalDps / assertPositive(paths, "paths");

export interface MapSpec {
  subtype: "rts" | "tbs" | "4x" | "tower-defense";
  rush?: { tech: number; build: number; distance: number; speed: number };
  /** 擴張回收期，用於與 t_rush 對比。 */
  expansionPayback?: number;
  chokepoint?: { width: number; rangedOverflow: number };
  /** 獨立攻擊路徑數量。 */
  attackPaths?: number;
  scout?: {
    cost: number;
    eInformed: number;
    eUninformed: number;
    batchValue: number;
    /** 當時的軍隊價值，用於檢查偵查成本佔比。 */
    armyValue?: number;
  };
  visionModel?: "none" | "explored-dimmed" | "active-fog" | "fully-hidden";
  symmetry?: "point" | "mirror" | "asymmetric" | "not-applicable";
  /** 地形是否提供傷害加成（而非只有視野加成）。 */
  terrainDamageBonus?: number;
}

export const checkMapGeometry = (spec: MapSpec): CheckResult => {
  const findings: Finding[] = [];
  const metrics: Record<string, number> = {};

  if (spec.rush) {
    const t = rushTime(spec.rush);
    metrics.rushTime = t;

    if (spec.expansionPayback !== undefined) {
      const v = expansionVerdict({ payback: spec.expansionPayback, threatTime: t });
      metrics.expansionPayback = spec.expansionPayback;
      metrics.expansionRecoveredAtRush = v.recovered;
      findings.push(
        finding(
          v.verdict === "greedy-is-correct" ? "warning" : "info",
          "RUSH_VS_EXPANSION",
          "出生距離",
          `t_rush = ${fixed(t, 1)} 秒（科技 ${spec.rush.tech} + 生產 ${spec.rush.build} + ` +
            `行軍 ${spec.rush.distance}/${spec.rush.speed} = ${fixed(spec.rush.distance / spec.rush.speed, 1)}），` +
            `T_payback = ${fixed(spec.expansionPayback, 1)} 秒 → 判定 ${v.verdict}。` +
            `同一組經濟數值，只改地圖距離，開局的正解就會從「必擴張」變成「不能擴張」。` +
            `距離是全域參數：改它要重算所有單位的 TTC。`,
          "map-and-vision.md §4",
          "HIGH",
        ),
      );
    }
  }

  if (spec.chokepoint) {
    const advantage = chokepointAdvantage(spec.chokepoint);
    metrics.defenderAdvantage = advantage;
    const paths = spec.attackPaths ?? 1;
    metrics.attackPaths = paths;

    if (advantage >= 2 && paths < 2) {
      findings.push(
        finding(
          "error",
          "ATTACK_NEVER_WORTH_IT",
          "隘口",
          `守方優勢倍率 (w + r)/w = (${spec.chokepoint.width} + ${spec.chokepoint.rangedOverflow})` +
            `/${spec.chokepoint.width} = ${fixed(advantage, 2)}，且只有 ${paths} 條攻擊路徑。` +
            `守方只需 1/${fixed(advantage, 2)} 的兵力價值就能守住 → 進攻在數學上不划算，` +
            `不論單位怎麼平衡。若遊戲需要進攻，地圖必須提供至少 2 條獨立攻擊路徑，` +
            `或空中／傳送等繞過手段。另一個解是 AoE：擠在隘口的部隊密度高，AoE 的有效倍率上升。`,
          "map-and-vision.md §5、§5.1",
          "HIGH",
        ),
      );
    } else {
      findings.push(
        finding(
          "info",
          "CHOKEPOINT_ADVANTAGE",
          "隘口",
          `守方優勢倍率 ${fixed(advantage, 2)}（${paths} 條攻擊路徑）。` +
            `隘口寬度是攻守平衡的旋鈕：w 從 3 加到 6，守方優勢會從 3.0 降到 1.5。` +
            `守方優勢不是缺點——它讓地圖控制有意義；問題只在於它大到讓進攻永遠不划算。`,
          "map-and-vision.md §5.1",
          "HIGH",
        ),
      );
    }
  }

  if (spec.scout) {
    const value = scoutValue(spec.scout);
    metrics.scoutValue = value;
    metrics.scoutCost = spec.scout.cost;

    if (spec.scout.cost > value) {
      findings.push(
        finding(
          "error",
          "SCOUTING_NOT_WORTH_IT",
          "偵查",
          `偵查成本 ${spec.scout.cost} > 期望價值 V_scout = ` +
            `(${spec.scout.eInformed} − ${spec.scout.eUninformed}) × ${spec.scout.batchValue} = ${fixed(value, 1)}。` +
            `沒人會偵查 → 玩家改出萬用單位 → 相剋系統實際上不被使用。` +
            `迷霧本身不足夠，偵查必須划算。`,
          "map-and-vision.md §2.2",
          "MEDIUM",
        ),
      );
    }

    if (spec.scout.armyValue !== undefined) {
      const share = spec.scout.cost / spec.scout.armyValue;
      metrics.scoutCostShare = share;
      if (share > THRESHOLDS.scoutCostShare) {
        findings.push(
          finding(
            "warning",
            "SCOUT_COST_SHARE",
            "偵查",
            `偵查成本佔當時軍隊價值 ${(share * 100).toFixed(1)}%，超過建議上界 ` +
              `${(THRESHOLDS.scoutCostShare * 100).toFixed(0)}%。偵查手段要便宜到值得反覆派出。`,
            "map-and-vision.md §2.2",
            "MEDIUM",
          ),
        );
      }
    }
  }

  if (spec.subtype === "rts" && spec.visionModel === "none") {
    findings.push(
      finding(
        "error",
        "RTS_WITHOUT_FOG",
        "視野模型",
        `RTS 沒有迷霧會讓相剋退化。RTS 是連續時間、沒有「輪到誰」，雙方永遠能看到` +
          `對方組成 → 誰先投入生產，對手就能立刻針對 → 主動出擊變成劣勢策略，` +
          `雙方都等對方先動。西洋棋的完全資訊之所以可行，是因為它搭配離散且對稱的` +
          `行動順序，你必須在你的回合做點什麼；RTS 沒有這個強制。`,
        "map-and-vision.md §2.1、strategy-general.md §3.4",
        "HIGH",
      ),
    );
  }

  if (spec.subtype === "tower-defense" && spec.visionModel === "active-fog") {
    findings.push(
      finding(
        "warning",
        "TD_FOG_MISAPPLIED",
        "視野模型",
        `塔防隱藏波次資訊只會讓玩家無法規劃，把策略變成試錯。` +
          `「加迷霧讓偵查有價值」是 RTS 準則，套到塔防上會出錯——` +
          `塔防應公開波次表，把挑戰放在資源配置的最佳化上。`,
        "strategy-general.md §3.1",
        "MEDIUM",
      ),
    );
  }

  if (spec.symmetry === "mirror") {
    findings.push(
      finding(
        "warning",
        "MIRROR_SYMMETRY_HANDEDNESS",
        "對稱性",
        `1v1 建議用點對稱（180° 旋轉）而非鏡像對稱（軸反射）。鏡像翻轉了左右，` +
          `所以任何有左右差異的機制都會產生偏差——建築放置的網格對齊、單位的攻擊弧、` +
          `預設鏡頭朝向、尋路在障礙物邊緣的偏好。這些差異通常很小但是系統性的，` +
          `會在大量對局中累積成可量測的勝率偏差。實際幅度取決於引擎實作，必須實測。`,
        "map-and-vision.md §3.1",
        "MEDIUM",
      ),
    );
  }

  if (spec.terrainDamageBonus !== undefined && spec.terrainDamageBonus > 1) {
    const bonus = spec.terrainDamageBonus - 1;
    const corridorWidth = THRESHOLDS.hasJob - 1;
    metrics.terrainDamageBonus = spec.terrainDamageBonus;
    if (bonus >= corridorWidth) {
      findings.push(
        finding(
          "error",
          "TERRAIN_BONUS_FLIPS_COUNTERS",
          "地形加成",
          `地形傷害加成 +${(bonus * 100).toFixed(0)}% 不小於相剋走廊寬度 ` +
            `±${(corridorWidth * 100).toFixed(0)}%，所以地形能翻轉相剋——` +
            `玩家無法從單位組成預測交戰結果，而你的矩陣檢查結果在該地形上不成立。` +
            `建議優先用視野加成：它只影響時機，不改變交換率的結構。`,
          "map-and-vision.md §6.2",
          "MEDIUM",
        ),
      );
    }
  }

  return {
    title: "地圖幾何與視野檢查",
    subtype: spec.subtype,
    findings,
    metrics,
    assumptions: [
      "隘口模型：只有接觸面能造成傷害，遠程可越過前排射擊",
      "多路徑假設玩家平均分配兵力／塔",
      "V_scout 的 E_informed 取自你的相剋矩陣，必須用自己的數字重算",
      "t_rush 的行軍時間為直線距離／速度，未含繞路與地形減速",
    ],
    notChecked: [
      "資源點布局（所有資源都在安全區時雙方沒有理由交戰）",
      "多人地圖的距離不對稱（4 人地圖上對角與相鄰的距離不同）",
      "實際的鏡像對戰勝率偏差——必須實測，見 verification-policy.md §2.1",
      "引擎層偏差（尋路、初始朝向）：這是實作問題，量到偏差時要先排除它",
    ],
  };
};
