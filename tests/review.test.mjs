import test from 'node:test';
import assert from 'node:assert/strict';
import STEP4, {
  CATEGORY_CODES, REFERENCE_WINDOW, buildBriefFromStats, evaluateMeasure, routeAdvice, scoreEvidence,
} from '../src/index.mjs';

const sample = {
  taskId: 'candidate-17', digest: 'trial-build', topic: 'repair',
  baseCalls: 1000, baseHits: 70, baseFailures: 12,
  calls: 1000, hits: 60, failures: 12, hours: 1,
};
const common = { stream: 'worker-A', model: 'engine-v1-high', unit: 'effective_call' };
const scoped = {
  ...sample, source: 'trace', overlap: false,
  scope: { ...common, baseBuild: 'stable', build: 'trial' },
  baseScope: { ...common, build: 'stable' },
  sampleScope: { ...common, build: 'trial' },
};

function advise(cfg = {}) {
  const [tool] = STEP4.create({ cfg }).tools();
  return async args => JSON.parse(await tool.handler(args));
}

test('compare either exact reference boundary independently of the sample floor', async () => {
  const send = advise();
  for (const [calls, hours, thresholds, phase] of [
    [1000, 0, true, 'request-review'],
    [999, 23.96, false, 'observe'],
    [999, 23.999999999, false, 'observe'],
    [30, 24, true, 'request-review'],
    [29, 24, true, 'observe'],
    [0, 72, true, 'observe'],
  ]) {
    const metrics = { ...scoped, calls, hours, hits: 0, failures: 0 };
    const r = await send({ op: 'measure', metrics });
    assert.deepEqual(r, evaluateMeasure(metrics));
    assert.equal(r.referenceWindow.thresholdsMet, thresholds);
    assert.equal(r.referenceWindow.comparable, thresholds && calls > 0);
    assert.equal(r.phase, phase);
    assert.equal(r.sample.hours, hours);
    assert.equal(r.onlineVerified, false);
    assert.equal(r.blocking, false);
    assert.equal(r.requiresHumanReview, phase === 'request-review');
  }
  assert.deepEqual(REFERENCE_WINDOW, { minCalls: 1000, minHours: 24, policy: 'either' });
});

test('a stricter host window cannot be weakened through arguments', async () => {
  const send = advise({ policy: 'both', minHours: 30, minCalls: 1000, minFloor: 60 });
  const m = { ...scoped, policy: 'either', minHours: 0, minCalls: 0, minFloor: 0, hours: 24 };
  const r = await send({ op: 'measure', metrics: m });
  assert.equal(r.referenceWindow.comparable, true);
  assert.equal(r.window.policy, 'both');
  assert.equal(r.window.met, false);
  assert.deepEqual(r.thresholds, { minHours: 30, minCalls: 1000, minFloor: 60 });
  assert.equal(r.phase, 'observe');
  assert.equal((await send({ op: 'measure', metrics: { ...m, hours: 30 } })).phase, 'request-review');
  await assert.rejects(send({ op: 'measure', metrics: { ...m, policy: 'invalid' } }), /policy/);
  assert.throws(() => STEP4.preflight({ cfg: { policy: 'invalid' } }), /policy/);
  const relaxed = await advise({ minHours: 0, minCalls: 0 })({ op: 'measure', metrics: { ...scoped, calls: 900 } });
  assert.equal(relaxed.window.met, true);
  assert.equal(relaxed.phase, 'observe');
});

test('unrelated calls never advance the target stream, model, build or unit', () => {
  for (const key of ['stream', 'model', 'build', 'unit']) {
    for (const arm of ['scope', 'baseScope', 'sampleScope']) {
      const row = structuredClone(scoped);
      row[arm][key] = 'different';
      const result = evaluateMeasure(row);
      assert.equal(result.scopeStatus, 'mismatch');
      assert.equal(result.decision, 'incomparable_scope');
      assert.equal(result.phase, 'observe');
      assert.equal(result.improved, null);
      assert.equal(result.safe, null);
      assert.equal(result.referenceWindow.comparable, false);
      assert.ok(result.referenceWindow.limitations.includes('scope_mismatch'));
    }
  }
  const badBuild = evaluateMeasure({ ...scoped, scope: { ...scoped.scope, baseBuild: 'wrong' } });
  assert.equal(badBuild.scopeStatus, 'mismatch');
  const empty = evaluateMeasure({ ...scoped, baseCalls: 0, baseHits: 0, baseFailures: 0 });
  assert.equal(empty.phase, 'observe');
  assert.ok(empty.referenceWindow.limitations.includes('empty_window'));
});

