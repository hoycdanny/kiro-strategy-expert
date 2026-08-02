# Kiro 전략 게임 설계 전문가

[English](README.md) | [繁體中文](README_ZH.md) | [简体中文](README_CN.md) | [日本語](README_JP.md) | [한국어](README_KR.md)

> **언어 안내**: README는 5개 언어로 제공됩니다. steering(도메인 지식)은 번체 중국어로 작성되어 있으며, Power는 질문한 언어로 응답합니다. 언어가 장벽이 된다면 issue를 남겨 주세요.

Kiro를 전략 게임 설계 어드바이저로 바꿔주는 Power입니다. RTS·턴제·4X·타워 디펜스 네 가지 서브타입을 다루며, **10개의 도메인 지식 파일, 11개의 실행 가능한 밸런스 검사, 27개의 설계 템플릿**을 포함합니다.

**설계 단계부터 엔진 중립적입니다.** 이 Power가 산출하는 것은 설계 명세와 검증 가능한 모델이며, Unity／Godot／Unreal／Cocos 코드는 작성하지 않습니다. 그것은 해당 엔진 Power의 역할입니다.

## 일반적인 설계 조언과 다른 점

이 Power는 서브타입이 확정되기 전에는 밸런스 질문에 답하지 않습니다. 까다롭기 때문이 아니라, 네 서브타입의 원칙이 실제로 서로 충돌하기 때문입니다.

| 질문 | RTS／턴제의 정답 | 타워 디펜스의 정답 |
|------|----------------|------------------|
| "무적 유닛이 없다는 걸 어떻게 검증하나?" | 대칭 미러 매치 승률, 유닛 사용률, 행렬 게임의 균형 support 풀이 | **여기엔 미러 매치가 존재하지 않습니다.** 적은 타워를 짓지 않습니다. 대신 웨이브별로 각 타워의 비용 효율을 순위화합니다 |
| "상성은 대칭이어야 하나?" | 그렇습니다 — A가 B에 강하면 B는 A에 약합니다 | 아닙니다 — 타워의 상성은 일방향이며 역방향은 존재하지 않습니다 |
| "정찰에 가치를 주려고 전장의 안개를 넣어야 하나?" | 넣어야 합니다. 안개가 없으면 RTS의 상성 시스템이 퇴화합니다 | 넣지 마세요. 웨이브 정보를 숨기면 계획이 시행착오로 바뀔 뿐입니다 |

**영역을 틀리는 것은 숫자를 틀리는 것보다 훨씬 심각합니다.** 전혀 적용되지 않는 검증 절차를 끝까지 수행하고 밸런스가 맞다고 결론 내리게 됩니다.

## 주요 기능

- **상성 행렬 검증** — 교환비의 닫힌 형식 도출과 계산 가능한 세 가지 파탄 판정: 무적해, 죽은 유닛, 천적이 없는 유닛
- **균형 support 분석** — 행렬 게임을 풀어 단일 셀 검사를 모두 통과하는데도 실전에서 쓰이지 않는 "장식 유닛"을 탐지
- **TTC(대응 수단 도달 시간)** — 서류상 존재하는 상성이 실전에서 제때 도착하는지 판정
- **타워 디펜스 웨이브 곡선** — 압력비 `P(n)`, 회랑 검사, 그리고 대부분의 설계가 틀리는 "웨이브 강도와 수입의 결합"
- **타워 슬롯 포화** — 슬롯이 채워져 한계 효율이 떨어질 때 나타나는 보이지 않는 난이도 벽 탐지
- **자원 경제** — 채집 복리, 확장 회수 기간, 수확 체감, runaway leader의 복리, 승부 결정 시점 측정
- **턴 구조** — alpha strike 정량화, AP 이월 리스크, 선공 이점과 필요 표본 수
- **AI 상대의 공정성** — 난이도 계단의 단조성, 그리고 플레이어가 AI의 치트를 **증명할 수 있는지** 판정하는 두 가지 테스트
- **맵 기하** — 최단 공격 도달 시간, 애로에서의 수비 측 우위, 정찰의 비용 대비 효과, 서브타입 간 시야 규칙 오용
- **신뢰도 표기** — 모든 수치에 `HIGH`(도출 가능)／`MEDIUM`(설계 관례)／`UNVERIFIED`(독자 검증 필요)를 부여하고, **산술·입력 선택·플레이어 지각에 관한 주장을 각각 따로** 표기

