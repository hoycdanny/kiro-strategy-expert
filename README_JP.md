# Kiro ストラテジーゲーム設計エキスパート

[English](README.md) | [繁體中文](README_ZH.md) | [简体中文](README_CN.md) | [日本語](README_JP.md) | [한국어](README_KR.md)

> **言語について**：README は 5 言語で提供しています。steering（ドメイン知識）は繁体字中国語で書かれていますが、Power は質問した言語で応答します。言語が障壁になる場合は issue を立ててください。

Kiro をストラテジーゲーム設計のアドバイザーにする Power です。RTS・ターン制・4X・タワーディフェンスの 4 サブタイプを扱い、**10 本のドメイン知識ファイル、11 個の実行可能なバランス検査、27 個の設計テンプレート**を同梱しています。

**設計段階からエンジン非依存です。** 本 Power が出力するのは設計仕様と検証可能なモデルであり、Unity／Godot／Unreal／Cocos のコードは書きません。それは対応するエンジン Power の仕事です。

## 一般的な設計アドバイスとの違い

本 Power はサブタイプが確定するまでバランスの質問に答えません。細かすぎるからではなく、4 つのサブタイプの原則が実際に互いに矛盾するからです。

| 質問 | RTS／ターン制での正解 | タワーディフェンスでの正解 |
|------|---------------------|------------------------|
| 「無敵ユニットがいないことをどう検証する？」 | 対称ミラーマッチの勝率、ユニット使用率、行列ゲームの均衡 support を解く | **ここにミラーマッチは存在しません。** 敵はタワーを建てません。代わりにウェーブごとの費用対効果でタワーを順位付けします |
| 「相性は対称にすべき？」 | すべき——A が B に強いなら B は A に弱い | すべきでない——タワーの相性は一方向で、逆方向は存在しません |
| 「偵察に価値を持たせるため戦場の霧を入れる？」 | 入れる。霧がないと RTS の相性システムは退化します | 入れない。ウェーブ情報を隠すと計画が試行錯誤に変わるだけです |

**領域を間違えることは数値を間違えることよりはるかに深刻です。** まったく当てはまらない検証手順を最後まで実行し、バランスが取れていると結論づけてしまいます。

## 主な機能

- **相性行列の検証** — 交換率の閉形式による導出と、3 つの計算可能な破綻判定：無敵解、死んだユニット、天敵のいないユニット
- **均衡 support 分析** — 行列ゲームを解き、単セル検査をすべて通過するのに実戦で使われない「飾りユニット」を検出
- **TTC（対抗手段の到達時間）** — 紙の上に存在する相性が実戦で間に合うかを判定
- **タワーディフェンスのウェーブ曲線** — 圧力比 `P(n)`、走廊チェック、そして多くの設計が誤る「ウェーブ強度と収入の結合」
- **タワースロット飽和** — スロットが埋まって限界効率が落ちるときに現れる見えない難易度の壁を検出
- **リソース経済** — 採集の複利、拡張の回収期間、収穫逓減、runaway leader の複利、決着点の測定
- **ターン構造** — alpha strike の定量化、AP 繰り越しのリスク、先手有利と必要サンプル数
- **AI 対戦相手の公平性** — 難易度階段の単調性、そしてプレイヤーが AI のチートを**証明できるか**を判定する 2 つのテスト
- **マップ幾何** — 最速攻撃到達時間、隘路での守備側優位、偵察の費用対効果、サブタイプ間の視界ルール誤用
- **信頼度のラベル付け** — すべての数値に `HIGH`（導出可能）／`MEDIUM`（設計慣例）／`UNVERIFIED`（要独自検証）を付与し、**算術・入力の選択・プレイヤーの知覚に関する主張は別々に**ラベル付け

## アーキテクチャ

```
開発者（自然言語による設計上の質問）
    → AI レイヤー（前提の明確化、適用すべき原則の選択、回答の構成）
        → 知識レイヤー：steering/     10 本のドメインガイド — 本体
        → 検証レイヤー：src/          11 個の実行可能な検査、ランタイム依存ゼロ
        → 初期値：templates/          27 個の設計テンプレート、健全版と破綻版のペア
```

**MCP サーバーはありません。** これは Knowledge Base 型の Power です。外部サービスに接続せず、どのエンジンも制御しません。`src/` はローカルで動く純粋計算のツール群で、steering の数式を実行可能なコマンドに変えたものです。

### ドキュメントとツールが相互に検証する

steering の各計算例には中間値がすべて書き出されています。`selftest` はそのすべてを再計算します。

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

どちらかがずれれば失敗します。このレイヤーを作る過程で知識ファイル側の実際の誤りが 5 件見つかりました。うち 1 件は、2 種類の成長率が混同されていたために難易度のずれを 4 倍過大評価していたものです。記録は [`docs/build-spec.md`](docs/build-spec.md) にあります。

## 前提条件

