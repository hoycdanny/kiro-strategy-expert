/**
 * 矩陣賽局的混合策略均衡與 support 檢查。
 *
 * 對應 `unit-counters.md` §4：§3 的單格判準是**必要但不充分**。真正決定 meta
 * 的是交換率乘上「對手出這個的機率」，所以矩陣可以通過 §3 的全部檢查卻仍然
 * 有裝飾單位——優勢都對著罕見單位、劣勢都對著常見單位的單位，在任何對手
 * 組成下都不值得出。
 *
 * 做法：把交換率取對數當零和收益（u(i,j) = ln E(i,j)），反倒數性質就變成
 * 反對稱（u(j,i) = −u(i,j)），可以直接解零和賽局。
 */

import {
  type CheckResult,
  type Finding,
  finding,
  supportFloor,
} from "./types.ts";
import { buildMatrix, type CounterMatrix, type MatrixOptions, type UnitStat } from "./counter-matrix.ts";
import { formatTable, fixed } from "./report.ts";

/** u(i,j) = ln E(i,j)，對角線為 0。`unit-counters.md` §4.1 */
export const logPayoff = (E: number[][]): number[][] =>
  E.map((row, i) => row.map((value, j) => (i === j ? 0 : Math.log(value))));

/**
 * 三單位反對稱矩陣的封閉解。`unit-counters.md` §4.1
 *
 * 設 1 剋 2 的強度 a、2 剋 3 的強度 b、3 剋 1 的強度 c（皆為對數值），則
 *
 *   p = (b, c, a) / (a + b + c)
 *
 * 驗證（以策略 1 為例）：0×p₁ + a×p₂ − c×p₃ = a·c/(a+b+c) − c·a/(a+b+c) = 0，
 * 三個策略收益皆為 0，確為均衡。信心等級：`HIGH`。
 */
export const solveThreeCycle = (a: number, b: number, c: number): number[] => {
  const sum = a + b + c;
  if (!(sum > 0)) {
    throw new RangeError(
      `三單位循環的強度總和必須為正，收到 a=${a} b=${b} c=${c}。` +
        `總和為零或負代表這三個單位沒有構成循環相剋。`,
    );
  }
  return [b / sum, c / sum, a / sum];
};

export interface ThreeCycle {
  /** 循環順序的單位索引，order[0] 剋 order[1] 剋 order[2] 剋 order[0]。 */
  order: [number, number, number];
  a: number;
  b: number;
  c: number;
}

/** 從 3×3 的交換率矩陣抽出循環方向與三段強度。非循環時回傳 null。 */
export const detectThreeCycle = (E: number[][]): ThreeCycle | null => {
  if (E.length !== 3) return null;
  const forward = E[0]![1]! > 1 && E[1]![2]! > 1 && E[2]![0]! > 1;
  const backward = E[0]![2]! > 1 && E[2]![1]! > 1 && E[1]![0]! > 1;
  if (forward) {
    return {
      order: [0, 1, 2],
      a: Math.log(E[0]![1]!),
      b: Math.log(E[1]![2]!),
      c: Math.log(E[2]![0]!),
    };
  }
  if (backward) {
    return {
      order: [0, 2, 1],
      a: Math.log(E[0]![2]!),
      b: Math.log(E[2]![1]!),
      c: Math.log(E[1]![0]!),
    };
  }
  return null;
};

const regretMatch = (cumRegret: number[]): number[] => {
  const positive = cumRegret.map((r) => (r > 0 ? r : 0));
  const total = positive.reduce((s, v) => s + v, 0);
  if (total <= 0) return cumRegret.map(() => 1 / cumRegret.length);
  return positive.map((v) => v / total);
};

/** util_i = Σ_j u(i,j) × p_j。均衡時所有 support 內的 util 應相等（反對稱時為 0）。 */
export const strategyUtilities = (u: number[][], p: number[]): number[] =>
  u.map((row) => row.reduce((sum, value, j) => sum + value * (p[j] ?? 0), 0));

/**
 * 一般 N 的混合策略均衡，用 regret matching 自我對打取時間平均。
 *
 * 選它的理由：雙人零和賽局的 regret matching 平均策略收斂到 Nash，實作只有
 * 十幾行、無外部依賴，且不需要線性規劃求解器。收斂率約 O(1/√T)，所以
 * `iterations` 決定精度；預設 200,000 對 support 檢查（門檻 1/(2N)）足夠。
 *
 * 三單位的結果可用 `solveThreeCycle` 的封閉解覆核——這正是本模組的測試做法。
 */
export const solveEquilibrium = (
  u: number[][],
  options: { iterations?: number } = {},
): number[] => {
  const iterations = options.iterations ?? 200_000;
  const n = u.length;
  if (n < 2) throw new RangeError("均衡求解至少需要 2 個策略");

  const cumRegret = new Array<number>(n).fill(0);
  const cumStrategy = new Array<number>(n).fill(0);

  for (let t = 0; t < iterations; t += 1) {
    const p = regretMatch(cumRegret);
    for (let i = 0; i < n; i += 1) cumStrategy[i] += p[i]!;
    const util = strategyUtilities(u, p);
    const expected = util.reduce((sum, value, i) => sum + value * p[i]!, 0);
    for (let i = 0; i < n; i += 1) cumRegret[i] += util[i]! - expected;
  }

  const total = cumStrategy.reduce((s, v) => s + v, 0);
  return cumStrategy.map((v) => v / total);
};

export interface EquilibriumResult {
  ids: string[];
  /** 均衡機率，順序對應 ids。 */
  probabilities: number[];
  /** support 下界 1/(2N)。 */
  floor: number;
  /** 三單位時附上封閉解，供覆核。 */
  closedForm?: number[];
  matrix: CounterMatrix;
}

