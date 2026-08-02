/**
 * 兵種相剋矩陣：交換率計算與三個可計算的失衡判準。
 *
 * 公式與判準完全對應 `unit-counters.md` §1–§3。適用於有適應性對手的子類型
 * （RTS／回合制／4X）。**塔防沒有相剋矩陣這個結構**，對應的效率分析在
 * `tower-portfolio.ts`（依據 `tower-defense.md` §4、§7）。
 *
 * 模型假設（決定結果，必須隨結論一起輸出）——`unit-counters.md` §1.1：
 *   - 雙方各用相同資源額 C 購買同一種單位
 *   - 全軍同時開火，戰損不減少剩餘部隊的 DPS（平方律上界）
 *   - 無位置、射程、速度、AoE、微操因素
 */

import {
  type CheckResult,
  type Finding,
  THRESHOLDS,
  assertPositive,
  finding,
} from "./types.ts";
import { formatTable, fixed, padEndWide, padStartWide } from "./report.ts";

export interface UnitStat {
  id: string;
  name?: string;
  /** 單位成本。決定等資源下的部隊規模。 */
  cost: number;
  hp: number;
  dps: number;
  speed?: number;
  range?: number;
  /**
   * 對特定目標的 DPS 覆寫，用來表達傷害類型加成。
   * 例如長槍對騎兵 ×2.5：`{ "C": 20 }`（不是倍率，是覆寫後的 DPS 值）。
   */
  dpsVs?: Record<string, number>;
  /**
   * 非戰鬥價值來源（偵查、運輸、建造、區域壓制）。
   * 申報後該單位免除「死單位」判準，但**必須明說價值來源**，
   * 否則就是拿「它有別的用途」當免除檢查的藉口。`unit-counters.md` §3.2
   */
  nonCombatRole?: string;
  /**
   * 這個單位為什麼無法拒戰（它有必須攻擊或固守的目標）。
   *
   * `unit-counters.md` §5.3 的速度檢查有一個例外：「若 i 比 j 慢且 **j 無固守理由**，
   * 這個相剋不成立」。所以慢速反制者仍然有效的前提是**獵物必須交戰**。
   * 填在**獵物**身上，並寫出理由（例如「主要價值是襲擊採集者，必須進入基地」）。
   */
  mustEngageReason?: string;
}

export interface Squad {
  unit: UnitStat;
  count: number;
  totalHp: number;
  /** 對指定目標的全軍 DPS（含 dpsVs 覆寫）。 */
  dpsAgainst: (targetId: string) => number;
}

export interface MatrixOptions {
  /** 等資源對戰的預算 C。預設 600（`unit-counters.md` §2 範例值）。 */
  budget?: number;
}

export interface CounterMatrix {
  ids: string[];
  units: UnitStat[];
  budget: number;
  /** E[i][j] = E(行 i 攻, 列 j 守)。對角線為 NaN。 */
  E: number[][];
  rowMin: number[];
  rowMax: number[];
  /** row_min 的來源列索引，用於指出「天敵是誰」。 */
  rowMinAgainst: number[];
  rowMaxAgainst: number[];
}

/** 等資源下的部隊規模。單位不可分割，所以取下界。 */
export const buildSquad = (unit: UnitStat, budget: number): Squad => {
  assertPositive(unit.cost, `${unit.id}.cost`);
  assertPositive(unit.hp, `${unit.id}.hp`);
  assertPositive(budget, "budget");
  const count = Math.floor(budget / unit.cost);
  if (count < 1) {
    throw new RangeError(
      `預算 ${budget} 買不到一隻 ${unit.id}（成本 ${unit.cost}）。請提高 budget。`,
    );
  }
  return {
    unit,
    count,
    totalHp: count * unit.hp,
    dpsAgainst: (targetId: string) => count * (unit.dpsVs?.[targetId] ?? unit.dps),
  };
};

/** T(X→Y) = HP_total(Y) / DPS_total(X)　`unit-counters.md` §1.1 */
export const timeToKill = (
  attacker: UnitStat,
  defender: UnitStat,
  budget: number = THRESHOLDS.defaultBudget,
): number => {
  const atk = buildSquad(attacker, budget);
  const def = buildSquad(defender, budget);
  const dps = atk.dpsAgainst(defender.id);
  assertPositive(dps, `${attacker.id} 對 ${defender.id} 的 DPS`);
  return def.totalHp / dps;
};

