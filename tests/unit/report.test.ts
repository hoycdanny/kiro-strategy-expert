import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  displayWidth,
  fixed,
  formatCheckResult,
  formatTable,
  padEndWide,
  padStartWide,
} from "../../src/report.ts";
import { finding, hasErrors, inCorridor, round, supportFloor, type CheckResult } from "../../src/types.ts";

describe("顯示寬度（language-zh-tw.md §4.4 的對齊前提）", () => {
  test("全寬字元算 2 欄，半寬算 1 欄", () => {
    assert.equal(displayWidth("abc"), 3);
    assert.equal(displayWidth("步兵"), 4);
    assert.equal(displayWidth("步兵I"), 5);
    assert.equal(displayWidth(""), 0);
  });

  test("padEndWide / padStartWide 依顯示寬度補齊", () => {
    assert.equal(displayWidth(padEndWide("步兵", 8)), 8);
    assert.equal(displayWidth(padStartWide("步兵", 8)), 8);
    assert.equal(displayWidth(padEndWide("abcdefghij", 4)), 10, "超長時不截斷");
  });
});

describe("等寬表格", () => {
  test("中英混排時每行顯示寬度一致", () => {
    const table = formatTable(
      ["單位", "cost", "備註"],
      [
        ["步兵", 50, "近戰"],
        ["A", 75, "ranged"],
      ],
    );
    const widths = new Set(table.split("\n").map(displayWidth));
    assert.equal(widths.size, 1, `寬度不一致：${[...widths].join(",")}`);
  });

  test("預設第一欄靠左、其餘靠右", () => {
    const lines = formatTable(["k", "v"], [["a", 1], ["bbbb", 22]]).split("\n");
    assert.match(lines[2]!, /^a {4}\s*1$/);
  });

  test("缺欄位時不會爆掉", () => {
    const table = formatTable(["a", "b", "c"], [["1"]]);
    assert.equal(table.split("\n").length, 3);
  });

  test("fixed 對非有限數輸出破折號而不是 NaN", () => {
    assert.equal(fixed(Number.NaN), "—");
    assert.equal(fixed(Number.POSITIVE_INFINITY), "—");
    assert.equal(fixed(1.005, 2), "1.00");
    assert.equal(fixed(12, 2), "12.00");
  });
});

describe("檢查報告", () => {
  const base: CheckResult = {
    title: "測試報告",
    subtype: "rts",
    findings: [],
    metrics: { alpha: 1.5 },
    assumptions: [],
    notChecked: [],
  };

  test("沒有假設清單時明確標示未申報（而不是靜靜略過）", () => {
    const text = formatCheckResult(base);
    assert.match(text, /未申報/);
    assert.match(text, /未偵測到本次所檢查的失衡形態/);
  });

  test("有 finding 時輸出信心等級與 steering 依據", () => {
    const text = formatCheckResult({
      ...base,
      findings: [
        finding("error", "TEST_CODE", "某單位", "訊息內容", "unit-counters.md §3.1", "HIGH"),
      ],
      assumptions: ["假設一"],
      notChecked: ["未檢查一"],
    });
    assert.match(text, /\[ERROR\]/);
    assert.match(text, /TEST_CODE/);
    assert.match(text, /信心等級：HIGH/);
    assert.match(text, /unit-counters\.md §3\.1/);
    assert.match(text, /假設一/);
    assert.match(text, /未檢查一/);
  });

  test("hasErrors 只看 error 級", () => {
    assert.equal(hasErrors(base), false);
    assert.equal(
      hasErrors({ ...base, findings: [finding("warning", "W", "s", "m", "x.md §1")] }),
      false,
    );
    assert.equal(
      hasErrors({ ...base, findings: [finding("error", "E", "s", "m", "x.md §1")] }),
      true,
    );
  });
});

describe("型別層的工具函式", () => {
  test("inCorridor 是閉區間", () => {
    assert.equal(inCorridor(0.6, { min: 0.6, max: 0.85 }), true);
    assert.equal(inCorridor(0.85, { min: 0.6, max: 0.85 }), true);
    assert.equal(inCorridor(0.59, { min: 0.6, max: 0.85 }), false);
  });

  test("supportFloor = 1/(2N)", () => {
    assert.equal(supportFloor(3), 1 / 6);
    assert.equal(supportFloor(10), 0.05);
  });

  test("round 只用於輸出，不改變原值的量級", () => {
    assert.equal(round(1.23456, 2), 1.23);
    assert.equal(round(1.23456, 4), 1.2346);
  });

  test("finding 預設信心等級為 MEDIUM", () => {
    assert.equal(finding("info", "C", "s", "m", "x.md §1").confidence, "MEDIUM");
  });
});