test('missing provenance, overlap and estimates yield observation only', () => {
  const changedUnit = Object.fromEntries(['scope', 'baseScope', 'sampleScope'].map(
    key => [key, { ...scoped[key], unit: 'raw' }]));
  for (const [delta, limitation] of [
    [{ scope: null }, 'scope_incomplete'],
    [{ baseScope: {} }, 'scope_incomplete'],
    [{ sampleScope: { ...common } }, 'scope_incomplete'],
    [{ overlap: true }, 'overlapping_changes'],
    [{ overlap: undefined }, 'overlap_unknown'],
    [{ source: 'synthetic' }, 'source_unconfirmed'],
    [{ source: 'model' }, 'source_unconfirmed'],
    [{ source: undefined }, 'source_unconfirmed'],
    [{ source: 'unsupported' }, 'source_unconfirmed'],
    [{ baseHits: 70.25 }, 'approximate_counts'],
    [{ calls: Number.MAX_SAFE_INTEGER + 1 }, 'approximate_counts'],
    [changedUnit, 'unit_unconfirmed'],
  ]) {
    const r = evaluateMeasure({ ...scoped, ...delta });
    assert.equal(r.phase, 'observe');
    assert.ok(r.referenceWindow.limitations.includes(limitation));
    assert.equal(r.referenceWindow.comparable, false);
    assert.equal(r.legacy, false);
  }
  for (const key of ['scope', 'source', 'overlap', 'baseScope', 'sampleScope']) {
    const r = evaluateMeasure({ ...sample, [key]: null });
    assert.equal(r.phase, 'observe');
    assert.equal(r.legacy, false);
  }
});

test('retain beta local phases without granting trace comparability', () => {
  const r = evaluateMeasure(sample);
  assert.equal(r.legacy, true);
  assert.equal(r.phase, 'request-review');
  assert.equal(r.referenceWindow.comparable, false);
  assert.equal(r.onlineVerified, false);
  assert.equal(evaluateMeasure({ ...sample, failures: 13 }).phase, 'withdraw');
  const n = Number.MAX_SAFE_INTEGER;
  const exact = evaluateMeasure({ ...scoped, baseCalls: n, baseHits: n - 1, calls: n - 1, hits: n - 2, failures: 0 });
  assert.equal(exact.improved, true);
  assert.equal(exact.phase, 'request-review');
  assert.equal(evaluateMeasure({ ...scoped, hits: 70 }).phase, 'withdraw');
});

test('reject malformed scopes, counters, identifiers and thresholds', async () => {
  const send = advise();
  for (const delta of [
    { hours: 0 / 0 }, { calls: Infinity }, { calls: -10 }, { hits: 1001 }, { failures: 1001 },
    { minFloor: null }, { scope: [] }, { baseScope: false }, { overlap: 'no' },
    { sampleScope: { ...scoped.sampleScope, model: ' ' } }, { taskId: ' ' }, { digest: {} }, { topic: null },
  ]) await assert.rejects(send({ op: 'measure', metrics: { ...scoped, ...delta } }), TypeError);
});

test('brief ranks overlapping counters, hides raw input and marks unverifiable rates', () => {
  const stats = {
    summary: { totalCalls: 10, realFailedCalls: 1 },
    repairLoop: { callsInLoops: 3 },
    waste: { duplicateCalls: 11, emptyTail0bCount: 3 },
    source: 'synthetic', raw: 'not-in-output',
  };
  const b = buildBriefFromStats(stats);
  assert.deepEqual(b.candidates.map(v => v.topic), ['duplicate', 'repair', 'empty', 'failure']);
  assert.equal(b.candidates[0].rate, null);
  assert.equal(b.offline, true);
  assert.doesNotMatch(JSON.stringify(b), /not-in-output/);
  assert.equal(buildBriefFromStats({ ...stats, summary: { totalCalls: 0, realFailedCalls: 0 } }), null);
  assert.throws(() => buildBriefFromStats({}), /snapshot/);
});

test('a receipt may confirm transport, pending work or refusal without task success', async () => {
  const send = advise();
  for (const [tool, receipt, state] of [
    ['cua_act', { ok: true, reason: 'done', dryRun: true }, 'pending'],
    ['cua_act', { ok: true, doneReason: 'action_executed' }, 'unknown'],
    ['cua_act', { phase: 'completed', outcome: 'succeeded', kind: 'action' }, 'unknown'],
    ['cua_status', { phase: 'completed', outcome: 'succeeded', kind: 'observation' }, 'succeeded'],
    ['coodock_use', { state: 'queued_for_phone' }, 'pending'],
    ['coodock_use', { state: 'speaking' }, 'pending'],
    ['coodock_use', { state: 'rejected' }, 'blocked'],
    ['coodock_use', { state: 'needs_permission' }, 'blocked'],
    ['coodock_use', { phase: 'completed', outcome: 'succeeded' }, 'succeeded'],
    ['peer_report', { phase: 'accepted', outcome: 'pending', status: 'done' }, 'pending'],
    ['peer_report', { ok: true, status: 'done' }, 'unknown'],
    ['world_operator', { phase: 'unknown', childTool: 'coodock_use', nested: { state: 'succeeded' } }, 'unknown'],
    ['workspace_run', 'RUN bg id=job', 'pending'],
    ['workspace_run', 'RUN exit=0, inner=E_FAIL', 'failed'],
    ['workspace_job', 'JOB demo done exit=2', 'failed'],
    ['workspace_read', 'READ file\nRUN exit=1', 'succeeded'],
    ['mem_read', '[tool failed] deadline exceeded', 'failed'],
  ]) {
    for (const value of typeof receipt === 'object' ? [receipt, JSON.stringify(receipt)] : [receipt]) {
      const ev = { tool, receipt: value, ok: true };
      assert.equal(scoreEvidence(ev).state, state);
      const r = await send({ op: 'route', events: [ev] });
      assert.equal(r.lastEventState, state);
      assert.equal(r.blocking, false);
      assert.equal(r.onlineVerified, false);
    }
  }
});

