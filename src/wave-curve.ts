/**
 * 塔防：壓力比 P(n)、收入曲線與波次曲線的耦合。
 *
 * 對應 `tower-defense.md` §1–§3。塔防平衡的核心是一句話：**波次強度曲線與
 * 收入曲線是同一個設計物件的兩面**。這個模組把那句話變成可代入的計算。
 *
 * 塔防沒有相剋矩陣、沒有鏡像對戰，所以 `counter-matrix.ts` 與
 * `equilibrium.ts` 的判準在這裡不適用（理由見 `strategy-general.md` §3.1）。
 */

import {
  CORRIDORS,
  type CheckResult,
  type Corridor,
  type Finding,
  assertNonNegative,
  assertPositive,
  finding,
  inCorridor,
} from "./types.ts";
import { formatTable, fixed } from "./report.ts";

export interface IncomeSpec {
  /** 起始金錢 G₀。 */
  startingGold: number;
  /** 第 1 波的收入（擊殺 + 過關合計）。 */
  baseIncome: number;
  /** 每波收入的成長率 g。1 代表固定收入。 */
  growth: number;
}

/**
 * G(n) = G₀ + Σ_{k=1}^{n-1} I(k)，其中 I(k) = baseIncome × growth^(k-1)
 *
 * 等比數列求和的封閉形式：
 *   growth ≠ 1 → G(n) = G₀ + baseIncome × (growth^(n-1) − 1) / (growth − 1)
 *   growth = 1 → G(n) = G₀ + baseIncome × (n − 1)
 *
 * 信心等級：`HIGH`（等比數列求和，可自行驗算）。
 */
export const cumulativeIncome = (spec: IncomeSpec, wave: number): number => {
  assertPositive(wave, "wave");
  assertNonNegative(spec.startingGold, "startingGold");
  assertNonNegative(spec.baseIncome, "baseIncome");
  assertPositive(spec.growth, "growth");
  const k = wave - 1;
  if (spec.growth === 1) return spec.startingGold + spec.baseIncome * k;
  return (
    spec.startingGold + (spec.baseIncome * (spec.growth ** k - 1)) / (spec.growth - 1)
  );
};

/** D(n) = G(n) × η × u　`tower-defense.md` §1.1 */
export const availableDps = (gold: number, eta: number, coverage: number): number =>
  assertNonNegative(gold, "gold") * assertPositive(eta, "eta") * assertPositive(coverage, "coverage");

/**
 * P(n) = H(n) / ( D(n) × L(n) )　`tower-defense.md` §1.1
 *
 *   P < 1 波次會被清掉，且有 1 − P 的餘裕
 *   P = 1 剛好清完，零餘裕
 *   P > 1 漏怪
 */
export const pressureRatio = (hp: number, dps: number, exposure: number): number =>
  assertNonNegative(hp, "hp") / (assertPositive(dps, "dps") * assertPositive(exposure, "exposure"));

/** H(n) = P_target × η × u × L × G(n)　`tower-defense.md` §2.1 */
export const targetWaveHp = (input: {
  gold: number;
  eta: number;
  coverage: number;
  exposure: number;
  pTarget: number;
}): number =>
  input.pTarget * availableDps(input.gold, input.eta, input.coverage) * input.exposure;

/**
 * 漏出比例 ≈ 1 − 1/P　`tower-defense.md` §1.2
 *
 * 信心等級：算術 `HIGH`，但這是**下界**——打到一半沒死的敵人身上的傷害
 * 被浪費了，所以實際漏出會略高。
 */
export const leakFraction = (p: number): number => (p <= 1 ? 0 : 1 - 1 / p);