/**
 * E(A,B) = T(B→A) / T(A→B)　`unit-counters.md` §1.1
 *
 * 這個定義自動滿足反倒數性質 E(B,A) = 1/E(A,B)，所以手填矩陣時的
 * 一致性錯誤在這裡不可能發生。
 */
export const exchangeRate = (
  a: UnitStat,
  b: UnitStat,
  budget: number = THRESHOLDS.defaultBudget,
): number => timeToKill(b, a, budget) / timeToKill(a, b, budget);

export const buildMatrix = (
  units: UnitStat[],
  options: MatrixOptions = {},
): CounterMatrix => {
  if (units.length < 2) {
    throw new RangeError("相剋矩陣至少需要 2 個單位");
  }
  const seen = new Set<string>();
  for (const u of units) {
    if (seen.has(u.id)) throw new RangeError(`單位 id 重複：${u.id}`);
    seen.add(u.id);
  }

  const budget = options.budget ?? THRESHOLDS.defaultBudget;
  const n = units.length;
  const ids = units.map((u) => u.id);
  const E: number[][] = [];

  for (let i = 0; i < n; i += 1) {
    const row: number[] = [];
    for (let j = 0; j < n; j += 1) {
      row.push(i === j ? Number.NaN : exchangeRate(units[i]!, units[j]!, budget));
    }
    E.push(row);
  }

  const rowMin: number[] = [];
  const rowMax: number[] = [];
  const rowMinAgainst: number[] = [];
  const rowMaxAgainst: number[] = [];

  for (let i = 0; i < n; i += 1) {
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let minAt = -1;
    let maxAt = -1;
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const value = E[i]![j]!;
      if (value < min) {
        min = value;
        minAt = j;
      }
      if (value > max) {
        max = value;
        maxAt = j;
      }
    }
    rowMin.push(min);
    rowMax.push(max);
    rowMinAgainst.push(minAt);
    rowMaxAgainst.push(maxAt);
  }

  return { ids, units, budget, E, rowMin, rowMax, rowMinAgainst, rowMaxAgainst };
};

/** 反倒數性質的自我檢查。矩陣由公式生成時應恆成立；用來抓手改資料的錯誤。 */
export const reciprocityError = (m: CounterMatrix): number => {
  let worst = 0;
  for (let i = 0; i < m.ids.length; i += 1) {
    for (let j = i + 1; j < m.ids.length; j += 1) {
      const product = m.E[i]![j]! * m.E[j]![i]!;
      worst = Math.max(worst, Math.abs(product - 1));
    }
  }
  return worst;
};

/**
 * 三個可計算的失衡判準　`unit-counters.md` §3
 *
 *   row_min(i) ≥ 0.95 → 無敵解（實質從不虧損）
 *   row_max(i) ≤ 1.00 → 死單位（從不獲利）
 *   缺 ≥1.2 的工作對象 → 無存在理由
 *   缺 ≤0.8 的天敵     → 安全的萬用選擇（比純無敵解更常見也更難察覺）
 */
