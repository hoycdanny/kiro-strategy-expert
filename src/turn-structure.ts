/**
 * 回合制：alpha strike 的量化、先後手優勢的量測、行動點決策廣度。
 *
 * 對應 `turn-structure.md` §1–§3。
 *
 * 核心主張：**先後手優勢是結構問題，不是數值問題。** 它來自行動順序本身，
 * 調整單位數值只能補償不能消除。所以順序是先量測、再補償，不能反過來。
 *
 * 而「先手優勢」與「alpha strike」的修法不同，所以兩者必須一起量：只量 Δ
 * 不量 L，可能選錯補償手段（`verification-policy.md` §2.3）。
 */

import {
  THRESHOLDS,
  type CheckResult,
  type Finding,
  assertPositive,
  finding,
} from "./types.ts";
import { formatTable, fixed } from "./report.ts";

export interface AlphaStrikeRound {
  round: number;
  /** 先手方回合結束時的剩餘戰力（開局為 1）。 */
  first: number;
  /** 後手方回合結束時的剩餘戰力。 */
  second: number;
  /** first / second。 */
  ratio: number;
}

/**
 * IGOUGO 的 alpha strike 逐回合追蹤　`turn-structure.md` §1.1
 *
 * 定義單回合殺傷率 L = 一方全軍一輪的總傷害 / 對方全軍總 HP，
 * 並假設戰力與可造成的傷害成正比。**傷害由出手方的剩餘戰力決定**，
 * 所以先手在回合內先削弱對手，對手回擊時已經變弱：
 *
 *   先手出手：second −= L × first    （用先手當時的戰力）
 *   後手出手：first  −= L × second   （用後手被削弱後的戰力）
 *
 * 這個順序就是 alpha strike 的來源。信心等級：`HIGH`（純算術，可對照
 * `turn-structure.md` §1.1 的逐步中間值驗算；該節的表格有四捨五入到小數三位，
 * 所以後段回合的比率會與本函式的精確值差約 0.002）。
 *
 * 模型忽略了單位是離散的（實際上死一隻損失一整份輸出，發散會更快）。
 */
export const alphaStrikeTrace = (input: {
  lethality: number;
  rounds: number;
}): AlphaStrikeRound[] => {
  const L = input.lethality;
  if (!(L > 0 && L < 1)) {
    throw new RangeError(`lethality 必須落在 (0, 1)，收到 ${L}`);
  }
  let first = 1;
  let second = 1;
  const out: AlphaStrikeRound[] = [];

  for (let round = 1; round <= input.rounds; round += 1) {
    second -= L * first;

    // 後手被消滅後就不再造成傷害。少了這個 clamp，負的 second 會透過
    // `first -= L * second` 反向治療先手方，戰力曲線會在殲滅回合之後回升。
    if (second <= 0) {
      out.push({ round, first, second: 0, ratio: Number.POSITIVE_INFINITY });
      break;
    }

    first -= L * second;

    if (first <= 0) {
      out.push({ round, first: 0, second, ratio: 0 });
      break;
    }

    out.push({ round, first, second, ratio: first / second });
  }

  return out;
};

/** 先手戰力優勢達到 threshold 倍的最早回合。找不到時回傳 null。 */
export const roundsToDecisive = (input: {
  lethality: number;
  threshold?: number;
  maxRounds?: number;
}): number | null => {
  const threshold = input.threshold ?? 2;
  const trace = alphaStrikeTrace({
    lethality: input.lethality,
    rounds: input.maxRounds ?? 50,
  });
  for (const row of trace) {
    if (row.ratio >= threshold) return row.round;
  }
  return null;
};

export type LethalityVerdict = "acceptable" | "marginal" | "decisive";

/**
 * 判準　`turn-structure.md` §1.2
 *
 *   L ≤ 0.15 → IGOUGO 可接受
 *   L > 0.25 → 先手優勢會在 3 個回合內決定勝負
 *
 * 若 L 無法降低（遊戲核心就是高殺傷的戰術對決），就不該用 IGOUGO，
 * 該改用交替啟動（alternate activation）。
 */
export const lethalityVerdict = (lethality: number): LethalityVerdict => {
  if (lethality <= THRESHOLDS.lethalityAcceptable) return "acceptable";
  if (lethality <= THRESHOLDS.lethalityDecisive) return "marginal";
  return "decisive";
};

/**
 * IGOUGO 的先手打擊量與軍隊規模成正比，交替啟動只與每次啟動的單位數成正比。
 * `turn-structure.md` §1.3
 *
 * 推論：**IGOUGO 的先手優勢隨軍隊規模成長。** 6 隻單位的小戰鬥沒問題，
 * 同樣的規則用在 30 隻單位的戰役上，先手優勢會大得多。所以要在**最大規模**
 * 下量測，不是在教學關量測。
 */