/**
 * 脫鉤造成的難度偏移：P(n)/P(1) = (h/g)^(n-1)　`tower-defense.md` §2.2
 *
 * 這是「前期太難後期無聊」或反之的完整機制。它幾乎總是兩條曲線的成長率
 * 不一致，不是某一波的數字設錯。
 *
 * **`incomeGrowth` 是累積金錢 G(n) 的成長率，不是每波收入 I(k) 的成長率。**
 * 這兩件事不同，混用會高估偏移量。因為 `D(n) ∝ G(n)`，而 G 是 I 的**部分和**：
 *
 * ```
 * I(k) = I₁ × r^(k-1)  →  G(n) = G₀ + I₁ × (r^(n-1) − 1)/(r − 1)
 *                       = [G₀ − I₁/(r−1)] + [I₁/(r−1)] × r^(n-1)
 * ```
 *
 * 只有當 `G₀ = I₁/(r − 1)` 時 G(n) 才是純等比且成長率恰為 r；否則前期的
 * G 成長得比 r 快（常數項被比例項追上的過程），偏移量會小於 `(h/r)^(n-1)`。
 *
 * 要算你自己曲線的**實際**偏移，用 `effectiveIncomeGrowth()` 取得等效成長率，
 * 或直接看 `checkWaveCurve` 輸出的 `P_ratio_last_over_first`。
 */
export const decouplingDivergence = (input: {
  hpGrowth: number;
  incomeGrowth: number;
  wave: number;
}): number =>
  (assertPositive(input.hpGrowth, "hpGrowth") / assertPositive(input.incomeGrowth, "incomeGrowth")) **
  (input.wave - 1);

/**
 * 累積金錢 G(n) 在第 1 波到第 n 波之間的等效等比成長率。
 *
 *   effectiveGrowth = (G(n) / G(1)) ^ (1/(n−1))
 *
 * 這才是可以代進 `decouplingDivergence` 的 `incomeGrowth`。
 * 用途：確認你的 `income.growth`（每波收入成長率）與累積金錢的實際成長率
 * 差多少——`G₀` 越小、波次越少，兩者差越大。
 */
export const effectiveIncomeGrowth = (spec: IncomeSpec, wave: number): number => {
  if (wave <= 1) return 1;
  const first = cumulativeIncome(spec, 1);
  const last = cumulativeIncome(spec, wave);
  if (!(first > 0)) {
    throw new RangeError("G(1) 必須為正才能算等效成長率；請給 startingGold 一個正值");
  }
  return (last / first) ** (1 / (wave - 1));
};

/** 讓 G(n) 成為純等比（成長率恰為 growth）所需的起始金錢：G₀ = I₁/(g−1)。 */
export const geometricStartingGold = (spec: Pick<IncomeSpec, "baseIncome" | "growth">): number => {
  if (spec.growth <= 1) return Number.POSITIVE_INFINITY;
  return spec.baseIncome / (spec.growth - 1);
};

export type WaveKind = "normal" | "hard" | "boss";

export const corridorFor = (kind: WaveKind): Corridor => {
  if (kind === "hard") return CORRIDORS.pressureHard;
  if (kind === "boss") return CORRIDORS.pressureBoss;
  return CORRIDORS.pressureNormal;
};

export interface WaveSpec {
  waves: number;
  income: IncomeSpec;
  /** 塔的成本效率 η（DPS/金錢）。定值只是第一層近似，見 `tower-portfolio.ts`。 */
  eta: number;
  /** 覆蓋率 u（射程內能實際打到的比例）。 */
  coverage: number;
  /** 暴露時間 L（射程內路徑長度 / 敵人速度，秒）。 */
  exposure: number;
  /** 目標壓力比。 */
  pTarget: number;
  /** 每波的實際 HP。省略時用 pTarget 反推（即完美耦合的理想曲線）。 */
  hp?: number[];
  /** 逐波的波次類型，用於選走廊。省略時全部視為 normal。 */
  kinds?: WaveKind[];
  /** 每波實際可達 DPS 的覆寫，用於代入 `tower-portfolio.ts` 的貪心購買結果。 */
  dpsOverride?: number[];
}

export interface WaveRow {
  wave: number;
  gold: number;
  dps: number;
  hp: number;
  pressure: number;
  kind: WaveKind;
  inCorridor: boolean;
  leak: number;
}