export const checkMatrix = (
  units: UnitStat[],
  options: MatrixOptions = {},
): CheckResult => {
  const m = buildMatrix(units, options);
  const findings: Finding[] = [];
  const n = m.ids.length;

  const recip = reciprocityError(m);
  if (recip > 1e-9) {
    findings.push(
      finding(
        "warning",
        "MATRIX_RECIPROCITY",
        "矩陣整體",
        `反倒數性質偏差 ${recip.toExponential(2)}。E(A,B)×E(B,A) 應恆為 1；` +
          `偏差代表資料被手改過，或部隊為混編（此時矩陣模型不適用，改用模擬）。`,
        "unit-counters.md §1.2",
        "HIGH",
      ),
    );
  }

  for (let i = 0; i < n; i += 1) {
    const unit = m.units[i]!;
    const label = unit.name ? `${unit.id}（${unit.name}）` : unit.id;
    const min = m.rowMin[i]!;
    const max = m.rowMax[i]!;
    const predator = m.ids[m.rowMinAgainst[i]!] ?? "—";
    const prey = m.ids[m.rowMaxAgainst[i]!] ?? "—";

    if (min >= THRESHOLDS.dominantRowMin) {
      findings.push(
        finding(
          "error",
          "DOMINANT_UNIT",
          label,
          `row_min = ${fixed(min, 3)} ≥ ${THRESHOLDS.dominantRowMin}，它從不虧損 → 無敵解。` +
            `對手的最佳反應塌縮成「永遠出它」，相剋系統實際上不存在。` +
            `修法是給它一個天敵（把某個單位對它的交換率壓到 ${THRESHOLDS.hasPredator} 以下），` +
            `不是全面砍它的數值——調低 5% 傷害不會修好它，因為它仍然不虧。`,
          "unit-counters.md §3.1",
          "HIGH",
        ),
      );
    } else if (min > THRESHOLDS.hasPredator) {
      findings.push(
        finding(
          "warning",
          "NO_PREDATOR",
          label,
          `row_min = ${fixed(min, 3)}（最差對手 ${predator}）沒有低於 ${THRESHOLDS.hasPredator}，` +
            `它沒有真正的天敵 → 安全的萬用選擇。玩家的理性選擇是「不確定對手出什麼就出它」，` +
            `於是相剋系統在多數對局中不被使用。每一格看起來都不誇張，所以這比純無敵解更難察覺。` +
            `砍它的傷害無效（所有格子等比下降，row_min 仍接近 1），要讓某個單位對它有明確優勢。`,
          "unit-counters.md §3.3",
          "MEDIUM",
        ),
      );
    }

    if (max <= THRESHOLDS.deadRowMax) {
      if (unit.nonCombatRole) {
        findings.push(
          finding(
            "info",
            "DEAD_UNIT_EXEMPT",
            label,
            `row_max = ${fixed(max, 3)} ≤ ${THRESHOLDS.deadRowMax}，戰鬥上從不獲利，` +
              `但已申報非戰鬥價值：「${unit.nonCombatRole}」。` +
              `這個豁免只在該價值真的存在時成立——請確認它有被驗證，不要當成免除檢查的藉口。`,
            "unit-counters.md §3.2",
            "MEDIUM",
          ),
        );
      } else {
        findings.push(
          finding(
            "error",
            "DEAD_UNIT",
            label,
            `row_max = ${fixed(max, 3)} ≤ ${THRESHOLDS.deadRowMax}，它從不獲利 → 永遠不該被生產。` +
              `這有兩種可能的意義，必須分辨：(1) 它真的是廢的 → 調數值；` +
              `(2) 模型漏掉了它存在的理由（通常是射程或速度）→ 補模型並用模擬驗證。` +
              `看到 row_max ≤ 1 就直接加傷害，會讓它在能被追上時也變強。`,
            "unit-counters.md §3.2",
            "HIGH",
          ),
        );
      }
    } else if (max < THRESHOLDS.hasJob) {
      findings.push(
        finding(
          "warning",
          "NO_CLEAR_JOB",
          label,
          `row_max = ${fixed(max, 3)}（最佳對手 ${prey}）未達 ${THRESHOLDS.hasJob}，` +
            `它沒有明確的工作。交換率在 0.9–1.1 之間的差異會被微操與陣型蓋掉，` +
            `玩家不會為這個幅度改變決策。`,
          "unit-counters.md §3.3",
          "MEDIUM",
        ),
      );
    }

    /** 速度檢查：反制者比獵物慢時，紙面交換率無法實現。`unit-counters.md` §5.3 */
    for (let j = 0; j < n; j += 1) {
      if (i === j) continue;
      const value = m.E[i]![j]!;
      const target = m.units[j]!;
      if (
        value > THRESHOLDS.hasJob &&
        unit.speed !== undefined &&
        target.speed !== undefined &&
        unit.speed < target.speed
      ) {
        if (target.mustEngageReason) {
          findings.push(
            finding(
              "info",
              "PAPER_COUNTER_EXEMPT",
              `${unit.id} → ${target.id}`,
              `${unit.id} 速度 ${unit.speed} 低於 ${target.id} 的 ${target.speed}，` +
                `本來無法強迫交戰，但 ${target.id} 已申報無法拒戰的理由：` +
                `「${target.mustEngageReason}」。` +
                `這個豁免完全建立在該理由成立之上——若 ${target.id} 在實戰中可以` +
                `不進入 ${unit.id} 的射程就達成目的，這個相剋仍然只存在於紙上。`,
              "unit-counters.md §5.3",
              "MEDIUM",
            ),
          );
        } else {
          findings.push(
            finding(
              "warning",
              "PAPER_COUNTER",
              `${unit.id} → ${target.id}`,
              `E = ${fixed(value, 3)} 是有效相剋，但 ${unit.id} 速度 ${unit.speed} ` +
                `低於 ${target.id} 的 ${target.speed}，無法強迫交戰。` +
                `除非 ${target.id} 有必須固守的目標（用 mustEngageReason 申報），` +
                `這個相剋只存在於紙上。`,
              "unit-counters.md §5.3",
              "MEDIUM",
            ),
          );
        }
      }
    }
  }

  const metrics: Record<string, number> = {
    unitCount: n,
    budget: m.budget,
    reciprocityError: recip,
  };
  for (let i = 0; i < n; i += 1) {
    metrics[`row_min(${m.ids[i]})`] = m.rowMin[i]!;
    metrics[`row_max(${m.ids[i]})`] = m.rowMax[i]!;
  }

  return {
    title: "相剋矩陣失衡檢查",
    subtype: "rts",
    findings,
    metrics,
    assumptions: [
      `等資源對戰，雙方預算各 ${m.budget}`,
      "全軍同時開火，戰損不減少剩餘部隊 DPS（平方律，交換率的上界）",
      "無位置、射程、AoE、過殺、治療、微操因素",
      "部隊為純種而非混編（混編時反倒數性質失效，必須改用模擬）",
    ],
    notChecked: [
      "均衡 support（單格健康仍可能有裝飾單位）——用 equilibrium.ts 檢查",
      "TTC：相剋在實戰中來不來得及——用 ttc.ts 檢查",
      "混編組成 vs 組成的交換率——需要模擬，見 verification-policy.md §2.2",
      "微操依賴度：高操作水準下的平衡，模擬與矩陣都無法涵蓋",
    ],
  };
};