export const alphaStrikeExposure = (input: {
  structure: "igougo" | "alternate-activation";
  armySize: number;
  unitsPerActivation?: number;
}): number =>
  input.structure === "igougo" ? input.armySize : (input.unitsPerActivation ?? 1);

export interface FirstPlayerResult {
  games: number;
  winRate: number;
  /** Δ = 先手勝率 − 0.5 */
  delta: number;
  /** 95% 信賴區間半寬。 */
  ci95: number;
  verdict: "competitive-ok" | "casual-ok" | "needs-structural-compensation";
  /** Δ 是否大於統計雜訊（|Δ| > ci95）。false 代表樣本不足以下結論。 */
  significant: boolean;
}

/**
 * 先後手勝率差　`turn-structure.md` §3
 *
 * 必要條件（三個都要滿足，否則量到的不是先手優勢）：
 *   1. 雙方同陣營、同單位、同初始配置（對稱鏡像）
 *   2. 雙方用同一套 AI 策略
 *   3. 配對設計：每個場景跑兩次，交換先後手
 */
export const firstPlayerAdvantage = (input: {
  firstPlayerWins: number;
  games: number;
}): FirstPlayerResult => {
  const games = assertPositive(input.games, "games");
  const winRate = input.firstPlayerWins / games;
  const delta = winRate - 0.5;
  const ci95 = 1.96 * Math.sqrt((winRate * (1 - winRate)) / games);
  const magnitude = Math.abs(delta);
  // 走廊是閉區間（文件寫「Δ ≤ 0.02 競技可接受」），但 delta 是兩個浮點數相減的
  // 結果，剛好等於門檻時會因表示誤差落到界外。加 1e-9 容差讓行為符合文件。
  const epsilon = 1e-9;
  let verdict: FirstPlayerResult["verdict"];
  if (magnitude <= THRESHOLDS.firstPlayerCompetitive + epsilon) verdict = "competitive-ok";
  else if (magnitude <= THRESHOLDS.firstPlayerStructural + epsilon) verdict = "casual-ok";
  else verdict = "needs-structural-compensation";
  return { games, winRate, delta, ci95, verdict, significant: magnitude > ci95 };
};

/**
 * 比例估計的樣本量　`turn-structure.md` §3.2
 *
 *   n ≥ z² × p(1−p) / ε²
 *
 * p = 0.5 是最壞情況（變異數最大）。注意精度加倍要付四倍成本（√n 的必然結果），
 * 所以先決定「多小的 Δ 你會忽略」，再算 n，不要憑感覺跑一萬局。
 *
 * 樣本量的完整推導屬通用模擬方法論，見 `kiro-economy-balancing-expert` 的
 * `simulation-methodology.md` §6.2；本模組只提供代入用的實作。
 */
export const requiredSampleSize = (input: {
  epsilon: number;
  p?: number;
  z?: number;
}): number => {
  const p = input.p ?? 0.5;
  const z = input.z ?? 1.96;
  const epsilon = assertPositive(input.epsilon, "epsilon");
  return Math.ceil((z ** 2 * p * (1 - p)) / epsilon ** 2);
};

/**
 * 單回合的可能計畫數 ≈ actionsPerUnit ^ units　`turn-structure.md` §2.1
 *
 * 這不是要精算的數字，是要意識到的量級：單位數的線性成長會讓決策空間
 * 指數成長。所以回合制的單位規模上限比 RTS 低得多，不是因為效能，
 * 是因為玩家的認知負荷。
 *
 * 算術是 `HIGH`，但「多少種算太多」是關於人類認知的斷言，屬 `UNVERIFIED`，
 * 必須實測。
 */
export const planCombinations = (input: {
  units: number;
  actionsPerUnit: number;
}): number => input.actionsPerUnit ** input.units;

export interface TurnSpec {
  structure: "igougo" | "alternate-activation" | "initiative";
  /** 單回合殺傷率 L。 */
  lethality: number;
  /** 最大軍隊規模（要用最大值，不是教學關的規模）。 */
  armySize?: number;
  unitsPerActivation?: number;
  /** AP 是否可進位。可進位會提高有效 L。 */
  apCarryover?: "none" | "capped" | "unlimited";
  /** 主動權是否決定行動次數（而非只是順序）。 */
  initiativeAffectsFrequency?: boolean;
  /** 每回合 AP 是否隨機。 */
  randomAp?: boolean;
  actionsPerUnit?: number;
  /** 實測的先後手數據。 */
  measured?: { firstPlayerWins: number; games: number };
  /** 目標偵測精度，用於算需要幾局。 */
  targetEpsilon?: number;
}