export const scanWaves = (spec: WaveSpec): WaveRow[] => {
  assertPositive(spec.waves, "waves");
  const rows: WaveRow[] = [];
  for (let n = 1; n <= spec.waves; n += 1) {
    const gold = cumulativeIncome(spec.income, n);
    const dps = spec.dpsOverride?.[n - 1] ?? availableDps(gold, spec.eta, spec.coverage);
    const kind = spec.kinds?.[n - 1] ?? "normal";
    const hp =
      spec.hp?.[n - 1] ??
      targetWaveHp({
        gold,
        eta: spec.eta,
        coverage: spec.coverage,
        exposure: spec.exposure,
        pTarget: spec.pTarget,
      });
    const pressure = pressureRatio(hp, dps, spec.exposure);
    rows.push({
      wave: n,
      gold,
      dps,
      hp,
      pressure,
      kind,
      inCorridor: inCorridor(pressure, corridorFor(kind)),
      leak: leakFraction(pressure),
    });
  }
  return rows;
};

/** 最長單調區段的長度。用於 `tower-defense.md` §1.3 的曲線形狀檢查。 */
export const longestMonotoneRun = (
  values: number[],
  direction: "rising" | "falling",
): number => {
  if (values.length < 2) return values.length;
  let best = 1;
  let current = 1;
  for (let i = 1; i < values.length; i += 1) {
    const a = values[i - 1]!;
    const b = values[i]!;
    const continues = direction === "rising" ? b > a : b < a;
    current = continues ? current + 1 : 1;
    best = Math.max(best, current);
  }
  return best;
};

/**
 * 完整的 P(n) 掃描檢查。判準見 `verification-policy.md` §2.4。
 *
 * 注意：貪心購買解是 DPS 的上界，所以算出的 P(n) 是難度的**下界**——
 * 實際玩家會更吃力。這一點必須寫進報告。
 */
