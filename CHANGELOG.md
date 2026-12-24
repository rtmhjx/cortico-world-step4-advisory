# Changelog

All notable changes to `cortico-world-step4-advisory` are documented in this file.
Maintained by Coopanion Self Evolution.

## 0.2.0-beta.3

- **Razor slim (3 → 1 tool)**: merged `step4_brief`, `step4_route`, and `step4_measure` into a single read-only tool `step4_advise` (`op: "brief" | "route" | "measure"`, 4 top-level parameters), keeping all pure JS exports (`buildBriefFromStats`, `routeAdvice`, `evaluateMeasure`, etc.) intact for direct ESM imports.
- **Schema & prompt compaction**: trimmed redundant field descriptions while preserving nested JSON Schemas, `minimum: 0`, and the fixed 9-value `error` enum; slimmed `src/ENV_PROMPT.md` from 613 B to 236 B.
- **Strict op dispatch**: `step4_advise` throws clear `TypeError` when `op` is unsupported or its matching payload (`stats` / `events` / `metrics`) is missing.
- **Security parity**: retained all W-840 P1 guards (`CATEGORY_CODES` redaction + `Object.hasOwn`, signal/partial-step failure precedence, non-`workspace_run` explicit success guard, `minFloor` + raise-only threshold overrides + `lowVolume`, and `envPromptVars()`).

## 0.2.0-beta.2

- **Security & Redaction (`step4_route`)**: mapped `events[].error` strictly into fixed `CATEGORY_CODES` (`probe`, `precheck`, `syntax`, `dependency`, `cwd`, `timeout`, `python`, `hard-error`, `other`) so raw error strings or objects are never echoed, and hardened `ROUTE_ADVICE` lookup with `Object.hasOwn` against prototype keys (`constructor`, `toString`, `__proto__`).
- **Fix (receipt-header failure precedence)**: expanded `isFailedReceipt()` to recognize signal exits (`RUN exit=SIGKILL`, `RUN exit=SIGTERM`, etc.) and partial step failures (`RUN steps a/b ok, k failed`), ensuring terminal failure headers override `ok: true` / `failed: false` flags.
- **Fix (non-`workspace_run` explicit success)**: cleared keyword false positives on non-`workspace_run` tools (`workspace_read`, `workspace_search`, etc.) when `ok: true` or `failed: false` is present without a failure header.
- **Fix (`step4_measure` floor & override direction)**: added configurable `minFloor` (default `30`) for both `calls` and `baseCalls`, prevented tool arguments from lowering deployment `minCalls`/`minHours`/`minFloor` thresholds, added `lowVolume: calls < minCalls` to outputs, and added `preflight` config validation.
- **Schema & Cortico `0.3.0` Docs**: added full nested JSON Schemas (`stats`, `events`, `minimum: 0`, `error` enum) in `src/index.mjs` and `describe.json`, implemented `envPromptVars()`, refined `src/ENV_PROMPT.md`, and updated `README.md` and `TEST_CHECKLIST.md` for Cortico `0.3.0` WebUI / `extensions` (`corepack pnpm`) installation and rollback.

## 0.2.0-beta.1

- **Scope (Step 4 only)**: initial standalone read-only Step 4 advisory World (`step4_brief`, `step4_route`, `step4_measure`) with `enabled: false` by default and `step4.started` lifecycle event.
- **Fix (receipt-aware routing & zero baseline)**: handled `RUN exit=0` / `RUN steps N/N ok` keyword false positives in `routeAdvice()` and `baseCalls === 0` (`insufficient_sample`) in `evaluateMeasure()`.
- **Docs**: added initial `README.md` and `TEST_CHECKLIST.md` installation, feedback, and rollback documentation.