## 아키텍처

```
개발자(자연어로 된 설계 질문)
    → AI 레이어(전제 정리, 적용할 원칙 선택, 답변 구성)
        → 지식 레이어: steering/     10개의 도메인 가이드 — 본체
        → 검증 레이어: src/          11개의 실행 가능한 검사, 런타임 의존성 0
        → 초기값: templates/         27개의 설계 템플릿, 건전판과 파탄판 쌍
```

**MCP 서버가 없습니다.** 이것은 Knowledge Base 형태의 Power입니다. 외부 서비스에 연결하지 않고 어떤 엔진도 제어하지 않습니다. `src/`는 로컬에서 동작하는 순수 계산 도구로, steering의 수식을 실행 가능한 명령으로 바꾼 것입니다.

### 문서와 도구가 서로를 검증합니다

steering의 각 계산 예제에는 중간값이 모두 적혀 있습니다. `selftest`가 그 전부를 다시 계산합니다.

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

어느 한쪽이라도 어긋나면 실패합니다. 이 레이어를 만드는 과정에서 지식 파일 쪽의 실제 오류 5건이 발견되었습니다. 그중 하나는 두 종류의 성장률이 혼용되어 난이도 편차를 4배 과대평가한 것이었습니다. 기록은 [`docs/build-spec.md`](docs/build-spec.md)에 있습니다.

## 사전 요구사항

