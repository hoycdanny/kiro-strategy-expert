/**
 * 局內資源經濟：複利採集、擴張回收期、負回饋、遞減報酬、runaway、決勝點。
 *
 * 對應 `resource-economy.md` §2–§6。這裡處理的是**局內資源**；付費貨幣、
 * 抽卡、IAP 屬變現範疇，見 `kiro-economy-balancing-expert`。
 */

import {
  THRESHOLDS,
  type CheckResult,
  type Finding,
  assertPositive,
  finding,
} from "./types.ts";
import { formatTable, fixed } from "./report.ts";

/**
 * 複利採集的倍增時間　`resource-economy.md` §2.2
 *
 *   dW/dt = W × r_w / c_w  →  W(t) = W₀ × e^(t·r_w/c_w)
 *   倍增時間 = ln2 × c_w / r_w
 *
 * 信心等級：`HIGH`（連續複利模型，可自行驗算）。實際會因生產隊列離散化
 * 與建造時間略慢。
 */
export const workerDoublingTime = (input: {
  workerCost: number;
  workerYield: number;
}): number =>
  (Math.LN2 * assertPositive(input.workerCost, "workerCost")) /
  assertPositive(input.workerYield, "workerYield");

export const compoundWorkers = (input: {
  initialWorkers: number;
  workerCost: number;
  workerYield: number;
  elapsed: number;
}): number =>
  input.initialWorkers *
  Math.exp((input.elapsed * input.workerYield) / assertPositive(input.workerCost, "workerCost"));

/** T_payback = C_exp / r_exp　`resource-economy.md` §3 */
export const expansionPayback = (input: { cost: number; addedFlow: number }): number =>
  input.cost / assertPositive(input.addedFlow, "addedFlow");

export interface ExpansionVerdict {
  payback: number;
  threatTime: number;
  /** 被威脅前回收的比例。≥1 代表已完全回本。 */
  recovered: number;
  /** 餘裕秒數（正數代表回本後還有多久才被威脅）。 */
  margin: number;
  verdict: "greedy-is-correct" | "risky" | "not-viable";
}

/**
 * 擴張是否安全　`resource-economy.md` §3
 *
 *   T_payback < t_rush → 擴張近乎免費，貪是正解
 *   T_payback > t_rush → 擴張是有風險的投資
 */
export const expansionVerdict = (input: {
  payback: number;
  threatTime: number;
}): ExpansionVerdict => {
  const recovered = input.threatTime / input.payback;
  const margin = input.threatTime - input.payback;
  let verdict: ExpansionVerdict["verdict"];
  // 分界取自 §3.1 的三個範例：t_rush = 90（回收 1.8 倍）是「貪是正解」，
  // t_rush = 60（回收 1.2 倍、只剩 10 秒餘裕）已經是「有風險的決定」。
  // 所以「近乎免費」的門檻要明顯高於 1.2；取 1.5 倍。屬 MEDIUM（設計慣例）。
  if (recovered >= 1.5) verdict = "greedy-is-correct";
  else if (recovered >= 1) verdict = "risky";
  else verdict = "not-viable";
  return { payback: input.payback, threatTime: input.threatTime, recovered, margin, verdict };
};

/**
 * 固定維持費產生的軟上限　`resource-economy.md` §4.1
 *
 *   軍隊停止成長於 I = τ × A  →  A* = I / τ
 *
 * 性質：上限與收入成正比，所以保留了「發展經濟有回報」的誘因。
 * 信心等級：`HIGH`（一階平衡條件）。
 */
export const upkeepSoftCap = (input: { income: number; upkeepRate: number }): number =>
  input.income / assertPositive(input.upkeepRate, "upkeepRate");

/**
 * 4X 遞減報酬的總產出　`resource-economy.md` §4.4
 *
 *   r_total(k) = r₁ × (1 − d^k) / (1 − d)
 */
export const diminishingTotal = (input: { base: number; d: number; count: number }): number => {
  assertPositive(input.d, "d");
  if (input.d >= 1) return input.base * input.count;
  return (input.base * (1 - input.d ** input.count)) / (1 - input.d);
};

/** 第 k 座的邊際產出 = r₁ × d^(k-1)　`resource-economy.md` §4.4 */
export const marginalYield = (input: { base: number; d: number; index: number }): number =>
  input.base * input.d ** (input.index - 1);