export const checkTurnStructure = (spec: TurnSpec): CheckResult => {
  const findings: Finding[] = [];
  const metrics: Record<string, number> = { lethality: spec.lethality };

  const verdict = lethalityVerdict(spec.lethality);
  const decisiveRound = roundsToDecisive({ lethality: spec.lethality });
  if (decisiveRound !== null) metrics.roundsTo2xAdvantage = decisiveRound;

  if (spec.structure === "igougo" && verdict === "decisive") {
    findings.push(
      finding(
        "error",
        "ALPHA_STRIKE_DECISIVE",
        "IGOUGO 結構",
        `L = ${fixed(spec.lethality, 3)} > ${THRESHOLDS.lethalityDecisive}，` +
          `先手戰力優勢在第 ${decisiveRound ?? "?"} 回合就達 2 倍，實質已定勝負。` +
          `若 L 無法降低（遊戲核心就是高殺傷的戰術對決），就不該用 IGOUGO，` +
          `該改用交替啟動——它把先手打擊量從「全軍」壓到「每次啟動的單位數」。`,
        "turn-structure.md §1.1、§1.2",
        "HIGH",
      ),
    );
  } else if (spec.structure === "igougo" && verdict === "marginal") {
    findings.push(
      finding(
        "warning",
        "ALPHA_STRIKE_MARGINAL",
        "IGOUGO 結構",
        `L = ${fixed(spec.lethality, 3)} 超過建議上界 ${THRESHOLDS.lethalityAcceptable}` +
          `但未達 ${THRESHOLDS.lethalityDecisive}。先手優勢仍在擴大，只是慢一些。` +
          `建議用你自己的 L 重跑 alphaStrikeTrace 看發散速度是否可接受。`,
        "turn-structure.md §1.2",
        "MEDIUM",
      ),
    );
  }

  if (spec.structure === "igougo" && spec.armySize !== undefined && spec.armySize >= 20) {
    findings.push(
      finding(
        "warning",
        "IGOUGO_SCALES_WITH_ARMY",
        `軍隊規模 ${spec.armySize}`,
        `IGOUGO 的先手打擊量與軍隊規模成正比，所以先手優勢隨規模成長。` +
          `「小規模戰術遊戲用 IGOUGO 沒問題」不能推論到大規模戰役。` +
          `請在最大單位規模下量測 Δ，不是在教學關量測。`,
        "turn-structure.md §1.3",
        "MEDIUM",
      ),
    );
  }

  if (spec.structure === "igougo" && spec.apCarryover === "unlimited") {
    findings.push(
      finding(
        "error",
        "AP_CARRYOVER_WITH_IGOUGO",
        "AP 進位",
        `AP 無上限進位會讓有效 L 趨近 1，與 IGOUGO 是危險組合——玩家可以蓄力後` +
          `一次全軍爆發。採用 IGOUGO 時 AP 應該不可進位或設緊的上限。`,
        "turn-structure.md §2.2",
        "HIGH",
      ),
    );
  } else if (spec.structure === "igougo" && spec.apCarryover === "capped") {
    findings.push(
      finding(
        "info",
        "AP_CARRYOVER_RAISES_LETHALITY",
        "AP 進位",
        `可進位（有上限）會提高單回合殺傷率 L。請用蓄力後的最大爆發量重算 L，` +
          `不要用平均值。`,
        "turn-structure.md §2.2",
        "MEDIUM",
      ),
    );
  }

  if (spec.structure === "initiative" && spec.initiativeAffectsFrequency) {
    findings.push(
      finding(
        "error",
        "INITIATIVE_AFFECTS_FREQUENCY",
        "主動權",
        `主動權決定行動次數（而非只是順序）時，速度變成超線性價值——速度加倍` +
          `等於輸出加倍加上先手。這極容易產生無敵解。` +
          `建議主動權只決定順序；若要讓速度影響行動次數，成本要明顯高於線性。`,
        "turn-structure.md §1.4",
        "MEDIUM",
      ),
    );
  }

  if (spec.randomAp) {
    findings.push(
      finding(
        "warning",
        "RANDOM_AP",
        "隨機 AP",
        `隨機 AP 攻擊回合制的核心樂趣：回合制的吸引力在於可以精確規劃，` +
          `隨機 AP 讓規劃在執行前就失效，違反「勝負必須可歸因」原則。` +
          `要增加變化，優先用隨機的初始條件（敵人配置、地形、任務目標）或` +
          `有徵兆的外部事件，不要用隨機的行動能力。`,
        "turn-structure.md §2.3、strategy-general.md §4.2",
        "MEDIUM",
      ),
    );
  }

  if (spec.armySize !== undefined && spec.actionsPerUnit !== undefined) {
    const combos = planCombinations({
      units: spec.armySize,
      actionsPerUnit: spec.actionsPerUnit,
    });
    metrics.planCombinations = combos;
    if (combos > 1e6) {
      findings.push(
        finding(
          "warning",
          "DECISION_BREADTH",
          "決策廣度",
          `${spec.armySize} 隻單位 × 每隻 ${spec.actionsPerUnit} 種動作 ≈ ` +
            `${combos.toExponential(2)} 種組合。回合制沒有時間壓力，決策廣度必須靠規則限制，` +
            `否則玩家陷入分析癱瘓。減少單位數或收窄每單位的可行動作。` +
            `（量級是 HIGH，但「多少算太多」屬 UNVERIFIED，必須實測。）`,
          "turn-structure.md §2.1",
          "MEDIUM",
        ),
      );
    }
  }

  if (spec.measured) {
    const fp = firstPlayerAdvantage(spec.measured);
    metrics.firstPlayerWinRate = fp.winRate;
    metrics.firstPlayerDelta = fp.delta;
    metrics.firstPlayerCi95 = fp.ci95;

    if (!fp.significant) {
      findings.push(
        finding(
          "warning",
          "SAMPLE_INSUFFICIENT",
          "先後手量測",
          `Δ = ${fixed(fp.delta, 4)} 的絕對值不大於 95% 信賴區間半寬 ${fixed(fp.ci95, 4)}，` +
            `${fp.games} 局不足以下結論。要偵測 ε 的偏差需要 ` +
            `n ≥ ${requiredSampleSize({ epsilon: spec.targetEpsilon ?? 0.01 })} 局` +
            `（ε = ${spec.targetEpsilon ?? 0.01}）。`,
          "turn-structure.md §3.2",
          "HIGH",
        ),
      );
    } else if (fp.verdict === "needs-structural-compensation") {
      findings.push(
        finding(
          "error",
          "FIRST_PLAYER_ADVANTAGE",
          "先後手",
          `先手勝率 ${(fp.winRate * 100).toFixed(1)}%，Δ = ${fixed(fp.delta, 4)}，` +
            `超過 ${THRESHOLDS.firstPlayerStructural} → 需要結構性補償。` +
            `但先確認原因：若真正原因是 alpha strike（L = ${fixed(spec.lethality, 3)}，` +
            `判定 ${verdict}），加後手資源根本沒用，要改的是回合結構。` +
            `Δ 大且第一手影響力高時，交換規則（pie rule）是最根本的結構解，` +
            `因為它迫使先手方主動下出平衡的開局。`,
          "turn-structure.md §3.3、§4",
          "MEDIUM",
        ),
      );
    } else if (fp.verdict === "casual-ok") {
      findings.push(
        finding(
          "warning",
          "FIRST_PLAYER_ADVANTAGE_MILD",
          "先後手",
          `Δ = ${fixed(fp.delta, 4)} 落在 0.02–0.05：休閒可接受，` +
            `排名對戰需要補償或系列賽交換先後手。`,
          "turn-structure.md §3.3",
          "MEDIUM",
        ),
      );
    }
  } else {
    findings.push(
      finding(
        "info",
        "NOT_MEASURED",
        "先後手",
        `尚未提供實測數據。先量測再選補償手段，順序不能反——` +
          `沒有量測就給後手額外資源可能補太多，變成後手優勢。` +
          `要偵測 ε = ${spec.targetEpsilon ?? 0.01} 的偏差需要 ` +
          `n ≥ ${requiredSampleSize({ epsilon: spec.targetEpsilon ?? 0.01 })} 局。`,
        "turn-structure.md §3",
        "HIGH",
      ),
    );
  }

  return {
    title: "回合結構與先後手檢查",
    subtype: "tbs",
    findings,
    metrics,
    assumptions: [
      "alpha strike 模型：戰力與可造成的傷害成正比，無位置因素",
      "單位視為連續量；實際上單位離散（死一隻損失一整份輸出），發散會更快",
      "先後手量測需滿足：同陣營、同 AI 策略、配對設計交換先後手",
      "Δ 是在 AI 策略下量到的，人類的 Δ 可能更大或更小",
    ],
    notChecked: [
      "地圖幾何造成的位置偏差（見 map-and-vision.md §3）",
      "引擎層偏差（尋路、初始朝向）——這是實作問題，量到偏差時要先排除它",
      "高操作水準下的平衡",
    ],
  };
};

export const formatAlphaStrikeTrace = (rows: AlphaStrikeRound[]): string =>
  formatTable(
    ["回合", "先手剩餘", "後手剩餘", "比率"],
    rows.map((r) => [r.round, fixed(r.first, 3), fixed(r.second, 3), fixed(r.ratio, 3)]),
  );
