# Kiro 策略遊戲設計專家

[English](README.md) | [繁體中文](README_ZH.md) | [简体中文](README_CN.md) | [日本語](README_JP.md) | [한국어](README_KR.md)

> **關於語言**：README 提供五種語言。steering（領域知識）以繁體中文撰寫，Power 會用你提問的語言回覆。若語言造成障礙，歡迎開 issue。

一個把 Kiro 變成策略遊戲設計顧問的 Power，涵蓋 RTS、回合制、4X、塔防四個子類型，提供**10 份領域指引、11 個可執行的平衡檢查、27 份設計範本**。

**設計上就是引擎中立的。** 本 Power 產出設計規格與可驗算的模型，不寫 Unity／Godot／Unreal／Cocos 的程式碼——那是對應引擎 Power 的工作。

## 這和一般的設計建議差在哪

本 Power 在確認子類型之前不會回答平衡問題。這不是龜毛，四個子類型的準則真的彼此衝突：

| 問題 | RTS／回合制的正確答案 | 塔防的正確答案 |
|------|--------------------|--------------|
| 「怎麼驗證沒有無敵單位？」 | 跑對稱鏡像對戰、看單位使用率、解矩陣賽局檢查均衡 support | **這裡沒有鏡像對戰。** 敵人不建塔。要改成逐波比較每座塔的成本效率 |
| 「相剋要對稱嗎？」 | 要——A 剋 B 則 B 被 A 剋 | 不要——塔的相剋是單向的，反向不存在 |
| 「要不要加迷霧讓偵查有價值？」 | 要，沒有迷霧 RTS 的相剋會退化 | 不要，隱藏波次資訊只會讓規劃變成試錯 |

**答錯領域比答錯數字嚴重得多**：你會照著一套根本不適用的驗證方法跑完整個流程，然後以為自己平衡了。

## 主要能力

- **相剋矩陣驗證** — 交換率的封閉解推導，加上三個可計算的失衡判準：無敵解、死單位、沒有天敵的單位
- **均衡 support 分析** — 解矩陣賽局，抓出「單格判準全過但實際上沒人出」的裝飾單位
- **TTC（反制抵達時間）** — 判斷紙面上存在的相剋在實戰中來不來得及
- **塔防波次曲線** — 壓力比 `P(n)`、走廊檢查，以及多數設計會搞錯的「波次強度與收入耦合」
- **塔位飽和** — 偵測塔位填滿、邊際效率下降時出現的隱形難度牆
- **資源經濟** — 採集複利、擴張回收期、遞減報酬、runaway leader 的複利、決勝點量測
- **回合結構** — alpha strike 量化、AP 進位風險、先後手優勢與所需樣本量
- **AI 對手公平性** — 難度階梯單調性，加上兩個測試判斷玩家能不能**證明**你的 AI 作弊
- **地圖幾何** — 最早攻擊時間、隘口守方優勢、偵查成本效益、跨子類型的視野誤用
- **信心等級標註** — 每個數字標 `HIGH`（可推導）／`MEDIUM`（設計慣例）／`UNVERIFIED`（需自行查證），且**算術、輸入選擇、玩家感受要分開標**

## 架構

```
使用者（自然語言的設計問題）
    → AI 層（釐清前提、選擇適用的準則、組織回答）
        → 知識層：steering/     10 份領域指引，本 Power 的主體
        → 驗算層：src/          11 個可執行檢查，零 runtime 依賴
        → 起手值：templates/    27 份設計範本，健康與故障成對
```

**沒有 MCP server。** 這是 Knowledge Base 型態的 Power：不連任何外部服務，不控制任何引擎。`src/` 是本機執行的純計算工具，把 steering 裡的公式變成可跑的指令。

### 文件與工具互相驗證

steering 裡每個逐步推導的範例都寫出了中間值。`selftest` 會全部重算一次：

```bash
node src/cli.ts selftest
```

```
結果  項目                       實算         文件值     誤差  依據
----  ------------------  -----------  -------------  -------  ----------------------
PASS  E(I,S)                   1.5000         1.5000   0.0e+0  unit-counters.md §2
PASS  G(20)                 5315.9090      5315.9000   9.0e-3  tower-defense.md §3.3
PASS  貪心購買實際 DPS      2130.0000      2130.0000   0.0e+0  tower-defense.md §4.2
...
共 57 項，通過 57 項，失敗 0 項。
```

任一邊漂移都會失敗。建這一層的過程抓出了知識層自身的五處錯誤——其中一處是文件的公式把難度偏移高估了 4 倍，原因是兩種成長率被混用。紀錄在 [`docs/build-spec.md`](docs/build-spec.md)。

## 前置需求

