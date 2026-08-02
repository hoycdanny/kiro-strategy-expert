# Kiro Strategy Expert

[English](README.md) | [繁體中文](README_ZH.md) | [简体中文](README_CN.md) | [日本語](README_JP.md) | [한국어](README_KR.md)

> **Note on language availability**: READMEs are provided in 5 languages. Steering files (the domain knowledge) are written in Traditional Chinese, and the Power responds in whichever language you write in. If a language barrier gets in your way, please open an issue.

A Kiro Power that turns your IDE into a strategy game design advisor. It covers four subtypes — RTS, turn-based, 4X, and tower defense — and ships **10 domain knowledge files, 11 executable balance checks, and 27 design templates**.

**Engine-agnostic by design.** This Power produces design specifications and verifiable models. It does not write Unity, Godot, Unreal, or Cocos code — that is the job of the corresponding engine Power.

## What makes this different from generic design advice

The Power will not answer a balance question until it knows which subtype you are building. That is not pedantry. The four subtypes' rules genuinely conflict:

| Question | RTS / turn-based answer | Tower defense answer |
|----------|------------------------|----------------------|
| "How do I verify there's no invincible unit?" | Run symmetric mirror matches, check unit usage rates, solve the matrix game for equilibrium support | **Mirror matches do not exist here.** Enemies don't build towers. You rank each tower's cost efficiency per wave instead |
| "Should counters be symmetric?" | Yes — if A counters B, B is countered by A | No — tower counters are one-directional; the reverse doesn't exist |
| "Should I add fog of war so scouting matters?" | Yes, RTS counters degenerate without it | No, hiding wave data just turns planning into trial and error |

Getting the *domain* wrong is far worse than getting a number wrong: you can follow an entirely inapplicable verification process to completion and conclude you're balanced.

## Features

- **Counter matrix verification** — Exchange rates with closed-form derivation, plus three computable failure criteria: invincible solutions, dead units, and units with no natural predator
- **Equilibrium support analysis** — Solves the matrix game to catch decorative units that pass every single-cell check but never see play
- **Time-to-counter (TTC)** — Determines whether a counter that exists on paper can actually arrive in time
- **Tower defense wave curves** — Pressure ratio `P(n)`, corridor checks, and the coupling between wave strength and income that most designs get wrong
- **Tower slot saturation** — Detects the invisible difficulty wall that appears when tower slots fill up and marginal efficiency drops
- **Resource economy** — Compounding worker growth, expansion payback, diminishing returns, runaway-leader compounding, decisive-point measurement
- **Turn structure** — Alpha strike quantification, AP carryover risk, first-player advantage with the required sample size
- **AI opponent fairness** — Difficulty ladder monotonicity, plus two tests that determine whether players can *prove* your AI cheats
- **Map geometry** — Earliest attack time, chokepoint defender advantage, scouting cost-effectiveness, cross-subtype vision misuse
- **Confidence tagging** — Every number is marked `HIGH` (derivable), `MEDIUM` (design convention), or `UNVERIFIED` (needs independent sourcing), with the arithmetic, the input choices, and any player-perception claim tagged **separately**

## Architecture

```
Developer (a design question in natural language)
    → AI Layer (clarify premises, select applicable rules, structure the answer)
        → Knowledge Layer: steering/     10 domain guides — the substance
        → Verification Layer: src/       11 executable checks, zero runtime dependencies
        → Starting Points: templates/    27 design templates, healthy and broken pairs
```

**There is no MCP server.** This is a Knowledge Base Power: it connects to nothing and controls no engine. `src/` is a local, pure-computation toolkit that turns the formulas in the steering files into commands you can run.

### The docs and the tools verify each other

Every worked example in the steering files has its intermediate values written out. `selftest` recomputes all of them:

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

If either side drifts, this fails. Building this layer surfaced five real errors in the knowledge files — including one where a documented formula overstated a difficulty divergence by 4× because two different growth rates were conflated. Those are recorded in [`docs/build-spec.md`](docs/build-spec.md).

## Prerequisites