/** 第 k 座的回收期 T_k = T₁ × (1/d)^(k-1)　`resource-economy.md` §4.4 */
export const expansionPaybackAt = (input: {
  firstPayback: number;
  d: number;
  index: number;
}): number => input.firstPayback * (1 / assertPositive(input.d, "d")) ** (input.index - 1);

/**
 * 剩餘時間內還值得擴張到第幾座　`resource-economy.md` §4.4
 *
 * 停止條件 T_k > 剩餘局內時間，解 k：
 *   T₁ × (1/d)^(k-1) ≤ R  →  k ≤ 1 + ln(R/T₁) / ln(1/d)
 *
 * 信心等級：`HIGH`（可自行驗算）。用途是反解 d：想讓帝國停在 8–10 座城市，
 * 就從這個式子回推該用多大的 d。
 */
export const maxProfitableExpansions = (input: {
  firstPayback: number;
  d: number;
  remainingTime: number;
}): number => {
  assertPositive(input.d, "d");
  if (input.d >= 1) return Number.POSITIVE_INFINITY;
  if (input.remainingTime < input.firstPayback) return 0;
  const k = 1 + Math.log(input.remainingTime / input.firstPayback) / Math.log(1 / input.d);
  return Math.floor(k);
};

/**
 * Runaway leader 的複利倍率　`resource-economy.md` §5
 *
 *   ρ_n = (1 + edgePerWin)^n
 *
 * 模型是 `HIGH`（複利算術），但 edgePerWin（每次勝利轉換成多少收入優勢）
 * 是**你的遊戲的特性，必須量測**，不是通用值。
 */
export const runawayMultiplier = (input: { edgePerWin: number; wins: number }): number =>
  (1 + input.edgePerWin) ** input.wins;

export interface DecisivePoint {
  ratio: number;
  verdict: "healthy" | "late-game-long" | "too-early";
}

/** 決勝點佔局長的比例與判讀　`resource-economy.md` §6 */
export const decisivePointRatio = (input: {
  tDecisive: number;
  tTotal: number;
}): DecisivePoint => {
  const ratio = input.tDecisive / assertPositive(input.tTotal, "tTotal");
  let verdict: DecisivePoint["verdict"];
  if (ratio >= THRESHOLDS.decisiveHealthy) verdict = "healthy";
  else if (ratio >= THRESHOLDS.decisiveTooEarly) verdict = "late-game-long";
  else verdict = "too-early";
  return { ratio, verdict };
};

export interface EconomySpec {
  subtype: "rts" | "tbs" | "4x";
  worker?: { cost: number; yield: number };
  expansion?: { cost: number; addedFlow: number; threatTime: number };
  upkeep?: { income: number; rate: number };
  diminishing?: { base: number; d: number; cityCost: number; remainingTime: number };
  runaway?: { edgePerWin: number; wins: number };
  decisive?: { tDecisive: number; tTotal: number };
  /** 是否有任何負回饋機制（維持費、容量上限、遞減報酬）。 */
  hasNegativeFeedback?: boolean;
}