export const equilibriumFromUnits = (
  units: UnitStat[],
  options: MatrixOptions & { iterations?: number } = {},
): EquilibriumResult => {
  const matrix = buildMatrix(units, options);
  const u = logPayoff(matrix.E);
  const probabilities = solveEquilibrium(u, { iterations: options.iterations });

  let closedForm: number[] | undefined;
  const cycle = detectThreeCycle(matrix.E);
  if (cycle) {
    const solved = solveThreeCycle(cycle.a, cycle.b, cycle.c);
    closedForm = new Array<number>(3).fill(0);
    cycle.order.forEach((unitIndex, cyclePosition) => {
      closedForm![unitIndex] = solved[cyclePosition]!;
    });
  }

  return { ids: matrix.ids, probabilities, floor: supportFloor(units.length), closedForm, matrix };
};

/**
 * support 檢查：N 個單位中每個在均衡的機率應 ≥ 1/(2N)。`unit-counters.md` §4.2
 *
 * 重要限制：這個檢查應該在**同階層、同角色的可比池**內做，不是對整棵科技樹做。
 * N 很大時 1/(2N) 會過於寬鬆（N=20 時只有 2.5%），失去篩選力。
 */
export const checkSupport = (
  units: UnitStat[],
  options: MatrixOptions & { iterations?: number } = {},
): CheckResult => {
  const result = equilibriumFromUnits(units, options);
  const findings: Finding[] = [];
  const n = units.length;

  if (result.closedForm) {
    let worst = 0;
    for (let i = 0; i < n; i += 1) {
      worst = Math.max(worst, Math.abs(result.probabilities[i]! - result.closedForm[i]!));
    }
    findings.push(
      finding(
        "info",
        "EQUILIBRIUM_CROSSCHECK",
        "求解器覆核",
        `三單位循環偵測成功，數值解與封閉解的最大差 ${worst.toExponential(2)}。` +
          `差值應遠小於 support 門檻 ${fixed(result.floor, 3)}，否則請提高 iterations。`,
        "unit-counters.md §4.1",
        "HIGH",
      ),
    );
  } else if (n === 3) {
    findings.push(
      finding(
        "warning",
        "NO_CYCLE",
        "矩陣整體",
        "三個單位但沒有構成循環相剋（不存在 A 剋 B 剋 C 剋 A 的環）。" +
          "沒有循環時通常代表有單位被支配，先看 checkMatrix 的無敵解／死單位判準。",
        "unit-counters.md §4.1",
        "HIGH",
      ),
    );
  }

  for (let i = 0; i < n; i += 1) {
    const unit = units[i]!;
    const label = unit.name ? `${unit.id}（${unit.name}）` : unit.id;
    const p = result.probabilities[i]!;
    if (p < result.floor) {
      const rowMin = result.matrix.rowMin[i]!;
      const rowMax = result.matrix.rowMax[i]!;
      findings.push(
        finding(
          "error",
          "DECORATIVE_UNIT",
          label,
          `均衡機率 ${(p * 100).toFixed(1)}% 低於門檻 1/(2N) = ${(result.floor * 100).toFixed(1)}%。` +
            `它的單格交換率可能完全健康（row_min ${fixed(rowMin, 2)}、row_max ${fixed(rowMax, 2)}），` +
            `但它剋的東西出現得不夠多——它的工作不夠常出現，所以是裝飾單位。` +
            `這是 §3 的單格判準抓不到的失衡形態。修法是提高它所剋單位的出場率，` +
            `不是直接強化它。`,
          "unit-counters.md §4.2",
          "MEDIUM",
        ),
      );
    }
  }

  if (n > 8) {
    findings.push(
      finding(
        "warning",
        "SUPPORT_POOL_TOO_WIDE",
        "檢查範圍",
        `N = ${n} 時門檻 1/(2N) 只有 ${(result.floor * 100).toFixed(1)}%，過於寬鬆。` +
          `這個檢查應在同階層、同角色的可比池內做，不是對整棵科技樹做。` +
          `請把單位分池後分別檢查。`,
        "unit-counters.md §4.2",
        "MEDIUM",
      ),
    );
  }

  const metrics: Record<string, number> = { unitCount: n, supportFloor: result.floor };
  for (let i = 0; i < n; i += 1) {
    metrics[`p(${result.ids[i]})`] = result.probabilities[i]!;
  }

  return {
    title: "均衡 support 檢查",
    subtype: "rts",
    findings,
    metrics,
    assumptions: [
      "矩陣賽局模型：一次性、同時、純策略選擇",
      "以 ln E(i,j) 作為零和收益，因此依賴反倒數性質成立（純種部隊）",
      "所有單位屬同一個可比池（同階層、同角色）",
    ],
    notChecked: [
      "科技樹的順序與前置限制（真實 RTS 的選擇有前置）",
      "轉換成本與時間（選錯可以改，但要付代價）",
      "部分資訊（偵查）對選擇分佈的影響",
      "混編部隊：均衡計算只能篩出裝飾與壟斷單位，不預測真實 meta",
    ],
  };
};

export const formatEquilibrium = (result: EquilibriumResult): string => {
  const rows = result.ids.map((id, i) => {
    const p = result.probabilities[i]!;
    const row: (string | number)[] = [
      id,
      `${(p * 100).toFixed(1)}%`,
      `${(result.floor * 100).toFixed(1)}%`,
      p >= result.floor ? "通過" : "不合格",
    ];
    if (result.closedForm) row.push(`${(result.closedForm[i]! * 100).toFixed(1)}%`);
    return row;
  });
  const headers = ["單位", "均衡機率", "門檻", "判定"];
  if (result.closedForm) headers.push("封閉解");
  return formatTable(headers, rows, ["left", "right", "right", "right", "right"]);
};