- [Kiro IDE](https://kiro.dev/docs/getting-started/installation)
- **Node.js 22.6 이상** — 검증 도구를 실행할 때만 필요합니다. Node가 TypeScript를 직접 실행하므로 빌드 단계가 없습니다. 지식 레이어 자체는 아무것도 설치할 필요가 없습니다.

## 설치

### 1단계 — Power 설치

Kiro 실행 → Powers 패널 → "+" → "Add Custom Power" → 이 프로젝트의 루트 디렉터리 선택.

### 2단계 — 자동 안내 hook 설치(권장)

이 Power의 핵심 규칙은 **서브타입이 확정되기 전에는 밸런스 수치를 제시하지 않는다**입니다. `POWER.md`에 명시되어 있지만, hook을 넣으면 자율에 의존하지 않고 매 턴 실제로 실행됩니다.

```bash
mkdir -p .kiro/hooks
cp hooks/strategy-expert-auto-activate.json .kiro/hooks/
```

구버전 Kiro는 `when`／`then` 형식을 사용합니다.

```bash
cp hooks/pre-strategy-tool.kiro.hook .kiro/hooks/
```

**둘 중 하나만 설치하세요.** 둘 다 넣으면 같은 프롬프트가 매 턴 두 번 주입됩니다. 자세한 내용은 [`hooks/README.md`](hooks/README.md).

> Hooks는 subagent 내부에서는 발동하지 않습니다. subagent에 위임하는 멀티 에이전트 구성에서는 `POWER.md`의 행동 규범에 의존합니다.

### 3단계 — 확인

설계 질문을 하나 해보세요. Kiro가 수치를 제시하기 전에 `advisory-engagement.md`를 읽고 어떤 서브타입인지 되물으면 정상 작동입니다.

## 사용법

### 프롬프트 예시

```
"RTS를 만들고 있습니다. 이 유닛 표는 밸런스가 맞습니까?"
"제 타워 디펜스가 15웨이브 이후 클리어 불가능해집니다. 원인이 뭘까요?"
"플레이어들이 AI가 치트한다고 합니다. 증명 가능한지 어떻게 확인하나요?"
"턴제 게임에서 먼저 움직이는 플레이어가 계속 이깁니다."
"제 4X는 중반에 승부가 갈리는데 3시간을 더 해야 합니다."
"1% 선공 이점을 검출하려면 몇 판을 돌려야 합니까?"
```

### 검사를 직접 실행하기

```bash
node src/cli.ts --help                                                   # 명령 목록
node src/cli.ts counter-matrix templates/counter-matrices/rts-5-unit-healthy.json
node src/cli.ts wave-curve      templates/wave-curves/td-20-wave-coupled.json
node src/cli.ts ai-ladder       templates/ai-difficulty/three-tier-fair.json
```

error 수준 탐지가 없으면 종료 코드 0, 있으면 1이므로 그대로 CI에 넣을 수 있습니다.

모든 리포트는 항상 세 개의 섹션을 갖습니다. **지표**(중간값을 모두 출력하여 어느 단계에서든 불일치를 발견할 수 있게), **모델 가정**(결론은 이 가정 아래에서만 성립), **이번에 검사하지 않은 파탄 유형**(통과가 "문제 없음"으로 오독되지 않도록).

## 데모: 망가진 타워 디펜스 곡선 진단하기

타워 디펜스에서 가장 흔한 실패는 웨이브 HP 곡선을 자유 파라미터로 설계하는 것입니다. 망가진 것부터 시작합니다.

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

20웨이브의 `P = 1.96`, 즉 약 절반이 새어 나갑니다. 도구가 두 성장률을 모두 출력하는 이유는 이를 혼동하는 것이 바로 함정이기 때문입니다. 웨이브당 수입은 1.10으로 늘지만 **누적** 골드는 1.1884로 늘고, 편차 공식에 넣어야 하는 것은 후자입니다. 1.10을 쓰면 11.3배 초과로 보이지만 실제는 2.61배 — 11.3배를 전제로 HP를 깎으면 지나치게 깎습니다.

이제 타워 강화 계단에 다른 문제가 없는지 확인합니다.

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

독립적인 두 가지 탐지입니다. 강화는 신규 건설보다 엄격하게 효율이 낮으므로, 슬롯이 여유로운 맵에서는 "절대 강화하지 않기"가 최적해 — 강화 시스템이 장식이 됩니다. 또 슬롯은 9웨이브에서 채워지고, 이후 한계 효율이 0.5 → 0.4 → 0.36으로 떨어집니다. 일정한 효율을 전제로 설계한 곡선은 후반에 의도보다 약 25% 어려워지지만, 스프레드시트상으로는 정상으로 보입니다.

Boss 웨이브와 반드시 검증해야 하는 네 가지 구매 전략을 포함한 전체 워크스루는 [`workshop/tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md)에 있습니다.

## 워크숍

네 편의 엔드투엔드 워크스루. 모든 명령이 실행 가능하며, 게재된 출력은 실제 출력입니다.

| 워크숍 | 서브타입 | 최종 산출물 |
|-------|--------|-----------|
| [`rts-counter-matrix.md`](workshop/rts-counter-matrix.md) | RTS | 단일 셀 검사와 균형 검사를 모두 통과하는 유닛 표, TTC 검증 포함 |
| [`tower-defense-wave-curve.md`](workshop/tower-defense-wave-curve.md) | 타워 디펜스 | 20웨이브의 세 곡선, 포화 웨이브, 네 가지 구매 전략 |
| [`turn-based-first-player.md`](workshop/turn-based-first-player.md) | 턴제 | `L`과 `Δ` 두 수치, 그리고 그로부터 도출되는 보상 수단 |
| [`4x-economy-and-runaway.md`](workshop/4x-economy-and-runaway.md) | 4X | 목표 제국 규모에서 역산한 수확 체감 계수 |

목적은 수치를 베끼는 것이 아니라 **진단 → 수정 → 재검증** 루프를 돌리는 것입니다. 수치를 바꿀 때마다 매번 하게 될 일이기 때문입니다.

## 개발

```bash
npm install            # typescript와 @types/node만, 둘 다 devDependency
npm run verify         # 아래 전부를 한 번에 실행

npm test               # 244개 테스트
npm run typecheck      # tsc --noEmit
npm run check:examples # steering의 모든 계산 예제 재계산
npm run check:json     # 템플릿과 hook 검증
```

테스트는 3계층 구성입니다.

- **`tests/unit/`** — steering의 각 계산 예제를 테스트 오라클로 사용
- **`tests/property/`** — 고정 시드 랜덤 입력에서의 구조적 불변식(역수성, 단조성, 예산 보존)
- **`tests/integration/`** — 각 템플릿을 실행하고 선언된 `$expectedCodes`와 완전히 일치하는지 검증. 템플릿 설명이 도구 동작에서 어긋나지 않게 합니다

## 프로젝트 구조

```
kiro-strategy-expert/
├── POWER.md                    # AI 어시스턴트용 주 문서
├── steering/                   # 도메인 지식(10개)
├── src/                        # 실행 가능한 검증 레이어, 런타임 의존성 0(12개 모듈)
├── templates/                  # 설계 템플릿(27개 JSON, 7개 카테고리)
│   ├── counter-matrices/       #   counter-matrix、equilibrium、ttc
│   ├── wave-curves/            #   wave-curve、tower-portfolio、tower-dominance
│   ├── economy-models/         #   economy
│   ├── turn-structures/        #   turn
│   ├── ai-difficulty/          #   ai-ladder
│   ├── map-geometry/           #   map
│   └── verification-protocols/ #   balance-tester에 전달할 시뮬레이션 명세
├── tests/                      # unit / property / integration
├── workshop/                   # 엔드투엔드 워크스루(4편)
├── hooks/                      # 자동 안내 hook(신·구 두 형식)
├── docs/build-spec.md          # 구축 명세와 의사결정 기록
├── package.json
└── tsconfig.json
```

## 문제 해결

| 문제 | 대처 |
|------|------|
| 서브타입을 묻지 않고 밸런스 질문에 바로 답한다 | hook이 설치되지 않았거나 발동하지 않습니다. 설치 2단계 참조. hook은 subagent 내부에서 발동하지 않습니다 |
| `node src/cli.ts`가 구문 오류를 낸다 | Node가 22.6 미만입니다. 그 이전 버전에는 TypeScript 네이티브 실행이 없습니다 |
| `node --test tests/`가 테스트를 찾지 못한다 | 디렉터리가 아니라 glob을 넘기세요: `node --test "tests/**/*.test.ts"`. `npm test`는 이미 그렇게 되어 있습니다 |
| `npx tsc --noEmit`이 `Cannot find type definition file for 'node'`를 낸다 | 먼저 `npm install`을 실행하세요 |
| `selftest` 항목이 실패한다 | steering의 식과 `src/`의 구현이 어긋나 있습니다. 한쪽이 틀렸으니 비교해 수정하세요. **허용 오차를 넓혀 감추지 마세요** |
| 유용하다고 알고 있는 유닛이 "죽은 유닛"으로 판정된다 | 행렬 모델에 차원이 빠져 있습니다. 보통 사거리나 속도입니다. 데미지를 더하지 말고 차원을 추가하세요(`unit-counters.md` §3.2) |
| 균형 support 판정이 불안정해 보인다 | 비교 풀의 유닛 수가 짝수인지 확인하세요. 짝수 개의 순수 순환은 퇴화합니다(`unit-counters.md` §4.2.1) |

## 이 Power가 할 수 없는 것

명시합니다. 적지 않으면 상계가 실측값으로 취급되기 때문입니다.

- **재미있는지는 판정할 수 없습니다.** 무적해가 없고 난이도 곡선이 회랑 안에 있다는 것은 증명할 수 있습니다. "그 의사결정이 의미 있게 느껴지는지"는 증명할 수 없습니다. 그것은 사람에 의한 플레이테스트가 필요합니다
- **플레이테스트 능력이 없습니다.** "플레이어는 이렇게 느낀다"는 서술은 모두 추론이며 관측이 아니고, 그 점이 명시됩니다
- **AI 알고리즘 구현은 다루지 않습니다.** 어느 행동 레이어가 어떤 의사결정을 맡아야 하는지, 공정성을 어떻게 측정하는지는 다루지만 MCTS·GOAP·비헤이비어 트리·influence map은 다루지 않습니다
- **업계 관행에 관한 서술은 `UNVERIFIED`입니다.** 어떤 상업 타이틀이 어떤 난이도 기법을 쓰는지, 특정 타이틀의 파라미터, 전형적인 한 판의 길이 — 모두 학습 데이터에서 온 것이며 독자 검증되지 않았고 버전에 따라 변합니다. 확인 날짜가 붙은 만료 목록은 `steering/verification-policy.md` §4에 있습니다

## 관련

- 상위 프로젝트: [kiro-multi-agent-game-studio](https://github.com/hoycdanny/kiro-multi-agent-game-studio)
- 구조 템플릿: [`kiro-slot-game-expert`](https://github.com/hoycdanny/kiro-slot-game-expert)
- 아키텍처 기준: [`kiro-unity-accelerator`](https://github.com/hoycdanny/kiro-unity-accelerator)
- 상호 참조: `kiro-economy-balancing-expert`(몬테카를로 방법론, 수익화), `kiro-mmo-netcode-expert`(동기화, 치트 방지), `kiro-usability-expert`(사람에 의한 사용성 테스트)

## 보안

[CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications)을 참조하세요.

## 라이선스

MIT. [LICENSE](LICENSE)를 참조하세요.
