/**
 * 報告輸出格式。
 *
 * 遵循 `language-zh-tw.md` §4：公式與矩陣一律用等寬區塊，矩陣不用 Markdown
 * 表格（不同渲染器對齊不一致，讀列的最小／最大值容易看錯行）。
 *
 * 對齊時把全寬字元算成 2 欄，否則中英混排的表格在等寬字體下會歪掉。
 */

import type { CheckResult, Finding, Severity } from "./types.ts";

/** 全寬字元（CJK、全角標點）在等寬字體下佔 2 欄。 */
const isFullWidth = (codePoint: number): boolean =>
  (codePoint >= 0x1100 && codePoint <= 0x115f) ||
  (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
  (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
  (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
  (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
  (codePoint >= 0xff00 && codePoint <= 0xff60) ||
  (codePoint >= 0xffe0 && codePoint <= 0xffe6);

export const displayWidth = (text: string): number => {
  let width = 0;
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0;
    width += isFullWidth(cp) ? 2 : 1;
  }
  return width;
};

export const padEndWide = (text: string, width: number): string =>
  text + " ".repeat(Math.max(0, width - displayWidth(text)));

export const padStartWide = (text: string, width: number): string =>
  " ".repeat(Math.max(0, width - displayWidth(text))) + text;

export type Align = "left" | "right";

/**
 * 等寬表格。`align` 逐欄指定，預設第一欄靠左、其餘靠右（數字欄應靠右對齊）。
 */
export const formatTable = (
  headers: string[],
  rows: (string | number)[][],
  align?: Align[],
): string => {
  const body = rows.map((row) => row.map((cell) => String(cell)));
  const columnCount = headers.length;
  const widths: number[] = [];

  for (let c = 0; c < columnCount; c += 1) {
    let width = displayWidth(headers[c] ?? "");
    for (const row of body) width = Math.max(width, displayWidth(row[c] ?? ""));
    widths.push(width);
  }

  const alignOf = (c: number): Align => align?.[c] ?? (c === 0 ? "left" : "right");
  const pad = (text: string, c: number): string =>
    alignOf(c) === "left" ? padEndWide(text, widths[c] ?? 0) : padStartWide(text, widths[c] ?? 0);

  const lines: string[] = [];
  lines.push(headers.map((h, c) => pad(h, c)).join("  "));
  lines.push(widths.map((w) => "-".repeat(w)).join("  "));
  for (const row of body) lines.push(row.map((cell, c) => pad(cell, c)).join("  "));
  return lines.join("\n");
};

/** 固定小數位，避免 `toFixed` 在整數上輸出 `12` 與 `12.00` 混雜。 */
export const fixed = (value: number, digits = 2): string => {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(digits);
};

const SEVERITY_MARK: Record<Severity, string> = {
  error: "[ERROR]  ",
  warning: "[WARNING]",
  info: "[INFO]   ",
};

export const formatFinding = (f: Finding): string =>
  `${SEVERITY_MARK[f.severity]} ${f.code}  ${f.subject}\n` +
  `          ${f.message}\n` +
  `          信心等級：${f.confidence}　依據：${f.reference}`;

/**
 * 完整檢查報告。
 *
 * 假設清單與「未檢查項目」一律輸出，即使是空的——它們是
 * `verification-policy.md` §5 最容易被省略也最重要的兩項。
 */
export const formatCheckResult = (r: CheckResult): string => {
  const lines: string[] = [];
  lines.push(`=== ${r.title} ===`);
  lines.push(`子類型：${r.subtype}`);
  lines.push("");

  const metricKeys = Object.keys(r.metrics);
  if (metricKeys.length > 0) {
    lines.push("指標");
    lines.push(
      formatTable(
        ["項目", "值"],
        metricKeys.map((k) => [k, fixed(r.metrics[k] ?? Number.NaN, 4)]),
      ),
    );
    lines.push("");
  }

  if (r.findings.length === 0) {
    lines.push("未偵測到本次所檢查的失衡形態。");
  } else {
    const errors = r.findings.filter((f) => f.severity === "error").length;
    const warnings = r.findings.filter((f) => f.severity === "warning").length;
    lines.push(`發現 ${r.findings.length} 項（error ${errors}、warning ${warnings}）`);
    lines.push("");
    for (const f of r.findings) {
      lines.push(formatFinding(f));
      lines.push("");
    }
  }

  lines.push("模型假設（結論只在這些假設下成立）");
  if (r.assumptions.length === 0) {
    lines.push("  - （未申報。沒有假設清單的報告無法判讀，請補上。）");
  } else {
    for (const a of r.assumptions) lines.push(`  - ${a}`);
  }
  lines.push("");

  lines.push("本次未檢查的失衡形態（不代表這些沒問題）");
  if (r.notChecked.length === 0) {
    lines.push("  - （未申報。）");
  } else {
    for (const n of r.notChecked) lines.push(`  - ${n}`);
  }

  return lines.join("\n");
};