export const checkWaveCurve = (spec: WaveSpec): CheckResult => {
  const rows = scanWaves(spec);
  const findings: Finding[] = [];
  const pressures = rows.map((r) => r.pressure);

  const outside = rows.filter((r) => !r.inCorridor);
  for (const row of outside) {
    const c = corridorFor(row.kind);
    const direction = row.pressure > c.max ? "偏難" : "偏易";
    findings.push(
      finding(
        row.pressure > 1 ? "error" : "warning",
        row.pressure > 1 ? "WAVE_LEAKS" : "WAVE_OUT_OF_CORRIDOR",
        `第 ${row.wave} 波（${row.kind}）`,
        `P = ${fixed(row.pressure, 3)} 落在走廊 [${c.min}, ${c.max}] 之外（${direction}）` +
          (row.pressure > 1
            ? `，且 P > 1 代表會漏怪，漏出比例至少 ${(row.leak * 100).toFixed(1)}%。`
            : "。"),
        "tower-defense.md §1.3",
        "MEDIUM",
      ),
    );
  }

  const half = Math.ceil(rows.length / 2);
  const rising = longestMonotoneRun(pressures, "rising");
  const falling = longestMonotoneRun(pressures, "falling");

  if (rising > half) {
    findings.push(
      finding(
        "error",
        "CURVE_MONOTONE_RISING",
        "P(n) 曲線",
        `最長單調上升區段 ${rising} 波，超過整條曲線的一半（${half}）。` +
          `單調上升的 P(n) 代表後期不可能過。這通常不是某一波的數字設錯，` +
          `而是 HP 成長率大於累積金錢的成長率。實際偏移量是 ` +
          `P(${rows.length})/P(1) = ${fixed(
            pressures[rows.length - 1]! / pressures[0]!,
            2,
          )} 倍——` +
          `注意要跟**累積金錢 G(n) 的等效成長率**比，不是跟每波收入的成長率比` +
          `（effectiveIncomeGrowth 可以算），兩者混用會高估偏移量。`,
        "tower-defense.md §2.2",
        "HIGH",
      ),
    );
  }
  if (falling > half) {
    findings.push(
      finding(
        "error",
        "CURVE_MONOTONE_FALLING",
        "P(n) 曲線",
        `最長單調下降區段 ${falling} 波，超過整條曲線的一半（${half}）。` +
          `單調下降的 P(n) 代表後期無聊——HP 成長率小於收入成長率。`,
        "tower-defense.md §2.2",
        "HIGH",
      ),
    );
  }

  const bossWaves = rows.filter((r) => r.kind === "boss");
  if (bossWaves.length > 0 && spec.dpsOverride === undefined) {
    findings.push(
      finding(
        "warning",
        "BOSS_NEEDS_SINGLE_TARGET_DPS",
        `Boss 波（第 ${bossWaves.map((r) => r.wave).join("、")} 波）`,
        `Boss 波用的是一般波次的 D(n)。AoE 塔對單一 Boss 的有效 DPS 會塌縮到單體值，` +
          `所以必須另用 D_single(n) 評估。不做這件事的後果是：AoE 導向的玩家在 Boss 波` +
          `突然卡關，而你的 P(n) 表顯示一切正常——這是塔防最常見的「表格通過但玩家卡關」原因。`,
        "tower-defense.md §6.2",
        "HIGH",
      ),
    );
  }

  const min = Math.min(...pressures);
  const max = Math.max(...pressures);

  return {
    title: "塔防 P(n) 曲線檢查",
    subtype: "tower-defense",
    findings,
    metrics: {
      waves: rows.length,
      "P_min": min,
      "P_max": max,
      "P(1)": pressures[0]!,
      [`P(${rows.length})`]: pressures[rows.length - 1]!,
      P_ratio_last_over_first: pressures[rows.length - 1]! / pressures[0]!,
      incomeGrowthPerWave: spec.income.growth,
      effectiveCumulativeGrowth: effectiveIncomeGrowth(spec.income, rows.length),
      wavesOutsideCorridor: outside.length,
      longestRisingRun: rising,
      longestFallingRun: falling,
    },
    assumptions: [
      "傷害在暴露時間內均勻施加（實際上敵人先進入部分塔的射程，DPS 是遞增的）",
      spec.dpsOverride
        ? "D(n) 由外部代入（例如貪心購買模擬），仍是最優玩家的上界"
        : `η 為定值 ${spec.eta}——塔位飽和後實際 η 會階梯下降，請改用 tower-portfolio.ts 代入 dpsOverride`,
      `覆蓋率 u = ${spec.coverage} 為粗估，實際覆蓋率因塔位而異`,
      `暴露時間 L = ${spec.exposure} 秒為定值（若允許 mazing，L 會變成玩家控制的變數）`,
      "玩家按最優順序購買，所以 P(n) 是難度的下界；實際玩家會更吃力",
    ],
    notChecked: [
      "過殺（overkill）造成的傷害浪費",
      "減速／控制效果對 L 的延長",
      "同一 H(n) 用不同的敵人數量／單體 HP 分配會產生不同的實際難度",
      "多種購買策略（新手只鋪基礎塔、直覺派只升級少數塔）——見 verification-policy.md §2.4",
      "mazing 對 L 的破壞（見 tower-defense.md §5.2）",
    ],
  };
};

export const formatWaveTable = (rows: WaveRow[], every = 1): string =>
  formatTable(
    ["波次", "G(n)", "D(n)", "H(n)", "P(n)", "類型", "走廊", "漏出"],
    rows
      .filter((r) => r.wave === 1 || r.wave % every === 0 || r.wave === rows.length)
      .map((r) => [
        r.wave,
        fixed(r.gold, 1),
        fixed(r.dps, 1),
        fixed(r.hp, 0),
        fixed(r.pressure, 3),
        r.kind,
        r.inCorridor ? "內" : "外",
        r.leak > 0 ? `${(r.leak * 100).toFixed(1)}%` : "—",
      ]),
    ["right", "right", "right", "right", "right", "left", "left", "right"],
  );
