# cortico-world-step4-advisory

**Step 4 · 4.1.0**　[许可范围](LICENSING.md) · [rtmhjx CLA](CLA.md) · [贡献流程](CONTRIBUTING.md) · [验证清单](TEST_CHECKLIST.md)

Read-only change review for Cortico World API 6. One `step4_advise` tool can rank recurring costs, interpret receipts and compare a trial with its baseline. The World defaults to off and has no runtime dependencies. It reads only the supplied values. It never launches a task, accesses user memory, collects local logs, approves a release or rolls it back.

**升级要点**　工具名、World ID 和默认关闭状态保持不变。新部署建议设置 `requireScope: true`。即使其他流的调用量很大，也不能为目标流补齐样本。结论属于离线建议，发布和回退仍由操作员确认。

## Install

Use Node.js 22 or newer and a host supporting World API 6. The full Step 4 suite uses Node.js 24. In the host's extensions directory run one of the following commands.

```sh
npm install --save-exact cortico-world-step4-advisory@4.1.0
```

```sh
corepack pnpm add --save-exact ./cortico-world-step4-advisory-4.1.0.tgz
```

Merge the section below into the target deployment configuration and restart that deployment. Keep the old configuration and lockfile until the new version is verified.

```json
{
  "worlds": {
    "step4": {
      "enabled": true,
      "requireScope": true,
      "minCalls": 1000,
      "minHours": 24,
      "minFloor": 30,
      "policy": "either"
    }
  }
}
```

The World records one internal `step4.started` event with delivery disabled. It adds a single read-only tool. The separate Step 4/5 and Step 5 Worlds are optional and expose different tool names.

## Run the same review without a host

```js
import { reviewStep4 } from 'cortico-world-step4-advisory/review';

const hint = reviewStep4({
  op: 'route',
  events: [{ tool: 'coodock_use', receipt: { state: 'claimed' } }],
});
console.log(hint.lastEventState); // pending
```

`reviewStep4(args, config = {})` returns the value synchronously. The World handler serializes that same value to JSON. For scoped comparisons call `reviewStep4({ op: 'measure', metrics }, { requireScope: true })`. The function accepts the World threshold settings shown above. The `enabled` flag only controls mounting. Invalid requests throw a `TypeError`.