- [Kiro IDE](https://kiro.dev/docs/getting-started/installation)
- **Node.js 22.6 以上** — 検証ツールを実行する場合のみ必要です。Node が TypeScript を直接実行するのでビルド手順はありません。知識レイヤー自体は何もインストール不要です。

## インストール

### ステップ 1 — Power をインストール

Kiro を開く → Powers パネル → 「+」→「Add Custom Power」→ このプロジェクトのルートディレクトリを選択。

### ステップ 2 — 自動ガイダンス hook のインストール（推奨）

本 Power の中核ルールは**サブタイプが確定するまでバランスの数値を出さない**ことです。`POWER.md` に明記していますが、hook を入れると自律に頼らず毎ターン確実に実行されます。

```bash
mkdir -p .kiro/hooks
cp hooks/strategy-expert-auto-activate.json .kiro/hooks/
```

古い Kiro では `when`／`then` 形式を使います。

```bash
cp hooks/pre-strategy-tool.kiro.hook .kiro/hooks/
```

**どちらか一方だけを入れてください。** 両方入れると同じプロンプトが毎ターン 2 回注入されます。詳細は [`hooks/README.md`](hooks/README.md)。

> Hooks は subagent 内では発火しません。subagent に委譲するマルチエージェント構成では `POWER.md` の行動規範に依存します。

### ステップ 3 — 動作確認

設計上の質問をしてみてください。Kiro が数値を出す前に `advisory-engagement.md` を読み、どのサブタイプかを聞き返せば有効です。

## 使い方

### プロンプト例

```
「RTS を作っています。このユニット表はバランスが取れていますか？」
「タワーディフェンスが 15 ウェーブ以降クリア不可能になります。原因は？」
「プレイヤーが AI のチートを疑っています。証明可能かどうか確認する方法は？」
「ターン制ゲームで先に動くプレイヤーが勝ち続けます。」
「4X の勝敗が中盤で決まるのに、あと 3 時間かかります。」
「1% の先手有利を検出するには何試合必要ですか？」
```

### 検査を直接実行する

```bash
node src/cli.ts --help                                                   # コマンド一覧
node src/cli.ts counter-matrix templates/counter-matrices/rts-5-unit-healthy.json
node src/cli.ts wave-curve      templates/wave-curves/td-20-wave-coupled.json
node src/cli.ts ai-ladder       templates/ai-difficulty/three-tier-fair.json
```

error レベルの検出がなければ終了コード 0、あれば 1 なので、そのまま CI に組み込めます。

各レポートは常に 3 つのセクションを持ちます。**指標**（中間値をすべて出力し、どの段階でも不整合に気づけるように）、**モデルの仮定**（結論はこれらの仮定の下でのみ成立）、**今回検査していない破綻の形**（合格が「問題なし」と誤読されないように）。

## デモ：壊れたタワーディフェンス曲線を診断する

タワーディフェンスで最もよくある失敗は、ウェーブ HP 曲線を自由パラメータとして設計することです。壊れたものから始めます。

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

20 ウェーブ目は `P = 1.96`、つまり約半数が漏れます。ツールが両方の成長率を出力するのは、それを混同することが罠だからです。ウェーブごとの収入は 1.10 で伸びますが、**累積**ゴールドは 1.1884 で伸び、ずれの式に入れるべきは後者です。1.10 を使うと 11.3 倍の超過に見えますが実際は 2.61 倍——11.3 倍を前提に HP を削ると削りすぎます。

次にタワーの強化階段に別の問題がないか確認します。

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

独立した 2 つの検出です。強化は新規建設より厳密に効率が低いため、スロットに余裕のあるマップでは「一切強化しない」が最適手——強化システムは飾りになります。さらにスロットは 9 ウェーブ目で埋まり、以降は限界効率が 0.5 → 0.4 → 0.36 と落ちます。一定効率を前提に設計した曲線は終盤で意図より約 25% 難しくなりますが、表計算上は正常に見えます。

Boss ウェーブと検証すべき 4 つの購入戦略を含む完全なウォークスルーは [`workshop/tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md) にあります。

## ワークショップ

4 本のエンドツーエンドのウォークスルー。すべてのコマンドが実行可能で、掲載されている出力は実際の出力です。

| ワークショップ | サブタイプ | 到達する成果物 |
|--------------|----------|--------------|
| [`rts-counter-matrix.md`](workshop/rts-counter-matrix.md) | RTS | 単セル検査と均衡検査の両方を通るユニット表、TTC 検証つき |
| [`tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md) | タワーディフェンス | 20 ウェーブ分の 3 本の曲線、飽和ウェーブ、4 つの購入戦略 |
| [`turn-based-first-player.md`](workshop/turn-based-first-player.md) | ターン制 | `L` と `Δ` の 2 つの数値、およびそこから導かれる補償手段 |
| [`4x-economy-and-runaway.md`](workshop/4x-economy-and-runaway.md) | 4X | 目標帝国規模から逆算した収穫逓減係数 |

目的は数値を写すことではなく、**診断 → 修正 → 再検証**のループを回すことです。数値を変えるたびに毎回やることだからです。

## 開発

```bash
npm install            # typescript と @types/node のみ、いずれも devDependency
npm run verify         # 以下すべてを一括実行

npm test               # 244 テスト
npm run typecheck      # tsc --noEmit
npm run check:examples # steering の全計算例を再計算
npm run check:json     # テンプレートと hook を検証
```

テストは 3 層構成です。

- **`tests/unit/`** — steering の各計算例をテストオラクルとして使用
- **`tests/property/`** — 固定シードのランダム入力下での構造的不変条件（逆数性、単調性、予算保存）
- **`tests/integration/`** — 各テンプレートを実行し、宣言された `$expectedCodes` と完全一致するか検証。テンプレートの説明がツールの挙動からずれないようにする

## プロジェクト構成

```
kiro-strategy-expert/
├── POWER.md                    # AI アシスタント向けの主文書
├── steering/                   # ドメイン知識（10 本）
├── src/                        # 実行可能な検証層、ランタイム依存ゼロ（12 モジュール）
├── templates/                  # 設計テンプレート（27 個の JSON、7 カテゴリ）
│   ├── counter-matrices/       #   counter-matrix、equilibrium、ttc
│   ├── wave-curves/            #   wave-curve、tower-portfolio、tower-dominance
│   ├── economy-models/         #   economy
│   ├── turn-structures/        #   turn
│   ├── ai-difficulty/          #   ai-ladder
│   ├── map-geometry/           #   map
│   └── verification-protocols/ #   balance-tester に渡すシミュレーション仕様
├── tests/                      # unit / property / integration
├── workshop/                   # エンドツーエンドのウォークスルー（4 本）
├── hooks/                      # 自動ガイダンス hook（新旧両形式）
├── docs/build-spec.md          # 構築仕様と意思決定の記録
├── package.json
└── tsconfig.json
```

## トラブルシューティング

| 問題 | 対処 |
|------|------|
| サブタイプを聞かずにバランスの質問に答えてしまう | hook が未インストールか発火していません。インストール手順 2 を参照。hook は subagent 内では発火しません |
| `node src/cli.ts` が構文エラーになる | Node が 22.6 未満です。それ以前のバージョンでは TypeScript のネイティブ実行ができません |
| `node --test tests/` がテストを見つけない | ディレクトリではなく glob を渡してください：`node --test "tests/**/*.test.ts"`。`npm test` はすでにそうなっています |
| `npx tsc --noEmit` が `Cannot find type definition file for 'node'` を出す | 先に `npm install` を実行してください |
| `selftest` の項目が失敗する | steering の式と `src/` の実装が食い違っています。どちらかが誤りなので比較して修正してください。**許容誤差を広げて隠さないこと** |
| 有用だと分かっているユニットが「死んだユニット」と判定される | 行列モデルに次元が欠けています。通常は射程か速度です。ダメージを足すのではなく次元を追加してください（`unit-counters.md` §3.2） |
| 均衡 support の判定が不安定に見える | 比較プール内のユニット数が偶数かどうか確認してください。偶数個の純循環は退化します（`unit-counters.md` §4.2.1） |

## この Power ができないこと

明記します。書かなければ上界が実測値として扱われるからです。

- **面白いかどうかは判定できません。** 無敵解がないこと、難易度曲線が走廊内にあることは証明できます。「その意思決定に意味があると感じるか」は証明できません。それには人間によるプレイテストが必要です
- **プレイテスト能力はありません。** 「プレイヤーはこう感じる」という記述はすべて推論であり観測ではなく、その旨が明記されます
- **AI アルゴリズムの実装は扱いません。** どの行動レイヤーがどの意思決定を担うべきか、公平性をどう測るかは扱いますが、MCTS・GOAP・ビヘイビアツリー・influence map は扱いません
- **業界慣行に関する記述は `UNVERIFIED` です。** どの商業タイトルがどの難易度手法を使っているか、特定タイトルのパラメータ、典型的な 1 試合の長さ——すべて訓練データ由来で独自検証されておらず、バージョンによって変わります。確認日付つきの失効リストは `steering/verification-policy.md` §4 にあります

## 関連

- 上流プロジェクト：[kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- 構成テンプレート：[`kiro-slot-game-expert`](https://github.com/hoycdanny/kiro-slot-game-expert)
- アーキテクチャ基準：[`kiro-unity-accelerator`](https://github.com/hoycdanny/kiro-unity-accelerator)
- 相互参照：`kiro-economy-balancing-expert`（モンテカルロ手法、収益化）、`kiro-mmo-netcode-expert`（同期、チート対策）、`kiro-usability-expert`（人間によるユーザビリティテスト）

## セキュリティ

[CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) を参照してください。

## ライセンス

MIT。[LICENSE](LICENSE) を参照してください。