test('consecutive failure history, diagnostic hint and cancellation remain advisory', () => {
  const bad = { tool: 'workspace_edit', failed: true, receipt: 'WORKSPACE_EDIT_ANCHOR_MISMATCH' };
  assert.equal(routeAdvice([bad]).action, 'reread-anchors');
  assert.equal(routeAdvice([bad, bad, bad]).action, 'stop-and-diagnose');
  const r = routeAdvice([bad, { tool: 'workspace_edit', receipt: 'EDIT ok' }]);
  assert.equal(r.category, null);
  assert.equal(r.lastFailureCategory, 'edit-mismatch');
  assert.equal(r.streak, 0);
  assert.equal(routeAdvice([{ cancelled: true }, bad]).action, 'stop');
  assert.equal(routeAdvice([{ tool: 'workspace_job', empty: true, running: true }]).action, 'wait');
});

test('runtime enum mutation cannot allow user text into routing categories', async () => {
  const sentinel = 'caller-message';
  CATEGORY_CODES.add(sentinel);
  try {
    const r = routeAdvice([{ tool: 'workspace_run', error: sentinel }]);
    assert.equal(r.category, 'other');
    assert.doesNotMatch(JSON.stringify(r), /caller-message/);
    await assert.rejects(advise()({ op: sentinel }), err => !err.message.includes(sentinel));
  } finally {
    CATEGORY_CODES.delete(sentinel);
  }
});

test('strict deployments cannot be downgraded with unscoped beta input or mistyped metadata', async () => {
  const send = advise({ requireScope: true });
  const r = await send({ op: 'measure', metrics: sample });
  assert.equal(r.phase, 'observe');
  assert.equal(r.legacy, true);
  assert.equal(r.requireScope, true);
  assert.equal(r.decision, 'incomparable_scope');
  assert.equal((await send({ op: 'measure', metrics: scoped })).phase, 'request-review');
  await assert.rejects(send({ op: 'measure', metrics: { ...sample, requireScope: false } }), /unsupported metrics/);
  await assert.rejects(advise()({ op: 'measure', metrics: { ...sample, sampelScope: {} } }), /unsupported metrics/);
  await assert.rejects(send({ op: 'route', metrics: scoped, events: [] }), /payload/);
  assert.throws(() => STEP4.preflight({ cfg: { requireScope: 'true' } }), /requireScope/);
  assert.equal(evaluateMeasure(sample, { requireScope: true }).phase, 'observe');
});

test('startup records one internal event with no delivery to the model', async () => {
  const world = STEP4.create();
  const events = [];
  await world.start({ pushEvent: (event, flags) => events.push({ event, flags }) });
  assert.equal(events.length, 1);
  assert.equal(events[0].event.type, 'step4.started');
  assert.equal(events[0].event.origin, 'internal');
  assert.equal(events[0].flags.deliver, false);
  await world.stop();
});

test('public synchronous review and the API 6 World agree without mutating inputs', async () => {
  const { reviewStep4 } = await import('cortico-world-step4-advisory/review');
  const api = await import('cortico-world-step4-advisory');
  assert.equal(api.reviewStep4, reviewStep4);
  const stats = {
    summary: { totalCalls: 8, realFailedCalls: 1 },
    repairLoop: { callsInLoops: 4 },
    waste: { duplicateCalls: 2, emptyTail0bCount: 0 },
  };
  const events = [{ tool: 'coodock_use', receipt: { state: 'queued_for_phone' } }];
  const metrics = { ...scoped, minFloor: 1, minCalls: 1, minHours: 1, policy: 'either' };
  assert.deepEqual(Object.keys(metrics).sort(),
    Object.keys(api.STEP4_TOOL_DECLS[0].parameters.properties.metrics.properties).sort());
  for (const cfg of [{}, { requireScope: true, policy: 'both', minFloor: 40 }]) {
    const tool = advise(cfg);
    for (const args of [
      { op: 'brief', stats }, { op: 'route', events },
      { op: 'measure', metrics }, { op: 'measure', metrics: sample },
    ]) {
      const before = structuredClone({ args, cfg });
      const direct = reviewStep4(args, cfg);
      assert.deepEqual(direct, await tool(args));
      assert.deepEqual({ args, cfg }, before);
    }
  }
  assert.throws(() => reviewStep4({ op: 'measure', metrics: sample }, { requireScope: 1 }), TypeError);
  assert.throws(() => reviewStep4({ op: 'route', events, stats }), TypeError);
  assert.throws(() => reviewStep4({ op: 'ablate' }), TypeError);
  assert.throws(() => reviewStep4({ op: 'replay' }), TypeError);
});
