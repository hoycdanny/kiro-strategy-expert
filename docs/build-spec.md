# 建置規格（已完成，保留作為決策紀錄）

> 這份文件原本是 `README.md` 的內容——當時這個 repo 只有骨架，README 就是「照著填」
> 的規格書。內容現在都做完了，所以規格移到這裡保存，README 改成正式的使用說明。
>
> 保留它的理由是**決策紀錄**：為什麼知識要放在 Power 而不是 agent prompt、為什麼
> steering 要切得細、接進上游專案要做哪四步。這些理由不會因為建置完成而失效。

服務於 [kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
的 `strategy-expert`。

---

## 這個 Power 要解決什麼

策略類的四個子類型（RTS／回合制／4X／塔防）設計差異極大，混用彼此的準則會出錯。
共同難點是 AI 對手——難度來自資訊優勢還是數值加成，直接影響玩家對公平性的感受。

## 為什麼知識要放在 Power 而不是 agent prompt

上游專案採兩層架構：**agent 是組織層**（誰做、何時做、用什麼 Contract 交付給誰），
**Power 是領域知識層**（這個領域實際上要怎麼正確做）。

原因是實證的：該專案的 `unity-team` 曾在 prompt 裡累積 **7 處實際不存在的 API**
（`manage_asset(list)`、`manage_editor(action:"build")`、
`manage_graphics(get_rendering_stats)` 等），其中「連線自檢先讀 `project_info`」還是
基於一個不該假設存在的 resource。手抄在 prompt 裡的工具與領域知識會過時；放在 Power
裡才能獨立於專案持續更新。

所以這個 repo 的內容**不要複製回 agent prompt**，agent 需要時會來讀。

## 規格

| 項目 | 內容 |
|------|------|
| Power 名稱 | `kiro-strategy-expert` |
| 型態 | **Knowledge Base Power**（純知識，無 MCP） |
| MCP server | 無（不放 `mcp.json`） |
| 受益 agent | `strategy-expert` |
| 參考範本 | [`kiro-slot-game-expert`](https://github.com/hoycdanny/kiro-slot-game-expert) — 結構照抄，維護才不會分裂 |
| 架構完整度標準 | [`kiro-unity-accelerator`](https://github.com/hoycdanny/kiro-unity-accelerator) — 多語 README、CONTRIBUTING、hooks、templates、workshop、可執行層 |
| 建議 keywords | `strategy, rts, 4x, turn-based, tower defense, unit counters, ai opponent, fog of war` |

## 要寫的 steering 檔案（10 份）

Kiro 只會在需要時載入對應的 steering，所以**檔案要切得夠細、職責單一**，不要寫成
一份大檔。

| 檔名 | 該寫什麼 | 完成 |
|------|---------|------|
| `advisory-engagement.md` | 該問：RTS／回合制／4X／塔防（四者設計差異極大）、單機還是對戰 | ☑ |
| `strategy-general.md` | 基準原則、四個子類型的核心差異 | ☑ |
| `unit-counters.md` | 兵種相剋矩陣設計、避免單一無敵解、剪刀石頭布之外的深度 | ☑ |
| `resource-economy.md` | 資源與生產經濟、擴張與軍事的取捨 | ☑ |
| `ai-opponent.md` | AI 對手行為層級、難度來源（資訊優勢 vs 數值加成的公平性） | ☑ |
| `map-and-vision.md` | 地圖設計、視野／迷霧、地形優勢 | ☑ |
| `tower-defense.md` | 塔防專屬：波次曲線、塔數值與成本曲線、路徑設計 | ☑ |
| `turn-structure.md` | 回合制專屬：行動點、先後手平衡 | ☑ |
| `verification-policy.md` | 對戰模擬與勝率驗證、AI 難度的量化 | ☑ |
| `language-zh-tw.md` | 語言慣例 | ☑ |

### 三份必備

1. **入口檔**（`advisory-engagement.md`）——`POWER.md` 要明確指示「任何任務先讀這份」☑
2. **`verification-policy.md`**——來源層級（官方文件 > 產業指引 > 社群）與
   「會過期的斷言清單」☑
3. **`language-zh-tw.md`**——語言慣例，沿用既有 Power ☑

## 驗證來源

公開的策略遊戲平衡分析與 AI 設計文獻。

> **每條可能過期的斷言都要標查核日期。** 這是既有 Power（`kiro-slot-game-expert`、
> `kiro-comfyui-accelerator`）最有價值的設計之一。

清單在 `steering/verification-policy.md` §4，查核日期 2026-08-02。

## 完成後怎麼接進 multi-agent studio

1. **安裝** Power：Kiro → Powers 面板 → 來源
   `https://github.com/hoycdanny/kiro-strategy-expert`
2. **`.kiro/steering/global/powers-registry.md`**：在「Agent ↔ Power 對照表」加一列
3. **`strategy-expert` 的 `.md`**：加「領域知識來源」章節 + 「任務領域 → steering
   檔案」對照表（照 `unity-team.md` 的格式抄），並寫明規範衝突優先順序：
   **實際錯誤訊息 > Power > 本專案規範**
4. **刪掉 agent prompt 裡被本 Power 取代的手抄知識** — 這步最容易被跳過，但不刪就
   等於留了第二份會過時的副本，整個整合的意義就沒了

**驗證方式**：用 subagent 委派該 agent 做一次診斷任務，要它回報「讀了哪些 steering、
引用其中一句具體內容」。**答不出具體內容就是沒真的讀到。**

## 完成度檢查清單

Power 本體：

- [x] `POWER.md` 有 frontmatter（`name` / `displayName` / `description` / `keywords`）
- [x] 有入口 steering，且 `POWER.md` 明確指示先讀它
- [x] 有 `verification-policy.md`
- [x] 每條可能過期的斷言都標了查核日期
- [x] 明確寫出**能力邊界**（這個 Power 做不到什麼）
- [x] 有 `Error Handling`（顧問情境 + 工具錯誤 + 排查順序）

架構完整度（對照 `kiro-unity-accelerator`）：

- [x] 多語 README（en / zh-TW / zh-CN / ja / ko）
- [x] `CONTRIBUTING.md` 與 `CODE_OF_CONDUCT.md`
- [x] `hooks/` 自動載入 steering（新舊兩種格式）
- [x] `templates/` 設計範本，含健康與故障對照
- [x] `workshop/` 端到端走查
- [x] 可執行層 `src/` + `tests/` + CI

安裝與整合（使用者端待辦）：

- [ ] 安裝後 `~/.kiro/powers/installed/kiro-strategy-expert/` 有 `POWER.md` + `steering/`
- [ ] `powers-registry.md` 已加列
- [ ] 對應 agent 已加「領域知識來源」+ 對照表
- [ ] **agent prompt 裡被取代的手抄知識已刪除**
- [ ] subagent 診斷測試能引用 steering 裡的具體內容

## 建置過程中發現並修正的文件問題

建立可執行驗算層時，`selftest` 與單元測試抓出了幾處 steering 自身的問題。記錄在這裡
是因為它們說明了**為什麼要有可執行層**——這些錯誤靠人工複核很難發現：

| 問題 | 修正 |
|------|------|
| `turn-structure.md` §1.1 的 alpha strike 逐回合中間值，只有「傷害由出手方剩餘戰力決定」的讀法算得出來 | 工具依該讀法實作，並在函式註解說明另一種讀法算不出文件的數字 |
| `map-and-vision.md` §5.1「`w` 從 3 加到 6，守方優勢 3.0 → 1.5」與同節公式 `(w+r)/w` 不一致（該公式給 2.0） | §5.1 加入澄清區塊說明兩種讀法，並新增 `chokepointAdvantageFixedForce()` |
| `tower-defense.md` §2.2 的 `g` 是**累積金錢**成長率，不是每波收入成長率。混用會把偏移量從 2.61 倍高估成 11.3 倍 | §2.2 加警示區塊，案例標題改為「`G` 成長」，新增 `effectiveIncomeGrowth()` |
| 偶數個單位的純循環相剋在賽局上退化（多組均衡），會讓 support 檢查給不穩定的答案 | 新增 §4.2.1 說明，並把健康範本設計成五單位循環 |
| `strategy-general.md` 與 `turn-structure.md` 的「分析癱瘫」簡繁混用 | 依 `language-zh-tw.md` §2 改為「癱瘓」 |

## 相關

- 上游專案：[kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- 完整建置規格（含全部尚缺 Power）：[`docs/missing-powers.md`](https://github.com/hoycdanny/kiro-multi-agent-game-studio/blob/main/docs/missing-powers.md)
- 參考範本：[`kiro-slot-game-expert`](https://github.com/hoycdanny/kiro-slot-game-expert)
- 架構標準：[`kiro-unity-accelerator`](https://github.com/hoycdanny/kiro-unity-accelerator)
