/**
 * 測試共用的固定資料。
 *
 * 這些值直接取自 steering 的逐步推導範例，**不要為了讓測試通過而改動它們**。
 * 測試失敗代表 steering 的算式與 src/ 的實作不一致，兩者必有一錯。
 */

import type { UnitStat } from "../src/counter-matrix.ts";
import type { LadderStep } from "../src/tower-portfolio.ts";
import type { IncomeSpec } from "../src/wave-curve.ts";

/** `unit-counters.md` §2 的四單位範例。 */
export const UNITS_IJSCA: UnitStat[] = [
  { id: "I", name: "步兵", cost: 50, hp: 100, dps: 10, speed: 3, range: 1 },
  { id: "S", name: "長槍", cost: 60, hp: 120, dps: 8, speed: 3, range: 1, dpsVs: { C: 20 } },
  { id: "C", name: "騎兵", cost: 120, hp: 250, dps: 25, speed: 6, range: 1 },
  { id: "A", name: "弓兵", cost: 75, hp: 70, dps: 14, speed: 3, range: 5 },
];

/** `tower-defense.md` §3.1 的收入參數。 */
export const INCOME_TD: IncomeSpec = {
  startingGold: 200,
  baseIncome: 100,
  growth: 1.1,
};

/** `tower-defense.md` §4.1 的塔升級階梯。 */
export const LADDER_TD: LadderStep[] = [
  { label: "基礎塔", cost: 100, dpsGain: 50 },
  { label: "升級 1", cost: 150, dpsGain: 60 },
  { label: "升級 2", cost: 250, dpsGain: 90 },
  { label: "升級 3", cost: 400, dpsGain: 130 },
];

/** `tower-defense.md` §3.1 的其他波次參數。 */
export const WAVE_PARAMS = {
  eta: 0.5,
  coverage: 0.6,
  exposure: 12,
  pTarget: 0.75,
  slots: 12,
} as const;

/** 固定種子的線性同餘產生器。property 測試需要可重現，不用 Math.random。 */
export const makeRng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
};

/** 在 [min, max) 內取值。 */
export const randRange = (rng: () => number, min: number, max: number): number =>
  min + rng() * (max - min);

/** 產生一組隨機但合法的單位表，用於 invariant 測試。 */
export const randomUnits = (rng: () => number, count: number): UnitStat[] =>
  Array.from({ length: count }, (_unused, i) => ({
    id: `U${i}`,
    cost: Math.round(randRange(rng, 40, 150)),
    hp: Math.round(randRange(rng, 60, 400)),
    dps: Math.round(randRange(rng, 6, 40)),
    speed: Math.round(randRange(rng, 2, 7)),
  }));