- [Kiro IDE](https://kiro.dev/docs/getting-started/installation)
- **Node.js 22.6+** — only if you want to run the verification tools. Node executes the TypeScript directly, so there is no build step. The knowledge layer needs nothing installed.

## Installation

### Step 1 — Install the Power

Open Kiro → Powers panel → "+" → "Add Custom Power" → select this project's root directory.

### Step 2 — Install the auto-guidance hook (recommended)

This Power's core rule is *confirm the subtype before giving any balance number*. `POWER.md` states it, but the hook makes it happen on every turn instead of relying on self-discipline.

```bash
mkdir -p .kiro/hooks
cp hooks/strategy-expert-auto-activate.json .kiro/hooks/
```

Older Kiro builds use the `when`/`then` format instead:

```bash
cp hooks/pre-strategy-tool.kiro.hook .kiro/hooks/
```

**Install one, not both** — otherwise the same prompt gets injected twice per turn. See [`hooks/README.md`](hooks/README.md).

> Hooks do not fire inside subagents. Multi-agent pipelines that delegate to subagents fall back to the behavioural rules in `POWER.md`.

### Step 3 — Verify

Ask a design question. If Kiro reads `advisory-engagement.md` and asks which subtype you're building before quoting numbers, it's working.

## Usage

### Example prompts

```
"I'm making an RTS. Is this unit table balanced?"
"My tower defense gets impossible after wave 15. What's wrong?"
"Players say my AI cheats. How do I check whether they can prove it?"
"The player who moves first keeps winning in my turn-based game."
"My 4X match is decided by the halfway point but takes three more hours."
"How many matches do I need to run to detect a 1% first-player advantage?"
```

### Running the checks directly

```bash
node src/cli.ts --help                                                   # list commands
node src/cli.ts counter-matrix templates/counter-matrices/rts-5-unit-healthy.json
node src/cli.ts wave-curve      templates/wave-curves/td-20-wave-coupled.json
node src/cli.ts ai-ladder       templates/ai-difficulty/three-tier-fair.json
```

Exit code is 0 when there are no error-level findings and 1 when there are, so these drop straight into CI.

Every report has the same three sections: **metrics** (all intermediate values, so you can spot an inconsistency at any step), **model assumptions** (the conclusions only hold under these), and **what this check did NOT cover** (so a pass doesn't get read as "no problems").

## Demo: diagnose a broken tower defense curve

The most common tower defense failure is designing the wave HP curve as a free parameter. Start from a broken one:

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

Wave 20 has `P = 1.96`, meaning roughly half the wave leaks through. The tool reports both growth rates because mixing them up is the trap: per-wave income grows at 1.10, but *cumulative* gold grows at 1.1884, and only the second one belongs in the divergence formula. Using 1.10 would suggest an 11.3× overshoot when the real figure is 2.61× — and you'd cut far too much HP.

Now check whether the tower ladder adds a second problem:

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

Two independent findings. Upgrades are strictly less efficient than new towers, so on a map with spare slots the optimal play is to never upgrade — your upgrade system is decoration. And slots fill at wave 9, after which marginal efficiency drops from 0.5 to 0.4 to 0.36. A curve designed against a constant efficiency is therefore ~25% harder than intended in the late game, while the spreadsheet looks fine.

The full walkthrough, including Boss waves and the four purchase strategies you need to test, is in [`workshop/tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md).

## Workshops

Four end-to-end walkthroughs. Every command runs, and the output shown is the real output.

| Workshop | Subtype | What you end up with |
|----------|---------|----------------------|
| [`rts-counter-matrix.md`](workshop/rts-counter-matrix.md) | RTS | A unit table that passes both the single-cell and equilibrium checks, plus TTC verification |
| [`tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md) | Tower defense | Three curves over 20 waves, the saturation wave, four purchase strategies |
| [`turn-based-first-player.md`](workshop/turn-based-first-player.md) | Turn-based | `L` and `Δ`, and the compensation mechanism those two numbers imply |
| [`4x-economy-and-runaway.md`](workshop/4x-economy-and-runaway.md) | 4X | A diminishing-returns coefficient reverse-solved from your target empire size |

The point is not to copy numbers. It's to run the **diagnose → fix → re-verify** loop, which is what you'll do every time you change a value.

## Development

```bash
npm install            # typescript + @types/node, both devDependencies only
npm run verify         # everything below, in one shot

npm test               # 244 tests
npm run typecheck      # tsc --noEmit
npm run check:examples # recompute every worked example in the steering files
npm run check:json     # validate templates and hooks
```

Tests are organised in three layers:

- **`tests/unit/`** — every documented worked example, used as a test oracle
- **`tests/property/`** — structural invariants under seeded random input (reciprocity, monotonicity, budget conservation)
- **`tests/integration/`** — runs every template and asserts its declared `$expectedCodes` match exactly, so template docs cannot drift from tool behaviour

## Project structure

```
kiro-strategy-expert/
├── POWER.md                    # Main document for the AI assistant
├── steering/                   # Domain knowledge (10 files)
├── src/                        # Executable verification, zero runtime deps (12 modules)
├── templates/                  # Design templates (27 JSON, 7 categories)
│   ├── counter-matrices/       #   counter-matrix, equilibrium, ttc
│   ├── wave-curves/            #   wave-curve, tower-portfolio, tower-dominance
│   ├── economy-models/         #   economy
│   ├── turn-structures/        #   turn
│   ├── ai-difficulty/          #   ai-ladder
│   ├── map-geometry/           #   map
│   └── verification-protocols/ #   simulation specs for a balance-tester
├── tests/                      # unit / property / integration
├── workshop/                   # End-to-end walkthroughs (4)
├── hooks/                      # Auto-guidance hook (both formats)
├── docs/build-spec.md          # Build spec and decision record
├── package.json
└── tsconfig.json
```

## Troubleshooting

| Problem | Solution |
|---------|----------|
| The Power answers balance questions without asking about the subtype | The hook isn't installed or isn't firing. See Installation Step 2. Note hooks don't fire in subagents |
| `node src/cli.ts` fails with a syntax error | Node is older than 22.6. Native TypeScript execution isn't available before then |
| `node --test tests/` finds nothing | Pass a glob, not a directory: `node --test "tests/**/*.test.ts"`. `npm test` already does this |
| `npx tsc --noEmit` reports `Cannot find type definition file for 'node'` | Run `npm install` first |
| A `selftest` item fails | The steering formula and the `src/` implementation disagree. One of them is wrong — compare them. **Do not widen the tolerance to hide it** |
| A check says my unit is dead but I know it's useful | The matrix model is missing a dimension, usually range or speed. Add the dimension rather than adding damage — see `unit-counters.md` §3.2 |
| The equilibrium support verdict looks unstable | Check whether your comparable pool has an even number of units. Even-sized pure cycles are degenerate — see `unit-counters.md` §4.2.1 |

## What this Power cannot do

Stated plainly, because the alternative is letting an upper bound get mistaken for a measurement:

- **It cannot tell you whether your game is fun.** It can prove there is no invincible solution and that the difficulty curve stays in its corridor. It cannot prove a decision feels meaningful. That needs human playtesting
- **It has no playtest capability.** Every statement about what players will feel is an inference, not an observation, and is labelled as such
- **It does not implement AI algorithms.** It covers which behavioural layer should own which decision and how to measure fairness — not MCTS, GOAP, behaviour trees, or influence maps
- **Industry-practice claims are `UNVERIFIED`.** Which commercial games use which difficulty technique, specific published parameters, typical match lengths — all of it comes from training data, is not independently verified, and changes between versions. The expiry list with check dates is in `steering/verification-policy.md` §4

## Related

- Upstream project: [kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- Structural template: [`kiro-slot-game-expert`](https://github.com/hoycdanny/kiro-slot-game-expert)
- Architecture standard: [`kiro-unity-accelerator`](https://github.com/hoycdanny/kiro-unity-accelerator)
- Cross-references: `kiro-economy-balancing-expert` (Monte Carlo methodology, monetisation), `kiro-mmo-netcode-expert` (sync, anti-cheat), `kiro-usability-expert` (human playtesting)

## Security

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications).

## License

MIT. See [LICENSE](LICENSE).
