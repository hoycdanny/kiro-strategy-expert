/**
 * TTC（反制抵達時間）：相剋在實戰中存不存在。
 *
 * 對應 `unit-counters.md` §6。紙面上的相剋若來不及做出來，就不存在——
 * 玩家唯一的應對變成預判，於是回到 §5.1 的猜拳問題。
 */

import { type CheckResult, type Finding, assertNonNegative, finding } from "./types.ts";
import { fixed } from "./report.ts";

export interface TtcInput {
  /** 科技時間。 */
  tech: number;
  /** 生產時間（含隊列，若單一隊列要乘上數量）。 */
  build: number;
  /** 行軍時間。 */
  travel: number;
}

/** TTC = t_tech + t_build + t_travel　`unit-counters.md` §6 */
export const ttc = (input: TtcInput): number =>
  assertNonNegative(input.tech, "tech") +
  assertNonNegative(input.build, "build") +
  assertNonNegative(input.travel, "travel");

export interface CounterViabilityInput extends TtcInput {
  /** 偵查到威脅的時間。 */
  detect: number;
  /** 威脅造成不可逆損失的時間。 */
  threatLethal: number;
  label?: string;
}

export interface CounterViability {
  ttc: number;
  /** 反制就緒的時間 = t_detect + TTC。 */
  readyAt: number;
  threatLethal: number;
  /** 判準：t_detect + TTC ≤ t_threat_lethal 才成立。 */
  viable: boolean;
  /** 不成立時差幾秒（正數代表遲到多久）。 */
  deficit: number;
}

/**
 * 判準：若 t_detect + TTC > t_threat_lethal → 該相剋在實戰中不存在。
 * `unit-counters.md` §6
 */
export const counterViability = (input: CounterViabilityInput): CounterViability => {
  const total = ttc(input);
  const readyAt = assertNonNegative(input.detect, "detect") + total;
  const threatLethal = assertNonNegative(input.threatLethal, "threatLethal");
  return {
    ttc: total,
    readyAt,
    threatLethal,
    viable: readyAt <= threatLethal,
    deficit: readyAt - threatLethal,
  };
};

/**
 * 免費開火時間與免費傷害。`unit-counters.md` §5.3
 *
 *   免費開火時間 ≈ (range_A − range_B) / v_B
 *   免費傷害 = DPS_A × 免費開火時間
 *
 * 用途：估算射程差在單次接戰能換到多少價值。單次通常不足以翻轉交換率，
 * 但地形允許反覆拉開距離時累積效果可以——所以射程單位的實際強度是
 * 地圖的函數（見 `map-and-vision.md` §5）。
 */
export const freeFireWindow = (input: {
  rangeA: number;
  rangeB: number;
  speedB: number;
  dpsA: number;
}): { seconds: number; damage: number } => {
  const gap = input.rangeA - input.rangeB;
  if (gap <= 0) return { seconds: 0, damage: 0 };
  const seconds = gap / assertNonNegative(input.speedB, "speedB");
  return { seconds, damage: input.dpsA * seconds };
};

/**
 * 回合制的 TTC 佔比。`unit-counters.md` §6.3
 *
 * 回合制一局可能只有 15–30 回合。反制若需要 5 回合，那是全場的 1/6 到 1/3，
 * 相當於 RTS 裡花掉一半的遊戲時間。
 */
export const turnBasedTtcShare = (counterTurns: number, totalTurns: number): number =>
  counterTurns / assertNonNegative(totalTurns, "totalTurns");

export const checkCounterTiming = (
  cases: CounterViabilityInput[],
): CheckResult => {
  const findings: Finding[] = [];
  const metrics: Record<string, number> = { caseCount: cases.length };

  cases.forEach((input, index) => {
    const label = input.label ?? `case#${index + 1}`;
    const v = counterViability(input);
    metrics[`TTC(${label})`] = v.ttc;
    metrics[`readyAt(${label})`] = v.readyAt;

    if (!v.viable) {
      findings.push(
        finding(
          "error",
          "COUNTER_TOO_LATE",
          label,
          `TTC = ${fixed(v.ttc, 1)}（科技 ${input.tech} + 生產 ${input.build} + 行軍 ${input.travel}），` +
            `就緒時間 ${fixed(v.readyAt, 1)} > 威脅致命時間 ${fixed(v.threatLethal, 1)}，` +
            `遲到 ${fixed(v.deficit, 1)}。這個相剋在實戰中不存在，玩家只能靠預判。` +
            `修法優先順序：先降 t_detect（給威脅明顯的前置徵兆），再降 t_build（允許平行生產），` +
            `最後才動傷害——前兩者保留雙方的策略意圖，改傷害會消滅一個 build。`,
          "unit-counters.md §6",
          "HIGH",
        ),
      );
    } else if (v.deficit > -0.15 * v.threatLethal) {
      findings.push(
        finding(
          "warning",
          "COUNTER_TIGHT",
          label,
          `就緒時間 ${fixed(v.readyAt, 1)} 只比威脅致命時間 ${fixed(v.threatLethal, 1)} ` +
            `早 ${fixed(-v.deficit, 1)}（不到 15% 餘裕）。玩家的偵查稍晚或生產稍有延誤就會失效。`,
          "unit-counters.md §6",
          "MEDIUM",
        ),
      );
    }
  });

  return {
    title: "TTC 相剋時機檢查",
    subtype: "rts",
    findings,
    metrics,
    assumptions: [
      "t_detect 為玩家偵查到威脅的時間，需用實際偵查手段與地圖距離估算",
      "t_build 已包含生產隊列的離散化（單一隊列要乘數量）",
      "威脅方不改變計畫（不考慮假動作與轉型）",
    ],
    notChecked: [
      "反制單位抵達後能否強迫交戰（速度檢查在 counter-matrix.ts）",
      "多重威脅同時出現時的資源競爭",
    ],
  };
};