The same typed module ships in [cortico-self-evo](https://github.com/rtmhjx/tina-self-evolution/tree/main/packages/cortico-self-evo) as `cortico-self-evo/review`. Either import works independently without starting a host or opening a database. The two entry points accept only the three operations below.

### Compatibility with the older Step 4/5 World

Keep the optional `step45_brief`, `step45_route` and `step45_measure` tools for clients that expect their original descriptive output. When migrating, send the old measure fields inside `metrics`. The older tool can report `compared` before a reference window closes. Step 4 uses `observe`, `request-review` or `withdraw` and enforces host thresholds. Cancellation ends a Step 4 sequence, and a third matching failure suggests diagnosis. The older route tool continues through cancellations and reports streaks without this hint.

## Use one operation per call

### Find a cost to investigate

```json
{
  "op": "brief",
  "stats": {
    "summary": { "totalCalls": 100, "realFailedCalls": 2 },
    "repairLoop": { "callsInLoops": 8 },
    "waste": { "duplicateCalls": 3, "emptyTail0bCount": 1 },
    "source": "synthetic"
  }
}
```

The largest count selects `repair`. `candidates` ranks the other positive counters as well. Categories can overlap. Counts above the total have a null rate, and an empty window returns `null`.

### Interpret a receipt

```json
{
  "op": "route",
  "events": [
    { "tool": "workspace_run", "receipt": "RUN exit=1" },
    { "tool": "cua_act", "receipt": { "ok": true, "reason": "done", "dryRun": true } }
  ]
}
```

Provide one task in time order. The last event here is `pending` with an action hint of `pending`. The previous failure category is retained. A queued phone message or accepted peer report cannot establish final delivery. An explicitly rejected device request is `blocked`. A dispatched desktop action without a confirmed observation remains `unknown`. A cancelled event stops this sequence. Three consecutive failures of the same tool and category produce `stop-and-diagnose`. These hints never block execution.

The handler returns a fixed category for errors and omits raw receipts. A receipt can be text or an immediate result object. Unknown or contradictory evidence must be checked separately. Avoid including personal material.

### Compare a scoped trial

```json
{
  "op": "measure",
  "metrics": {
    "taskId": "trial-17",
    "digest": "build-B",
    "topic": "repair",
    "baseCalls": 1000, "baseHits": 70, "baseFailures": 12,
    "calls": 1000, "hours": 1, "hits": 60, "failures": 12,
    "source": "synthetic",
    "overlap": false,
    "scope":       { "stream": "worker-A", "model": "engine-v1-high", "unit": "effective_call", "baseBuild": "stable", "build": "trial" },
    "baseScope":   { "stream": "worker-A", "model": "engine-v1-high", "unit": "effective_call", "build": "stable" },
    "sampleScope": { "stream": "worker-A", "model": "engine-v1-high", "unit": "effective_call", "build": "trial" }
  }
}
```

This synthetic example remains in `observe`. Supply `source: "trace"` only for counters actually derived from trace records. The tool cannot authenticate a trace or verify the claimed identity of a cohort. `onlineVerified` is always `false`. The task, digest and topic are returned to the caller, so use non-sensitive identifiers.

| Field | Interpretation |
| --- | --- |
| `scopeStatus` | The registered target and both measured populations must agree on stream, model and unit. Each build must match its registered identity. A local model label can include a version and reasoning setting. |
| `referenceWindow.thresholdsMet` | At least 1,000 effective calls **or** 24 hours, using the original numeric hours without rounding. |
| `referenceWindow.comparable` | Requires the reference window, two nonempty populations, matching scopes, safe integer counts, `effective_call`, `source: "trace"` and `overlap: false`. See `limitations` for unmet conditions. |
| `window.met` | Local host thresholds and the sample floor on **both** populations. The default policy accepts either volume or elapsed time. `both` requires both. Per-call thresholds may only tighten host settings. |
| `phase` | Scoped input needs both a comparable reference and a met local window. Otherwise it stays in `observe`. A strictly lower topic rate with no increase in the failure rate yields `request-review`. Other comparable changes yield `withdraw`. |
| `requiresHumanReview` | True on every `request-review` and on a low-volume `withdraw`. No phase grants permission to change a deployment. |

### Migration from the beta

Beta metrics without any of `source`, `overlap`, `scope`, `baseScope` or `sampleScope` keep their historical local suggestions unless the host sets `requireScope: true`. They always report `legacy: true` and `referenceWindow.comparable: false`. A partial new record cannot fall back to the legacy path. Unknown metric names are rejected by the tool. Supply nonempty string identifiers, nonnegative finite counts and elapsed hours. Hits and failures cannot exceed the corresponding population.

Existing ESM helper exports remain available. `evaluateMeasure(metrics, { requireScope: true })` applies the strict input rule directly. `scoreEvidence(event)` classifies an individual receipt. The module never calls a model.

## Verify or remove

Run `npm test`, `npm run describe:check` and `npm run check:licensing` from a source checkout. See [the checklist](TEST_CHECKLIST.md) for package and host tests. For removal, disable `worlds.step4`, restart the deployment and remove the extension with the same package manager. Restore the previous lockfile and configuration if reverting. Historical startup events need no changes.

## License and attribution

Copyright (c) 2026 Coopanion Self Evolution. See [AGPL-3.0-only](LICENSE) and the [separate commercial option for eligible work](LICENSES/LicenseRef-rtmhjx-Commercial.txt). Earlier [MIT terms](LICENSES/MIT.txt) are preserved. The receipt and scope logic adapts [Tina Self Evolution's Step 4/5 advisory](https://github.com/rtmhjx/tina-self-evolution/tree/main/packages/cortico-world-step45-advisory) with its [MIT notice](LICENSES/step45/MIT.txt) and [component terms](LICENSES/step45/LicenseRef-rtmhjx-Commercial.txt).
