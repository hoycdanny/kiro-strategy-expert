# Hooks

自動載入 steering 的 hook。裝了它，每次對話都會強制 activate 這個 Power 並先讀
`advisory-engagement.md`。

## 為什麼需要它

這個 Power 有一條硬規則：**子類型未確認前不要給平衡數字。** 四個子類型（RTS／
回合制／4X／塔防）的設計準則彼此衝突，所以在子類型未確認時給出的平衡建議有一半
機率是**錯的領域**——不是數字差一點，是整套驗證方法都不適用。

`POWER.md` 的 Core Behaviors 已經寫了 Steering-First，但那是靠自律。hook 把它變成
每一輪對話都會發生的事。

> ⚠️ **Hooks 在 subagent 不生效。** 多 agent 管線走 subagent 委派時不觸發 hook，
> 那種情況只能靠 `POWER.md` 的行為規範自律。

## 安裝

兩種格式擇一，看你的 Kiro 版本吃哪一種。**不要同時裝兩個**，否則每輪會注入兩次
相同的提示。

### 新格式（`.kiro/hooks/*.json`）

```bash
mkdir -p .kiro/hooks
cp hooks/strategy-expert-auto-activate.json .kiro/hooks/
```

用 `version: "v1"` + `hooks[]` 結構，trigger 是 PascalCase 的 `UserPromptSubmit`，
action 型別是 `agent`。

### 舊格式（`.kiro/hooks/*.kiro.hook`）

```bash
mkdir -p .kiro/hooks
cp hooks/pre-strategy-tool.kiro.hook .kiro/hooks/
```

用 `when`／`then` 結構，事件名是 `promptSubmit`，action 型別是 `askAgent`。
與 `kiro-unity-accelerator` 等既有 Power 的 hook 格式一致。

### 怎麼知道哪一種有效

裝好之後隨便問一句設計問題。若 Kiro 在回答前先讀了 `advisory-engagement.md` 並
反問你的子類型，就是生效了。

## 兩份 hook 的內容差異

沒有實質差異，只是包裝格式不同。兩者都會：

1. 強制 activate `kiro-strategy-expert`
2. 要求**先讀 `advisory-engagement.md`**，並說明為什麼（答錯領域比答錯數字嚴重）
3. 給出任務領域 → steering 檔名的完整對照表
4. 重申四條不可妥協的行為：先確認子類型、數值必附檢查方式、信心等級要分開標
   （算術／輸入選擇／玩家感受各自標）、不得把推論寫成觀測
5. 提示 `src/` 有可執行的驗算工具，能跑就不要手算

## 自訂

hook 的 prompt 就是純文字，直接改檔案即可。常見的調整：

- 團隊只做單一子類型時，可以把「先確認子類型」改成「已確定是塔防，直接讀
  `tower-defense.md`」，省一輪往返
- 加上你們專案自己的規範衝突優先順序，例如
  「實際錯誤訊息 > 本 Power > 專案規範」
