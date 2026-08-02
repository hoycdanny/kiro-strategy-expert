# Contributing Guidelines

Thank you for your interest in contributing. Whether it's a bug report, a new steering section, a correction, or additional documentation, we value feedback and contributions from the community.

Please read this document before submitting issues or pull requests.

## Reporting Bugs / Feature Requests

Use the GitHub issue tracker. Before filing, check existing open and recently closed issues to avoid duplicates.

For this project specifically, the most valuable bug reports are:

- **A `selftest` failure.** If `node src/cli.ts selftest` reports a failing item, that means a steering file's formula and the `src/` implementation disagree. One of them is wrong. Include the failing row from the table — it names the steering section it came from.
- **A formula in a steering file that you cannot reproduce.** Everything tagged `HIGH` is supposed to be derivable by hand. If you can't reproduce it, that is a defect, not a matter of opinion.
- **A check that gives a verdict you can prove wrong.** For example: a unit flagged as dead that is demonstrably useful. Include the input JSON so the case can be reproduced.

Useful details to include:

- A reproducible test case, or the input JSON you fed to a command
- Your Node version (`node --version`) — TypeScript execution needs 22.6+
- Anything unusual about your environment

## Contributing via Pull Requests

Before sending a pull request, please ensure that:

1. You are working against the latest source on the *main* branch.
2. You have checked existing open and recently merged pull requests.
3. You have opened an issue to discuss anything substantial, so effort isn't duplicated.

### Verification is required, not optional

This project's whole premise is that its numbers can be independently recomputed. So:

```bash
npm install
npm run verify   # typecheck + tests + steering examples + JSON validation
```

Or run the stages individually while iterating:

```bash
npm run typecheck      # tsc --noEmit must be clean
npm test               # 244 tests must pass
npm run check:examples # every worked example in the steering files must reproduce
npm run check:json     # templates and hooks must be valid and declare required fields
```

**All four must pass.** CI runs them on Node 22.x and 24.x for every push and pull request.

### If you change a steering file

- **Changing a formula or a worked example** means `src/` and its tests probably need to change too. `check:examples` will tell you.
- **Every number needs a confidence tag.** `HIGH` (derivable), `MEDIUM` (design convention, with the reasoning stated), or `UNVERIFIED` (needs independent sourcing). Tag the arithmetic, the choice of inputs, and any claim about player perception **separately** — mixing them into one tag makes it impossible for a reader to know what to verify and what to measure.
- **`MEDIUM` needs a stated reason.** "This is the convention" is not a reason. Write down why the corridor is where it is, and what premise would move it.
- **`UNVERIFIED` needs a route to a trustworthy value.** Don't just label a guess; say how the reader can obtain a real number (e.g. "run an A/B playtest with two groups").
- **Anything that can expire needs a check date** in `verification-policy.md` §4.
- **Show intermediate values.** A conclusion the reader can't recompute is a conclusion they can't correct.
- **Don't duplicate content across files.** Duplicated text drifts. Use cross-references in the form `` `file.md` §4.2 ``.
- Follow `steering/language-zh-tw.md`: Taiwanese technical terminology, formulas in code blocks, matrices in monospace blocks rather than Markdown tables.

### If you change `src/`

- **Zero runtime dependencies.** `typescript` and `@types/node` are devDependencies for type checking only. Please keep it that way — it's what makes the tools runnable without an install step.
- Use erasable TypeScript syntax only (no `enum`, no parameter properties, no `namespace`), because Node strips types rather than compiling them.
- Every check must cite its source: each finding carries a `reference` pointing at a steering file and section number. There is a test that enforces this.
- Every `CheckResult` must populate `assumptions` and `notChecked`. A report without them can't be interpreted. There is a test that enforces this too.
- Finding codes are a stable interface. Renaming one is a breaking change for anyone using them in CI.

### If you add or change a template

- Templates go in a `templates/<category>/` directory and must declare `$comment` (what it demonstrates and why it matters) and `$command`.
- `$expectedCodes` must match the actual findings **exactly**. `tests/integration/templates.test.ts` enforces this, so a template's prose can't drift from what the tool actually reports.
- Prefer contributing a **broken** template alongside a healthy one. Broken templates aren't filler — they're how we confirm the checks actually catch things, and they're the fastest way to understand what a criterion means.

### If you change a workshop

Every command in a workshop must run, and the output shown must be the real output. Re-run the commands and paste what you get. Invented output is worse than no output.

### Multilingual READMEs

If you modify `README.md`, consider whether the same change belongs in `README_ZH.md`, `README_CN.md`, `README_JP.md`, and `README_KR.md`. Numbers that appear in more than one README (test counts, template counts) must be consistent.

### Sending the pull request

1. Fork the repository.
2. Modify the source, focusing on your specific change. Please don't reformat unrelated code — it makes the actual change hard to review.
3. Ensure the three verification commands pass.
4. Commit with clear messages.
5. Open a pull request and answer the default questions in the template.
6. Watch for CI failures and stay engaged in the conversation.

GitHub has additional documentation on [forking a repository](https://help.github.com/articles/fork-a-repo/) and [creating a pull request](https://help.github.com/articles/creating-a-pull-request/).

## What this project will not accept

Stated up front to save everyone's time:

- **Engine-specific code.** This is an engine-agnostic Power. Unity/Godot/Unreal/Cocos implementations belong in the corresponding engine Power.
- **Numbers without a model.** A value nobody can recompute becomes a value nobody can correct when the premises change.
- **"The industry generally does X" as a justification.** Either give a derivable reason or tag it `UNVERIFIED` and say how to verify it.
- **Claims about what players feel, stated as fact.** This Power has no playtest capability. Inferences must be labelled as inferences.
- **Widening a test tolerance to make a failure go away.** If `selftest` fails, the docs and the code disagree; find out which one is wrong.

## Finding contributions to work on

Looking at existing issues is a good way to start. Issues labelled 'help wanted' are a good entry point.

Particularly welcome:

- Additional verification-protocol specs for simulation scenarios not yet covered
- Templates from real projects (with numbers changed if they're confidential) — especially broken ones with a diagnosis
- Corrections to any `HIGH` claim you can't reproduce

## Code of Conduct

This project has adopted the [Amazon Open Source Code of Conduct](https://aws.github.io/code-of-conduct). For more information see the [Code of Conduct FAQ](https://aws.github.io/code-of-conduct-faq) or contact opensource-codeofconduct@amazon.com with any additional questions or comments.

## Security issue notifications

If you discover a potential security issue in this project, please notify AWS/Amazon Security via our [vulnerability reporting page](https://aws.amazon.com/security/vulnerability-reporting/). Please do **not** create a public GitHub issue.

## Licensing

See the [LICENSE](LICENSE) file. We will ask you to confirm the licensing of your contribution.
