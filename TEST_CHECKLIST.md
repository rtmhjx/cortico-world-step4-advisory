# Internal Beta Test Checklist (`0.2.0-beta.3`)

Transitional read-only supplement for `cortico-world-self-evolution` `3.5.x` (planned to merge back into main package). Covers signal summary (`brief`), anti-repeat routing (`route`), and metric evaluation (`measure`).

## Install & Default-Off
- [ ] Node.js `>= 22`, `corepack pnpm` available, isolated Cortico `0.3.0` test instance only.
- [ ] `cd <Cortico>/extensions && corepack pnpm add /abs/path/to/cortico-world-step4-advisory-0.2.0-beta.3.tgz`.
- [ ] `corepack pnpm check:extension ./extensions/node_modules/cortico-world-step4-advisory` -> `Extension check passed.`
- [ ] Before opt-in, `step4` stays disabled (`enabled: false`, `mounted=0`).

## Enable & Smoke Tests (`step4_advise`)
- [ ] Enable `worlds.step4` (`enabled: true`) and restart; confirm `step4.started` emitted.
- [ ] `op: "brief"`: empty `stats` returns `null`; positive counts pick top topic; invalid/negative counts throw `TypeError`.
- [ ] `op: "route"`:
  - `RUN exit=0` or 3x `workspace_read`/`workspace_search` with `ok: true` and error keywords -> `action: "continue"`, `streak: 0`, `category: null`.
  - `RUN exit=SIGTERM` or `RUN steps 2/3 ok, 1 failed` with `ok: true` -> `action: "inspect-failure"`, `streak: 1`.
  - Raw strings/objects/`constructor`/`__proto__` in `error` -> fixed 9-value `CATEGORY_CODES` enum, never echoed.
- [ ] `op: "measure"`:
  - `baseCalls: 0` or `calls < minFloor (30)` -> `phase: "observe"`, `decision: "insufficient_sample"`.
  - Passing `minCalls: 0, minHours: 0, minFloor: 0` cannot lower deployment thresholds.
  - `calls >= minFloor` and `calls < minCalls` sets `lowVolume: true`; human confirmation required on `request-review` and `withdraw`.
- [ ] Missing/mismatched payload (e.g., `op: "brief"` without `stats`, unknown `op`) throws `TypeError`.

## Uninstall
- [ ] Remove `worlds.step4`, restart, and run `cd <Cortico>/extensions && corepack pnpm remove cortico-world-step4-advisory`.