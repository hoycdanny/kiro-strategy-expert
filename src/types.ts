/**
 * 共用型別與判準常數。
 *
 * 這一層是引擎中立的：所有型別只描述**設計模型**，不描述任何引擎物件。
 * 每個常數都對應一份 steering 的節號，改常數前先讀那一節的理由。
 */

/** 信心等級三級制。定義見 `language-zh-tw.md` §5.1。 */
export type Confidence = "HIGH" | "MEDIUM" | "UNVERIFIED";

/** 四個子類型。核心約束差異見 `strategy-general.md` §2。 */
export type Subtype = "rts" | "tbs" | "4x" | "tower-defense";

export type Severity = "error" | "warning" | "info";

/**
 * 單一檢查結果。
 *
 * `code` 是穩定的機器碼，供腳本與回歸測試比對；`reference` 一律指向
 * steering 的檔名與節號，讓使用者能讀到判準的推導理由。
 */
export interface Finding {
  severity: Severity;
  code: string;
  subject: string;
  message: string;
  confidence: Confidence;
  reference: string;
}

/** 一組檢查的完整輸出。`assumptions` 是必填——沒有假設清單的報告無法判讀。 */
export interface CheckResult {
  title: string;
  subtype: Subtype | "any";
  findings: Finding[];
  metrics: Record<string, number>;
  /** 本次計算所依據的模型假設。對應 `verification-policy.md` §5 的第一項。 */
  assumptions: string[];
  /** 本次**沒有**檢查的失衡形態。對應 `verification-policy.md` §5 的第五項。 */
  notChecked: string[];
}

/** 閉區間走廊。 */
export interface Corridor {
  min: number;
  max: number;
}

export const inCorridor = (value: number, c: Corridor): boolean =>
  value >= c.min && value <= c.max;

/**
 * 設計走廊常數。
 *
 * 全部屬 `MEDIUM`：有推導理由的設計慣例，不是定理。理由寫在對應的
 * steering 節號裡；你的遊戲前提不同就該改這裡，並在報告中說明改了什麼。
 */
export const CORRIDORS = {
  /** 交換率健康區間。`unit-counters.md` §3.3 */
  exchangeRate: { min: 0.8, max: 1.2 } as Corridor,
  /** 塔防一般波次壓力比。`tower-defense.md` §1.3 */
  pressureNormal: { min: 0.6, max: 0.85 } as Corridor,
  /** 塔防難關波次壓力比。`tower-defense.md` §1.3 */
  pressureHard: { min: 0.85, max: 0.95 } as Corridor,
  /** 塔防 Boss 波壓力比。需另用 D_single 評估，見 `tower-defense.md` §6.2 */
  pressureBoss: { min: 0.9, max: 1.0 } as Corridor,
  /** AI 難度目標勝率。`ai-opponent.md` §4.4 */
  winRateEasy: { min: 0.75, max: 0.9 } as Corridor,
  winRateNormal: { min: 0.45, max: 0.6 } as Corridor,
  winRateHard: { min: 0.2, max: 0.35 } as Corridor,
  winRateExtreme: { min: 0.05, max: 0.15 } as Corridor,
} as const;

/** 單點門檻常數。等級與理由同 CORRIDORS。 */
export const THRESHOLDS = {
  /** row_min ≥ 此值視為實質無敵解（含容忍帶）。`unit-counters.md` §3.1 */
  dominantRowMin: 0.95,
  /** row_max ≤ 此值視為死單位。`unit-counters.md` §3.2 */
  deadRowMax: 1.0,
  /** 單位需要有 ≥ 此值的工作對象。`unit-counters.md` §3.3 */
  hasJob: 1.2,
  /** 單位需要有 ≤ 此值的天敵。`unit-counters.md` §3.3 */
  hasPredator: 0.8,
  /** IGOUGO 可接受的單回合殺傷率上界。`turn-structure.md` §1.2 */
  lethalityAcceptable: 0.15,
  /** 超過此殺傷率，先手優勢會在 3 回合內定勝負。`turn-structure.md` §1.2 */
  lethalityDecisive: 0.25,
  /** 先手勝率差的競技可接受上界。`turn-structure.md` §3.3 */
  firstPlayerCompetitive: 0.02,
  /** 先手勝率差超過此值需要結構性補償。`turn-structure.md` §3.3 */
  firstPlayerStructural: 0.05,
  /** AI 資源加成的保守上界。`ai-opponent.md` §4.2 */
  aiBonusSafe: 1.15,
  /** 超過此加成任何會看單位數的玩家都會察覺。`ai-opponent.md` §4.2 */
  aiBonusObvious: 1.35,
  /** 相鄰難度勝率差的上界（百分點以小數表示）。`verification-policy.md` §2.5 */
  ladderStepMax: 0.3,
  /** 決勝點佔局長的健康下界。`resource-economy.md` §6 */
  decisiveHealthy: 0.7,
  /** 決勝點佔局長低於此值代表後半場是走流程。`resource-economy.md` §6 */
  decisiveTooEarly: 0.5,
  /** 偵查成本佔當時軍隊價值的建議上界。`map-and-vision.md` §2.2 */
  scoutCostShare: 0.1,
  /** 等資源對戰的預設預算，僅為 `unit-counters.md` §2 範例的預設值。 */
  defaultBudget: 600,
} as const;

/** 均衡 support 的下界：1/(2N)。`unit-counters.md` §4.2 */
export const supportFloor = (unitCount: number): number => 1 / (2 * unitCount);

export const finding = (
  severity: Severity,
  code: string,
  subject: string,
  message: string,
  reference: string,
  confidence: Confidence = "MEDIUM",
): Finding => ({ severity, code, subject, message, confidence, reference });

/** 是否有任何 error 級發現。 */
export const hasErrors = (r: CheckResult): boolean =>
  r.findings.some((f) => f.severity === "error");

/** 四捨五入到指定小數位，用於輸出對齊，不用於中間計算。 */
export const round = (value: number, digits = 4): number => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

export const assertPositive = (value: number, name: string): number => {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} 必須是正的有限數，收到 ${String(value)}`);
  }
  return value;
};

export const assertNonNegative = (value: number, name: string): number => {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} 必須是非負的有限數，收到 ${String(value)}`);
  }
  return value;
};
