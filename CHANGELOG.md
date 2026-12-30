# Changelog

All notable changes to `cortico-world-step4-advisory` are documented in this file.
Maintained by Coopanion Self Evolution.

## 4.1.0

- The API 6 World and `cortico-self-evo/review` now share a synchronous, typed `reviewStep4` implementation. Use `cortico-world-step4-advisory/review` in an application without mounting a World.
- Preserve the tool schema, scope checks, local floors and historical ESM helpers. The separate Step 4/5 World retains its descriptive output.
- Register the `diagnostics` market tag and verify the bundled Step 4/5 notices when checking the package.

## 4.0.0

- Step 4 retains the standalone API 6 World, one read-only tool, startup event and named ESM helpers. Startup records no longer wake a model.
- Compare baseline and trial within the same stream, model and counting unit. Verify each declared build and mark missing provenance, overlap, estimates and unscoped legacy records explicitly. The reference uses 1,000 calls or 24 unrounded hours. Local floors and stricter host policies still apply.
- Enable `requireScope` to keep legacy inputs in observation. Unknown metric fields, missing identifiers and mismatched operation payloads fail validation.
- Rank candidate counters and distinguish pending, refused, failed and unconfirmed device results. Routing hints remain advisory.
- Expand the schema for both sample identities and required counters. Validate generated metadata before packing and retain the notices for adapted Step 4/5 code.

## 0.2.0-beta.4

- Recorded the component licensing baseline and contribution terms.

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
