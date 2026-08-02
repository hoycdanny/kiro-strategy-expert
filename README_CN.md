# Kiro 策略游戏设计专家

[English](README.md) | [繁體中文](README_ZH.md) | [简体中文](README_CN.md) | [日本語](README_JP.md) | [한국어](README_KR.md)

> **关于语言**：README 提供五种语言。steering（领域知识）以繁体中文撰写，Power 会用你提问的语言回复。若语言造成障碍，欢迎开 issue。

一个把 Kiro 变成策略游戏设计顾问的 Power，涵盖 RTS、回合制、4X、塔防四个子类型，提供**10 份领域指引、11 个可执行的平衡检查、27 份设计模板**。

**设计上就是引擎中立的。** 本 Power 产出设计规格与可验算的模型，不写 Unity／Godot／Unreal／Cocos 的代码——那是对应引擎 Power 的工作。

## 这和一般的设计建议差在哪

本 Power 在确认子类型之前不会回答平衡问题。这不是吹毛求疵，四个子类型的准则真的彼此冲突：

| 问题 | RTS／回合制的正确答案 | 塔防的正确答案 |
|------|--------------------|--------------|
| “怎么验证没有无敌单位？” | 跑对称镜像对战、看单位使用率、解矩阵博弈检查均衡 support | **这里没有镜像对战。** 敌人不建塔。要改成逐波比较每座塔的成本效率 |
| “克制要对称吗？” | 要——A 克 B 则 B 被 A 克 | 不要——塔的克制是单向的，反向不存在 |
| “要不要加战争迷雾让侦查有价值？” | 要，没有迷雾 RTS 的克制关系会退化 | 不要，隐藏波次信息只会让规划变成试错 |

**答错领域比答错数字严重得多**：你会照着一套根本不适用的验证方法跑完整个流程，然后以为自己平衡了。

## 主要能力

- **克制矩阵验证** — 交换率的闭式解推导，加上三个可计算的失衡判准：无敵解、死单位、没有天敵的单位
- **均衡 support 分析** — 解矩阵博弈，抓出「单格判准全过但实际上没人出」的装饰单位
- **TTC（反制抵达时间）** — 判断纸面上存在的克制在实战中来不来得及
- **塔防波次曲线** — 压力比 `P(n)`、走廊检查，以及多数设计会搞错的「波次强度与收入耦合」
- **塔位饱和** — 检测塔位填满、边际效率下降时出现的隐形难度墙
- **资源经济** — 采集复利、扩张回收期、递减报酬、runaway leader 的复利、决胜点测量
- **回合结构** — alpha strike 量化、AP 进位风险、先后手优势与所需样本量
- **AI 对手公平性** — 难度阶梯单调性，加上两个测试判断玩家能不能**证明**你的 AI 作弊
- **地图几何** — 最早攻击时间、隘口守方优势、侦查成本效益、跨子类型的视野误用
- **信心等级标注** — 每个数字标 `HIGH`（可推导）／`MEDIUM`（设计惯例）／`UNVERIFIED`（需自行查证），且**算术、输入选择、玩家感受要分开标**

## 架构

```
使用者（自然语言的设计问题）
    → AI 层（厘清前提、选择适用的准则、组织回答）
        → 知识层：steering/     10 份领域指引，本 Power 的主体
        → 验算层：src/          11 个可执行检查，零 runtime 依赖
        → 起手值：templates/    27 份设计模板，健康与故障成对
```

**没有 MCP server。** 这是 Knowledge Base 型态的 Power：不连任何外部服务，不控制任何引擎。`src/` 是本机执行的纯计算工具，把 steering 里的公式变成可跑的命令。

### 文件与工具互相验证

steering 里每个逐步推导的范例都写出了中间值。`selftest` 会全部重算一次：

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

任一边漂移都会失败。建这一层的过程抓出了知识层自身的五处错误——其中一处是文件的公式把难度偏移高估了 4 倍，原因是两种成长率被混用。记录在 [`docs/build-spec.md`](docs/build-spec.md)。

## 前置需求