/**
 * 矩陣的等寬輸出。用 code block 而非 Markdown 表格，理由見
 * `language-zh-tw.md` §4.4：讀 row_min／row_max 需要嚴格對齊。
 */
export const formatMatrix = (m: CounterMatrix): string => {
  const cellWidth = Math.max(6, ...m.ids.map((id) => id.length + 1));
  const labelWidth = Math.max(6, ...m.ids.map((id) => id.length)) + 2;

  const header =
    padEndWide("攻\\守", labelWidth) +
    m.ids.map((id) => padStartWide(id, cellWidth)).join("") +
    "  | " +
    padStartWide("row_min", 8) +
    padStartWide("row_max", 10);

  const lines = [header];
  for (let i = 0; i < m.ids.length; i += 1) {
    const cells = m.E[i]!.map((value, j) =>
      padStartWide(i === j ? "—" : fixed(value, 2), cellWidth),
    ).join("");
    lines.push(
      padEndWide(m.ids[i]!, labelWidth) +
        cells +
        "  | " +
        padStartWide(fixed(m.rowMin[i]!, 2), 8) +
        padStartWide(fixed(m.rowMax[i]!, 2), 10),
    );
  }
  return lines.join("\n");
};

/** 部隊規模摘要，用來覆核交換率的中間值（`language-zh-tw.md` §4.3）。 */
export const formatSquadTable = (m: CounterMatrix): string =>
  formatTable(
    ["單位", "成本", "數量", "總HP", "基礎DPS"],
    m.units.map((u) => {
      const squad = buildSquad(u, m.budget);
      return [u.id, u.cost, squad.count, squad.totalHp, squad.count * u.dps];
    }),
  );
