# 設計範本（templates/）

引擎中立的設計規格範本。每一份都是 JSON，可以直接餵給 `src/cli.ts` 的對應
command，或當成交給模擬管線的規格。**它們不含任何引擎相關內容**——輸入是設計
數值，輸出是檢查報告，落地交給對應的引擎 Power。

## 怎麼用

```bash
node src/cli.ts <command> <範本路徑>
```

每份範本的 `$command` 欄位就寫著該用哪個 command。要看全部 command：

```bash
node src/cli.ts --help
```

## 中介欄位（`$` 開頭）

以 `$` 開頭的欄位是給人看的說明，CLI 解析前會剝掉，所以可以自由增減。

| 欄位 | 用途 |
|------|------|
| `$comment` | 這份範本示範哪一條判準、為什麼重要 |
| `$command` | 對應的 CLI command 完整指令 |
| `$thenTry` | 同一份輸入可以再跑的第二個 command |
| `$expectedFindings` | 預期會看到什麼（給人讀的敘述） |
| `$expectedCodes` | 預期的 finding 代碼，格式 `E:／W:／I:` + 代碼。**由 `tests/integration/templates.test.ts` 強制驗證** |
| `$expectedCodesSecond` | `$thenTry` 的預期代碼 |

`$expectedCodes` 是機器可驗證的。工具的判準改了但範本沒跟上時，CI 會失敗——
這防止範本的說明文字變成謊言。

## 目錄與對應

| 目錄 | CLI command | 對應 steering |
|------|------------|--------------|
| `counter-matrices/` | `counter-matrix`、`equilibrium`、`ttc` | `unit-counters.md` |
| `wave-curves/` | `wave-curve`、`tower-portfolio`、`tower-dominance` | `tower-defense.md` |
| `economy-models/` | `economy` | `resource-economy.md` |
| `turn-structures/` | `turn` | `turn-structure.md` |
| `ai-difficulty/` | `ai-ladder` | `ai-opponent.md` |
| `map-geometry/` | `map` | `map-and-vision.md` |
| `verification-protocols/` | 無（模擬規格，交給 balance-tester） | `verification-policy.md` |

## 健康範本與故障範本

每個目錄都刻意同時提供**健康**與**故障**的範本。故障範本不是湊數——它們是
確認工具真的抓得出問題的方式，也是最快理解每條判準在講什麼的方式。

| 健康 | 故障 |
|------|------|
| `counter-matrices/rts-5-unit-healthy.json` | `rts-4-unit-documented-flaws.json`（無天敵 + 死單位）<br>`rts-4-unit-cells-pass-equilibrium-fails.json`（單格全過但均衡不過） |
| `wave-curves/td-20-wave-coupled.json` | `td-20-wave-decoupled-broken.json`（曲線脫鉤）<br>`td-tower-ladder-saturation.json`（塔位飽和的隱形難度牆） |
| `economy-models/rts-expansion-tradeoff.json` | `4x-runaway-broken.json`（正回饋沒配平） |
| `turn-structures/igougo-acceptable.json`<br>`alternate-activation.json` | `igougo-alpha-strike-broken.json`（alpha strike + 先手優勢並存） |
| `ai-difficulty/three-tier-fair.json` | `four-tier-broken.json`（階梯反轉 + 可證明的作弊）<br>`deception-core-requires-belief-state.json` |
| `map-geometry/rts-spawn-distance.json` | `rts-turtle-map-broken.json`（進攻在數學上不划算） |

## 範本的輸入型別

CLI 剝掉 `$` 欄位後，剩下的結構直接對應 `src/` 的型別定義：

| command | 型別 | 定義位置 |
|---------|------|---------|
| `counter-matrix`、`equilibrium` | `{ units: UnitStat[], budget?: number }` | `src/counter-matrix.ts` |
| `ttc` | `{ cases: CounterViabilityInput[] }` | `src/ttc.ts` |
| `wave-curve` | `WaveSpec` | `src/wave-curve.ts` |
| `tower-portfolio` | `PortfolioSpec` | `src/tower-portfolio.ts` |
| `tower-dominance` | `{ towers: TowerPerWave[] }` | `src/tower-portfolio.ts` |
| `economy` | `EconomySpec` | `src/economy.ts` |
| `turn` | `TurnSpec` | `src/turn-structure.ts` |
| `ai-ladder` | `LadderSpec` | `src/ai-fairness.ts` |
| `map` | `MapSpec` | `src/map-geometry.ts` |

要改範本結構時先讀型別定義，欄位語意與單位（秒／金錢／比例）都寫在那裡的註解。

## 模擬規格範本（`verification-protocols/`）

這一類不是 CLI 輸入，是交給 `balance-tester` 或模擬管線執行的規格。每份都有
固定五段，缺任何一段測試會失敗：

| 段落 | 為什麼必要 |
|------|----------|
| `setup` | 模擬的策略假設是最大的變數，沒寫假設的報告無法判讀 |
| `outputs` | 「跑完了」不等於「有交付」；要明列該產出什麼 |
| `acceptance` | 逐項判準，避免給籠統結論 |
| `cannotProve` | 模擬給的是上界不是保證。這一段防止「模擬通過」被當成「平衡了」 |
| `reportMustInclude` | 交付檢查表 |

七份規格對應 `verification-policy.md` §2 的七個情境。塔防的那一份
（`td-pressure-scan.json`）是唯一可以完全用 CLI 跑完的，因為它是確定性計算
而非隨機模擬。

## 自訂範本

複製最接近的範本改數值就好，不需要維持 `$` 欄位（CLI 會忽略它們）。若你想讓
自己的範本也進 CI 檢查，就補上 `$command` 與 `$expectedCodes`，然後放進
`templates/` 的任一子目錄。