- [Kiro IDE](https://kiro.dev/docs/getting-started/installation)
- **Node.js 22.6 以上** — 只有要跑验算工具才需要。Node 直接执行 TypeScript，没有编译步骤。知识层本身不需要安装任何东西。

## 安装

### 步骤 1 — 安装 Power

打开 Kiro → Powers 面板 → 按「+」→ 选「Add Custom Power」→ 选这个项目的根目录。

### 步骤 2 — 安装自动载入 hook（建议）

本 Power 的核心规则是**子类型未确认前不给平衡数字**。`POWER.md` 有写，但 hook 让它每轮对话都真的发生，而不是靠自律。

```bash
mkdir -p .kiro/hooks
cp hooks/strategy-expert-auto-activate.json .kiro/hooks/
```

旧版 Kiro 用 `when`／`then` 格式：

```bash
cp hooks/pre-strategy-tool.kiro.hook .kiro/hooks/
```

**两者择一，不要同时安装**，否则每轮会注入两次相同提示。详见 [`hooks/README.md`](hooks/README.md)。

> Hooks 在 subagent 不生效。多 agent 管线走 subagent 委派时，只能靠 `POWER.md` 的行为规范。

### 步骤 3 — 验证

随便问一个设计问题。若 Kiro 在报数字前先读了 `advisory-engagement.md` 并反问你的子类型，就是生效了。

## 使用方式

### 提问范例

```
「我在做 RTS，这张单位表平衡吗？」
「我的塔防第 15 波之后就不可能过，问题在哪？」
「玩家说我的 AI 作弊，我怎么确认他们证不证明得出来？」
「我的回合制游戏先动的玩家一直赢。」
「我的 4X 中期就赢定了但还要玩三小时。」
「要检测 1% 的先手优势，我得跑几局？」
```

### 直接跑检查

```bash
node src/cli.ts --help                                                   # 列出所有 command
node src/cli.ts counter-matrix templates/counter-matrices/rts-5-unit-healthy.json
node src/cli.ts wave-curve      templates/wave-curves/td-20-wave-coupled.json
node src/cli.ts ai-ladder       templates/ai-difficulty/three-tier-fair.json
```

无 error 级发现时结束码 0，有则 1，所以可以直接接进 CI。

每份报告都有固定三段：**指标**（中间值全部列出，让你在任一步发现不一致）、**模型假设**（结论只在这些假设下成立）、**本次未检查的失衡形态**（防止「这个检查通过」被误读成「没问题」）。

## 示范：诊断一条坏掉的塔防曲线

塔防最常见的失败是把波次 HP 曲线当自由参数设计。从坏掉的那条开始：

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

第 20 波 `P = 1.96`，代表大约一半的敌人会漏过去。工具把两种成长率都印出来，因为混用它们正是陷阱：每波收入成长 1.10，但**累积**金钱成长 1.1884，而偏移公式里该用的是后者。用 1.10 会算出 11.3 倍的超标，实际只有 2.61 倍——照 11.3 倍去砍 HP 会砍过头。

再看塔的升级阶梯有没有第二个问题：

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

两个独立的发现。升级的效率严格低于新建塔，所以在塔位有余的地图上最优解是永远不升级——你的升级系统是装饰品。而塔位在第 9 波填满，之后边际效率从 0.5 掉到 0.4 再到 0.36。照恒定效率设计的曲线因此在后期比意图难约 25%，而电子表格看起来完全正常。

完整走查（含 Boss 波与必须测的四种购买策略）在 [`workshop/tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md)。

## Workshop

四份端到端走查。每个命令都可以直接执行，文中贴的输出就是实际输出。

| Workshop | 子类型 | 走完会得到什么 |
|----------|-------|--------------|
| [`rts-counter-matrix.md`](workshop/rts-counter-matrix.md) | RTS | 通过单格与均衡两层检查的单位表，含 TTC 验证 |
| [`tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md) | 塔防 | 20 波的三条曲线、塔位饱和波次、四种购买策略 |
| [`turn-based-first-player.md`](workshop/turn-based-first-player.md) | 回合制 | `L` 与 `Δ` 两个数字，以及它们推出的补偿手段 |
| [`4x-economy-and-runaway.md`](workshop/4x-economy-and-runaway.md) | 4X | 由目标帝国规模反解出的递减报酬系数 |

重点不是抄数值，而是走完**诊断 → 修正 → 重验**的循环——那是你之后每次改数值都要做的事。

## 开发

```bash
npm install            # 只装 typescript 与 @types/node，都是 devDependency
npm run verify         # 一次跑完下面全部

npm test               # 244 个测试
npm run typecheck      # tsc --noEmit
npm run check:examples # 重算 steering 里所有逐步推导的范例
npm run check:json     # 验证模板与 hook
```

测试分三层：

- **`tests/unit/`** — steering 里每个逐步推导的范例，当成测试的 oracle
- **`tests/property/`** — 固定种子随机输入下的结构不变量（反倒数性质、单调性、预算守恒）
- **`tests/integration/`** — 跑每一份模板并比对它宣告的 `$expectedCodes` 是否完全相符，让模板说明无法与工具行为漂移

## 项目结构

```
kiro-strategy-expert/
├── POWER.md                    # 给 AI 助手读的主文件
├── steering/                   # 领域知识（10 份）
├── src/                        # 可执行验算层，零 runtime 依赖（12 个模块）
├── templates/                  # 设计模板（27 份 JSON，7 个类别）
│   ├── counter-matrices/       #   counter-matrix、equilibrium、ttc
│   ├── wave-curves/            #   wave-curve、tower-portfolio、tower-dominance
│   ├── economy-models/         #   economy
│   ├── turn-structures/        #   turn
│   ├── ai-difficulty/          #   ai-ladder
│   ├── map-geometry/           #   map
│   └── verification-protocols/ #   交给 balance-tester 的模拟规格
├── tests/                      # unit / property / integration
├── workshop/                   # 端到端走查（4 篇）
├── hooks/                      # 自动载入 hook（新旧两种格式）
├── docs/build-spec.md          # 建置规格与决策记录
├── package.json
└── tsconfig.json
```

## 疑难排解

| 问题 | 处理方式 |
|------|---------|
| Power 没问子类型就直接回答平衡问题 | hook 没装或没生效，见安装步骤 2。注意 hook 在 subagent 不生效 |
| `node src/cli.ts` 出现语法错误 | Node 版本低于 22.6，该版本以前没有原生 TypeScript 执行 |
| `node --test tests/` 找不到测试 | 要传 glob 不是目录：`node --test "tests/**/*.test.ts"`。`npm test` 已经这样写了 |
| `npx tsc --noEmit` 报 `Cannot find type definition file for 'node'` | 先跑 `npm install` |
| `selftest` 有项目失败 | steering 的算式与 `src/` 的实作不一致，两者必有一错，比对后修正。**不要调容差把它盖过去** |
| 检查说我的单位是死单位但我知道它有用 | 矩阵模型漏了维度，通常是射程或速度。要补模型而不是加伤害，见 `unit-counters.md` §3.2 |
| 均衡 support 的判定看起来不稳定 | 检查可比池的单位数是不是偶数。偶数个单位的纯循环会退化，见 `unit-counters.md` §4.2.1 |

## 这个 Power 做不到的事

直接讲明，因为不讲的话上界会被当成实测值：

- **它无法告诉你游戏好不好玩。** 它能证明没有无敵解、难度曲线在走廊内，不能证明「这个决策玩起来有意义」。那需要真人试玩
- **它没有真人试玩能力。** 所有「玩家会觉得」的叙述都是推论而非观测，且都会标明
- **它不做 AI 算法实作。** 它涵盖哪一层行为该负责什么决定、公平性怎么测量，不涵盖 MCTS、GOAP、行为树、influence map
- **业界作法的描述属 `UNVERIFIED`。** 哪些商业游戏用哪种难度手法、特定游戏的参数、典型局长——全部来自训练数据，未经查证，且会随版本变动。附查核日期的过期清单在 `steering/verification-policy.md` §4

## 相关

- 上游项目：[kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- 结构模板：[`kiro-slot-game-expert`](https://github.com/hoycdanny/kiro-slot-game-expert)
- 架构标准：[`kiro-unity-accelerator`](https://github.com/hoycdanny/kiro-unity-accelerator)
- 交叉引用：`kiro-economy-balancing-expert`（Monte Carlo 方法论、变现）、`kiro-mmo-netcode-expert`（同步、防作弊）、`kiro-usability-expert`（真人可用性测试）

## 安全

见 [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications)。

## 授权

MIT。见 [LICENSE](LICENSE)。