export const checkEconomy = (spec: EconomySpec): CheckResult => {
  const findings: Finding[] = [];
  const metrics: Record<string, number> = {};

  if (spec.worker) {
    const doubling = workerDoublingTime({
      workerCost: spec.worker.cost,
      workerYield: spec.worker.yield,
    });
    metrics.workerDoublingTime = doubling;
    findings.push(
      finding(
        "info",
        "WORKER_DOUBLING",
        "採集複利",
        `採集者每約 ${fixed(doubling, 1)} 秒倍增（ln2 × ${spec.worker.cost} / ${spec.worker.yield}）。` +
          `這個數字解釋為什麼開局的採集者決策槓桿極高——早這麼多秒開始投資，經濟就多一倍。` +
          `也解釋為什麼必須有「最早攻擊時間」限制純經濟開局：沒有攻擊威脅時，` +
          `唯一正解是無限投資經濟。`,
        "resource-economy.md §2.2",
        "HIGH",
      ),
    );
  }

  if (spec.expansion) {
    const payback = expansionPayback(spec.expansion);
    const v = expansionVerdict({ payback, threatTime: spec.expansion.threatTime });
    metrics.expansionPayback = payback;
    metrics.expansionRecoveredAtThreat = v.recovered;

    if (v.verdict === "greedy-is-correct") {
      findings.push(
        finding(
          "warning",
          "EXPANSION_FREE",
          "擴張時機",
          `T_payback = ${fixed(payback, 1)} 秒，遠早於威脅抵達的 ${fixed(v.threatTime, 1)} 秒` +
            `（被威脅前已回收 ${fixed(v.recovered, 2)} 倍）。擴張近乎免費，所有玩家都會這樣開局，` +
            `於是開局只有一個正解、變得公式化。` +
            `三個修法入口：提高 C_exp、降低 r_exp、或縮短 t_rush（改地圖出生距離）。` +
            `注意 t_rush 是全域參數，動它要重測所有相剋的 TTC。`,
          "resource-economy.md §3.2",
          "MEDIUM",
        ),
      );
    } else if (v.verdict === "not-viable") {
      findings.push(
        finding(
          "warning",
          "EXPANSION_NOT_VIABLE",
          "擴張時機",
          `T_payback = ${fixed(payback, 1)} 秒晚於威脅抵達的 ${fixed(v.threatTime, 1)} 秒` +
            `（只回收 ${(v.recovered * 100).toFixed(0)}%）。擴張是純虧損，玩家會全部改打單基地爆兵，` +
            `地圖的空間維度就死了。`,
          "resource-economy.md §3",
          "MEDIUM",
        ),
      );
    }
  }

  if (spec.upkeep) {
    const cap = upkeepSoftCap({ income: spec.upkeep.income, upkeepRate: spec.upkeep.rate });
    metrics.upkeepSoftCap = cap;
    findings.push(
      finding(
        "info",
        "UPKEEP_SOFT_CAP",
        "維持費軟上限",
        `A* = I/τ = ${spec.upkeep.income}/${spec.upkeep.rate} = ${fixed(cap, 0)}。` +
          `上限與收入成正比，所以保留了發展經濟的誘因，只是把軍隊規模與經濟規模綁定。`,
        "resource-economy.md §4.1",
        "HIGH",
      ),
    );
  }

  if (spec.diminishing) {
    const { base, d, cityCost, remainingTime } = spec.diminishing;
    const firstPayback = cityCost / base;
    const maxCities = maxProfitableExpansions({ firstPayback, d, remainingTime });
    metrics.diminishingD = d;
    metrics.firstCityPayback = firstPayback;
    metrics.maxProfitableCities = maxCities;
    metrics.tenCityTotalMultiple = diminishingTotal({ base: 1, d, count: 10 });

    findings.push(
      finding(
        "info",
        "DIMINISHING_RETURNS",
        "遞減報酬",
        `d = ${d} 時 10 座城市的總產出是第一座的 ` +
          `${fixed(diminishingTotal({ base: 1, d, count: 10 }), 3)} 倍（不是 10 倍），` +
          `第 10 座只值第 1 座的 ${fixed(marginalYield({ base: 1, d, index: 10 }), 3)} 倍。` +
          `剩餘 ${remainingTime} 秒時最多擴張到第 ${maxCities} 座。` +
          `想讓帝國停在特定規模，就從這個式子反解 d。`,
        "resource-economy.md §4.4",
        "HIGH",
      ),
    );

    if (d >= 0.98) {
      findings.push(
        finding(
          "error",
          "DIMINISHING_TOO_WEAK",
          "遞減報酬",
          `d = ${d} 太接近 1，遞減幾乎不存在 → 玩家會無限擴張直到地圖填滿，` +
            `擴張帶來產出、產出帶來擴張的正回饋不受控。`,
          "resource-economy.md §4.4",
          "HIGH",
        ),
      );
    }
  }

  if (spec.runaway) {
    const rho = runawayMultiplier(spec.runaway);
    metrics.runawayMultiplier = rho;
    if (rho >= 1.5) {
      findings.push(
        finding(
          "warning",
          "RUNAWAY_COMPOUNDING",
          "正回饋",
          `每次勝利 +${(spec.runaway.edgePerWin * 100).toFixed(0)}% 收入優勢，` +
            `${spec.runaway.wins} 次後領先方收入是對手的 ${fixed(rho, 2)} 倍。` +
            `此時後續交戰的勝率已高到不需要技術差異，遊戲實質結束但可能還剩一半時間。` +
            `注意：edgePerWin 必須用你自己的對局數據量測，不是通用值。` +
            `修法要作用在絕對量上（維持費、遞減報酬），不要用橡皮筋機制——` +
            `策略玩家有時間觀察數字，會發現「輸的時候比較好過」並故意示弱。`,
          "resource-economy.md §5",
          "MEDIUM",
        ),
      );
    }
  }

  if (spec.decisive) {
    const dp = decisivePointRatio(spec.decisive);
    metrics.decisivePointRatio = dp.ratio;
    if (dp.verdict === "too-early") {
      findings.push(
        finding(
          "error",
          "DECISIVE_POINT_TOO_EARLY",
          "決勝點",
          `決勝點落在局長的 ${(dp.ratio * 100).toFixed(0)}%，後半場是走流程，玩家會投降或退出。` +
            `兩條修法：壓平優勢的複利（加負回饋），或縮短局長（提前終局條件）。` +
            `第二種常被忽略但通常更有效——若優勢的複利是類型的核心樂趣（4X 的帝國成長就是），` +
            `壓平它會削弱樂趣，縮短局長不會。`,
          "resource-economy.md §6",
          "MEDIUM",
        ),
      );
    } else if (dp.verdict === "late-game-long") {
      findings.push(
        finding(
          "warning",
          "DECISIVE_POINT_LATE_GAME_LONG",
          "決勝點",
          `決勝點落在局長的 ${(dp.ratio * 100).toFixed(0)}%，後段偏長，可考慮加快終局。`,
          "resource-economy.md §6",
          "MEDIUM",
        ),
      );
    }
  }

  if (spec.subtype === "4x" && spec.hasNegativeFeedback === false) {
    findings.push(
      finding(
        "error",
        "NO_NEGATIVE_FEEDBACK",
        "4X 結構",
        `4X 的結構天生是正回饋（擴張 → 更多產出 → 更多擴張）。沒有負回饋時，` +
          `決勝點會出現在局長的前 30%，剩下的時間是走完流程。` +
          `常見機制：維持成本隨規模上升、遠距離殖民地效率遞減、不滿／腐敗、AI 對領先者結盟。`,
        "resource-economy.md §4、strategy-general.md §2.4",
        "HIGH",
      ),
    );
  }

  if (spec.subtype === "rts" && spec.diminishing) {
    findings.push(
      finding(
        "warning",
        "RTS_DIMINISHING_MISAPPLIED",
        "跨子類型誤用",
        `RTS 不需要 4X 式的擴張產出遞減。RTS 的擴張本來就有天然負回饋——` +
          `分基地要分兵防守，而防守是純支出。再加一層產出遞減會讓擴張變成純虧損，` +
          `玩家全部改打單基地爆兵，地圖的空間維度就死了。RTS 的擴張限制器是可防守性，不是產出遞減。`,
        "strategy-general.md §3.3",
        "MEDIUM",
      ),
    );
  }

  return {
    title: "資源與擴張經濟檢查",
    subtype: spec.subtype,
    findings,
    metrics,
    assumptions: [
      "採集複利為連續模型；實際受生產隊列離散化與建造時間影響會略慢",
      "擴張回收期不含後續的防禦支出（防禦是純支出，會拉長實際回收期）",
      "runaway 的 edgePerWin 是輸入參數，必須用實際對局數據量測",
      "決勝點的實力指標定義由使用者提供，且同一版本內不可更改定義",
    ],
    notChecked: [
      "資源的消耗去處（sink）是否足夠——資源多到花不完是另一種失衡",
      "容量上限到達的時間佔局長的比例（建議 ≥ 70%）",
      "多資源種類之間的替代與互補關係",
    ],
  };
};

export const formatDiminishingTable = (input: {
  base: number;
  d: number;
  cityCost: number;
  count: number;
}): string => {
  const firstPayback = input.cityCost / input.base;
  const rows: (string | number)[][] = [];
  for (let k = 1; k <= input.count; k += 1) {
    rows.push([
      k,
      fixed(marginalYield({ base: input.base, d: input.d, index: k }), 3),
      fixed(diminishingTotal({ base: input.base, d: input.d, count: k }), 3),
      fixed(expansionPaybackAt({ firstPayback, d: input.d, index: k }), 1),
    ]);
  }
  return formatTable(["第 k 座", "邊際產出", "累積產出", "回收期"], rows);
};
