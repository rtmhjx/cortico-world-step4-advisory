# cortico-world-step4-advisory

Read-only Step 4 advisory World for Cortico `0.3.0` (`cortico.kind = "world"`, `cortico.api = 6`).
Maintained by **Coopanion Self Evolution**.

- **Target audience**: users already running `cortico-world-self-evolution` `3.5.x` who want to drop in Step 4 advisory checks as an add-on.
- **Core purpose**: read-only signal summary (`brief`), anti-repeat receipt-aware routing (`route`), and human-gated metric evaluation (`measure`).
- **Transitional package**: standalone supplement during the beta period; scheduled to be merged back into `cortico-world-self-evolution`.

## Install & Enable (Isolated Cortico `0.3.0` Test Instance)

```bash
cd <Cortico>/extensions
corepack pnpm add /abs/path/to/cortico-world-step4-advisory-0.2.0-beta.3.tgz
```

Default state is disabled (`enabled: false`). Enable in `deployments/<bot-name>/config.json` (or WebUI) and restart:

```json
{
  "worlds": {
    "step4": { "enabled": true, "minCalls": 1000, "minHours": 24, "minFloor": 30 }
  }
}
```

Verify contract from `<Cortico>` root:

```bash
corepack pnpm check:extension ./extensions/node_modules/cortico-world-step4-advisory
```

## Tool (`step4_advise`, read-only, `blocking: false`)

- `op: "brief"` + `stats` (`{ summary, repairLoop, waste }`): returns top improvement brief or `null` on empty window; never echoes raw receipts.
- `op: "route"` + `events`: receipt-aware routing hint (`advisoryOnly: true, blocking: false`); `error` maps strictly into the 9-value `CATEGORY_CODES` enum, signal/partial-step failure headers override `ok: true`, and explicit non-`workspace_run` success avoids false `stop-and-diagnose`.
- `op: "measure"` + `metrics`: candidate vs baseline check (`observe`, `withdraw`, or human-gated `request-review`); enforces `minFloor` (default `30`), raise-only threshold overrides, and `lowVolume: true` when `calls < minCalls`. Both `request-review` and low-volume `withdraw` require human confirmation. An insufficient sample stays in `observe`.

Direct ESM imports remain available for scripts: `buildBriefFromStats`, `routeAdvice`, `evaluateMeasure`, `classifyReceipt`, `isFailedReceipt`, `runExitCode`, `isNonNegNum`.

## Uninstall & Rollback

1. Remove `worlds.step4` from `config.json` (or deactivate in WebUI) and restart.
2. Run `cd <Cortico>/extensions && corepack pnpm remove cortico-world-step4-advisory`.
   Historical `step4.started` audit entries in `data/runs/*/events.jsonl` are inert and require no cleanup.

## License

MIT License. Copyright (c) 2026 Coopanion Self Evolution. See `LICENSE`.