- [Kiro IDE](https://kiro.dev/docs/getting-started/installation)
- **Node.js 22.6 以上** — 只有要跑驗算工具才需要。Node 直接執行 TypeScript，沒有編譯步驟。知識層本身不需要安裝任何東西。

## 安裝

### 步驟 1 — 安裝 Power

開啟 Kiro → Powers 面板 → 按「+」→ 選「Add Custom Power」→ 選這個專案的根目錄。

### 步驟 2 — 安裝自動載入 hook（建議）

本 Power 的核心規則是**子類型未確認前不給平衡數字**。`POWER.md` 有寫，但 hook 讓它每輪對話都真的發生，而不是靠自律。

```bash
mkdir -p .kiro/hooks
cp hooks/strategy-expert-auto-activate.json .kiro/hooks/
```

舊版 Kiro 用 `when`／`then` 格式：

```bash
cp hooks/pre-strategy-tool.kiro.hook .kiro/hooks/
```

**兩者擇一，不要同時安裝**，否則每輪會注入兩次相同提示。詳見 [`hooks/README.md`](hooks/README.md)。

> Hooks 在 subagent 不生效。多 agent 管線走 subagent 委派時，只能靠 `POWER.md` 的行為規範。

### 步驟 3 — 驗證

隨便問一個設計問題。若 Kiro 在報數字前先讀了 `advisory-engagement.md` 並反問你的子類型，就是生效了。

## 使用方式

### 提問範例

```
「我在做 RTS，這張單位表平衡嗎？」
「我的塔防第 15 波之後就不可能過，問題在哪？」
「玩家說我的 AI 作弊，我怎麼確認他們證不證明得出來？」
「我的回合制遊戲先動的玩家一直贏。」
「我的 4X 中期就贏定了但還要玩三小時。」
「要偵測 1% 的先手優勢，我得跑幾局？」
```

### 直接跑檢查

```bash
node src/cli.ts --help                                                   # 列出所有 command
node src/cli.ts counter-matrix templates/counter-matrices/rts-5-unit-healthy.json
node src/cli.ts wave-curve      templates/wave-curves/td-20-wave-coupled.json
node src/cli.ts ai-ladder       templates/ai-difficulty/three-tier-fair.json
```

無 error 級發現時結束碼 0，有則 1，所以可以直接接進 CI。

每份報告都有固定三段：**指標**（中間值全部列出，讓你在任一步發現不一致）、**模型假設**（結論只在這些假設下成立）、**本次未檢查的失衡形態**（防止「這個檢查通過」被誤讀成「沒問題」）。

## 示範：診斷一條壞掉的塔防曲線

塔防最常見的失敗是把波次 HP 曲線當自由參數設計。從壞掉的那條開始：

```bash
node src/cli.ts wave-curve templates/wave-curves/td-20-wave-decoupled-broken.json
```

```
[ERROR]   CURVE_MONOTONE_RISING  P(n) 曲線
[ERROR]   WAVE_LEAKS             第 14 波起
[WARNING] WAVE_OUT_OF_CORRIDOR   第 3–13 波

P(1)                        0.7500
P(20)                       1.9583
P_ratio_last_over_first     2.6110
incomeGrowthPerWave         1.1000
effectiveCumulativeGrowth   1.1884
```

第 20 波 `P = 1.96`，代表大約一半的敵人會漏過去。工具把兩種成長率都印出來，因為混用它們正是陷阱：每波收入成長 1.10，但**累積**金錢成長 1.1884，而偏移公式裡該用的是後者。用 1.10 會算出 11.3 倍的超標，實際只有 2.61 倍——照 11.3 倍去砍 HP 會砍過頭。

再看塔的升級階梯有沒有第二個問題：

```bash
node src/cli.ts tower-portfolio templates/wave-curves/td-tower-ladder-saturation.json
```

```
階  名稱    成本  DPS增益      η  購買次數  小計金錢  小計DPS
--  ------  ----  -------  -----  --------  --------  -------
 0  基礎塔   100       50  0.500        12      1200      600
 1  升級 1   150       60  0.400        12      1800      720
 2  升級 2   250       90  0.360         9      2250      810

[WARNING] UPGRADE_TRAP            升級 η 全低於新建的 0.5
[WARNING] SLOT_SATURATION         第 9 波
[ERROR]   HIDDEN_DIFFICULTY_WALL  實際/估計 DPS = 0.801
```

兩個獨立的發現。升級的效率嚴格低於新建塔，所以在塔位有餘的地圖上最優解是永遠不升級——你的升級系統是裝飾品。而塔位在第 9 波填滿，之後邊際效率從 0.5 掉到 0.4 再到 0.36。照恆定效率設計的曲線因此在後期比意圖難約 25%，而試算表看起來完全正常。

完整走查（含 Boss 波與必須測的四種購買策略）在 [`workshop/tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md)。

## Workshop

四份端到端走查。每個指令都可以直接執行，文中貼的輸出就是實際輸出。

| Workshop | 子類型 | 走完會得到什麼 |
|----------|-------|--------------|
| [`rts-counter-matrix.md`](workshop/rts-counter-matrix.md) | RTS | 通過單格與均衡兩層檢查的單位表，含 TTC 驗證 |
| [`tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md) | 塔防 | 20 波的三條曲線、塔位飽和波次、四種購買策略 |
| [`turn-based-first-player.md`](workshop/turn-based-first-player.md) | 回合制 | `L` 與 `Δ` 兩個數字，以及它們推出的補償手段 |
| [`4x-economy-and-runaway.md`](workshop/4x-economy-and-runaway.md) | 4X | 由目標帝國規模反解出的遞減報酬係數 |

重點不是抄數值，而是走完**診斷 → 修正 → 重驗**的循環——那是你之後每次改數值都要做的事。

## 開發

```bash
npm install            # 只裝 typescript 與 @types/node，都是 devDependency
npm run verify         # 一次跑完下面全部

npm test               # 244 個測試
npm run typecheck      # tsc --noEmit
npm run check:examples # 重算 steering 裡所有逐步推導的範例
npm run check:json     # 驗證範本與 hook
```

測試分三層：

- **`tests/unit/`** — steering 裡每個逐步推導的範例，當成測試的 oracle
- **`tests/property/`** — 固定種子隨機輸入下的結構不變量（反倒數性質、單調性、預算守恆）
- **`tests/integration/`** — 跑每一份範本並比對它宣告的 `$expectedCodes` 是否完全相符，讓範本說明無法與工具行為漂移

## 專案結構

```
kiro-strategy-expert/
├── POWER.md                    # 給 AI 助手讀的主文件
├── steering/                   # 領域知識（10 份）
├── src/                        # 可執行驗算層，零 runtime 依賴（12 個模組）
├── templates/                  # 設計範本（27 份 JSON，7 個類別）
│   ├── counter-matrices/       #   counter-matrix、equilibrium、ttc
│   ├── wave-curves/            #   wave-curve、tower-portfolio、tower-dominance
│   ├── economy-models/         #   economy
│   ├── turn-structures/        #   turn
│   ├── ai-difficulty/          #   ai-ladder
│   ├── map-geometry/           #   map
│   └── verification-protocols/ #   交給 balance-tester 的模擬規格
├── tests/                      # unit / property / integration
├── workshop/                   # 端到端走查（4 篇）
├── hooks/                      # 自動載入 hook（新舊兩種格式）
├── docs/build-spec.md          # 建置規格與決策紀錄
├── package.json
└── tsconfig.json
```

## 疑難排解

| 問題 | 處理方式 |
|------|---------|
| Power 沒問子類型就直接回答平衡問題 | hook 沒裝或沒生效，見安裝步驟 2。注意 hook 在 subagent 不生效 |
| `node src/cli.ts` 出現語法錯誤 | Node 版本低於 22.6，該版本以前沒有原生 TypeScript 執行 |
| `node --test tests/` 找不到測試 | 要傳 glob 不是目錄：`node --test "tests/**/*.test.ts"`。`npm test` 已經這樣寫了 |
| `npx tsc --noEmit` 報 `Cannot find type definition file for 'node'` | 先跑 `npm install` |
| `selftest` 有項目失敗 | steering 的算式與 `src/` 的實作不一致，兩者必有一錯，比對後修正。**不要調容差把它蓋過去** |
| 檢查說我的單位是死單位但我知道它有用 | 矩陣模型漏了維度，通常是射程或速度。要補模型而不是加傷害，見 `unit-counters.md` §3.2 |
| 均衡 support 的判定看起來不穩定 | 檢查可比池的單位數是不是偶數。偶數個單位的純循環會退化，見 `unit-counters.md` §4.2.1 |

## 這個 Power 做不到的事

直接講明，因為不講的話上界會被當成實測值：

- **它無法告訴你遊戲好不好玩。** 它能證明沒有無敵解、難度曲線在走廊內，不能證明「這個決策玩起來有意義」。那需要真人試玩
- **它沒有真人試玩能力。** 所有「玩家會覺得」的敘述都是推論而非觀測，且都會標明
- **它不做 AI 演算法實作。** 它涵蓋哪一層行為該負責什麼決定、公平性怎麼量測，不涵蓋 MCTS、GOAP、行為樹、influence map
- **業界作法的描述屬 `UNVERIFIED`。** 哪些商業遊戲用哪種難度手法、特定遊戲的參數、典型局長——全部來自訓練資料，未經查證，且會隨版本變動。附查核日期的過期清單在 `steering/verification-policy.md` §4

## 相關

- 上游專案：[kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- 結構範本：[`kiro-slot-game-expert`](https://github.com/hoycdanny/kiro-slot-game-expert)
- 架構標準：[`kiro-unity-accelerator`](https://github.com/hoycdanny/kiro-unity-accelerator)
- 交叉引用：`kiro-economy-balancing-expert`（Monte Carlo 方法論、變現）、`kiro-mmo-netcode-expert`（同步、防作弊）、`kiro-usability-expert`（真人可用性測試）

## 安全

見 [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications)。

## 授權

MIT。見 [LICENSE](LICENSE)。
