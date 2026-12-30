import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import STEP4, {
  CATEGORY_CODES,
  DEFAULT_MIN_FLOOR,
  STEP4_DEFAULTS,
  STEP4_TOOL_DECLS,
  Step4World,
  buildBriefFromStats,
  classifyReceipt,
  evaluateMeasure,
  isFailedReceipt,
  isNonNegNum,
  routeAdvice,
  runExitCode,
  validateStep4Config,
} from '../src/index.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

test('manifest, single step4_advise schema, and describe.json match STEP4.describe deeply', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'cortico-world-step4-advisory');
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.version, '4.0.0');
  assert.equal(pkg.license, '(AGPL-3.0-only OR LicenseRef-rtmhjx-Commercial)');
  assert.equal(pkg.author, 'Coopanion Self Evolution');
  assert.equal(pkg.cortico.kind, 'world');
  assert.equal(pkg.cortico.api, 6);
  assert.equal(pkg.cortico.describe, 'describe.json');
  assert.equal(pkg.dependencies, undefined);

  const desc = JSON.parse(readFileSync(join(ROOT, 'describe.json'), 'utf8'));
  assert.deepEqual(desc.tools.map((item) => item.name), ['step4_advise']);
  assert.deepEqual(desc.tools, JSON.parse(JSON.stringify(STEP4.describe.tools)));
  assert.deepEqual(desc.events, JSON.parse(JSON.stringify(STEP4.describe.events)));
  assert.equal(desc.prompts.length, 1);
  assert.equal(desc.prompts[0].key, 'worlds.step4.envPrompt');
  const envPrompt = readFileSync(join(ROOT, 'src', 'ENV_PROMPT.md'), 'utf8');
  assert.equal(desc.prompts[0].content, envPrompt);
  assert.ok(Buffer.byteLength(envPrompt, 'utf8') <= 320);

  const toolsCompactLen = JSON.stringify(desc.tools).length;
  // 4.0 declares the target and both measured scopes plus required counters.
  assert.ok(toolsCompactLen <= 2800, `tools compact JSON too large: ${toolsCompactLen}`);

  const [adviseDecl] = STEP4_TOOL_DECLS;
  assert.equal(adviseDecl.parameters.additionalProperties, false);
  assert.deepEqual(Object.keys(adviseDecl.parameters.properties).sort(), ['events', 'metrics', 'op', 'stats']);
  assert.deepEqual(adviseDecl.parameters.properties.op.enum, ['brief', 'route', 'measure']);
  assert.deepEqual(adviseDecl.parameters.required, ['op']);
  assert.deepEqual(adviseDecl.parameters.properties.events.items.properties.error.enum, [...CATEGORY_CODES]);
  assert.equal(adviseDecl.parameters.$defs.n.minimum, 0);
  assert.equal(adviseDecl.parameters.properties.metrics.properties.baseCalls.$ref, '#/$defs/n');
  assert.equal(adviseDecl.parameters.properties.metrics.properties.minFloor.$ref, '#/$defs/n');
});

test('WorldDefinition shape, envPromptVars, preflight validation, and lifecycle', async () => {
  assert.equal(STEP4.id, 'step4');
  assert.equal(STEP4_DEFAULTS.enabled, false);
  assert.equal(DEFAULT_MIN_FLOOR, 30);

  const d1 = STEP4.defaults();
  assert.deepEqual(d1, { enabled: false, minCalls: 1000, minHours: 24, minFloor: 30 });
  STEP4.preflight({ cfg: d1 });
  assert.throws(() => STEP4.preflight({ cfg: { enabled: true, minCalls: '1000' } }), /worlds\.step4\.minCalls/);
  assert.throws(() => validateStep4Config({ enabled: 'yes' }), /worlds\.step4\.enabled/);

  const world = STEP4.create({ cfg: d1 });
  assert.ok(world instanceof Step4World);
  assert.deepEqual(world.envPromptVars(), {});
  assert.equal(world.tools().length, 1);

  const pushed = [];
  await world.start({ pushEvent: async (ev) => pushed.push(ev) });
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].type, 'step4.started');
  await world.stop();
});

test('P1-1..P1-5 via step4_advise unified handler and direct ESM exports', async () => {
  const world = STEP4.create({ cfg: STEP4.defaults() });
  const [adviseTool] = world.tools();
  assert.equal(adviseTool.name, 'step4_advise');

  // op=brief
  const empty = {
    summary: { totalCalls: 0, realFailedCalls: 0 },
    repairLoop: { callsInLoops: 0 },
    waste: { duplicateCalls: 0, emptyTail0bCount: 0 },
  };
  assert.equal(JSON.parse(await adviseTool.handler({ op: 'brief', stats: empty })), null);

  const pos = {
    summary: { totalCalls: 100.5, realFailedCalls: 2 },
    repairLoop: { callsInLoops: 7.5 },
    waste: { duplicateCalls: 3, emptyTail0bCount: 1 },
  };
  const brief = JSON.parse(await adviseTool.handler({ op: 'brief', stats: pos }));
  assert.equal(brief.topic, 'repair');
  assert.equal(brief.calls, 100.5);

  // P1-1: redaction + prototype keys
  const secret = 'SENTINEL_PRIVATE_TOKEN_99';
  const rawErrRes = JSON.parse(await adviseTool.handler({
    op: 'route',
    events: [{ tool: 'workspace_run', error: `Error: ENOENT /etc/shadow token=${secret}` }],
  }));
  assert.equal(rawErrRes.category, 'cwd');
  assert.equal(rawErrRes.action, 'check-directory');
  assert.ok(!JSON.stringify(rawErrRes).includes(secret));

  for (const protoKey of ['constructor', 'toString', '__proto__', 'valueOf']) {
    const res = JSON.parse(await adviseTool.handler({
      op: 'route',
      events: [{ tool: 'workspace_run', error: protoKey }],
    }));
    assert.equal(res.category, 'other');
    assert.equal(res.action, 'inspect-failure');
  }

  // P1-2 & P1-3: signal/partial-step failure precedence & non-run explicit ok
  assert.equal(isFailedReceipt('RUN exit=SIGTERM (2s)'), true);
  assert.equal(isFailedReceipt('RUN steps 2/3 ok, 1 failed (25ms)'), true);
  const sigtermOk = JSON.parse(await adviseTool.handler({
    op: 'route',
    events: [{ tool: 'workspace_run', ok: true, failed: false, receipt: 'RUN exit=SIGTERM (2s)' }],
  }));
  assert.equal(sigtermOk.action, 'inspect-failure');
  assert.equal(sigtermOk.streak, 1);

  const read3 = JSON.parse(await adviseTool.handler({
    op: 'route',
    events: [
      { tool: 'workspace_read', ok: true, receipt: 'READ a.mjs\nSyntaxError' },
      { tool: 'workspace_read', ok: true, receipt: 'READ b.mjs\nSyntaxError' },
      { tool: 'workspace_read', ok: true, receipt: 'READ c.mjs\nSyntaxError' },
    ],
  }));
  assert.equal(read3.action, 'continue');
  assert.equal(read3.streak, 0);
  assert.equal(read3.category, null);

  // P1-4: minFloor, raise-only overrides, lowVolume
  const blocked = JSON.parse(await adviseTool.handler({
    op: 'measure',
    metrics: {
      taskId: 'Ov_0', digest: 'git:ov', topic: 'repair',
      baseCalls: 100, baseHits: 20, baseFailures: 5,
      calls: 40, hours: 1, hits: 1, failures: 0,
      minCalls: 0, minHours: 0, minFloor: 0,
    },
  }));
  assert.equal(blocked.phase, 'observe');
  assert.deepEqual(blocked.thresholds, { minCalls: 1000, minHours: 24, minFloor: 30 });

  const lowVol = JSON.parse(await adviseTool.handler({
    op: 'measure',
    metrics: {
      taskId: 'Lv_1', digest: 'git:lv', topic: 'repair',
      baseCalls: 1000, baseHits: 100, baseFailures: 50,
      calls: 50, hours: 24, hits: 1, failures: 1,
    },
  }));
  assert.equal(lowVol.phase, 'request-review');
  assert.equal(lowVol.lowVolume, true);
  assert.equal(lowVol.requiresHumanReview, true);

  // P1-5: strict op/payload checks
  await assert.rejects(() => adviseTool.handler(undefined), TypeError);
  await assert.rejects(() => adviseTool.handler({ op: 'unknown' }), /unsupported op/);
  await assert.rejects(() => adviseTool.handler({ op: 'brief' }), /requires stats/);
  await assert.rejects(() => adviseTool.handler({ op: 'route' }), /requires events/);
  await assert.rejects(() => adviseTool.handler({ op: 'measure' }), /requires metrics/);

  // Direct ESM export sanity
  assert.equal(isNonNegNum(0), true);
  assert.equal(runExitCode('RUN exit=0 (5ms)'), 0);
  assert.equal(classifyReceipt('SyntaxError: x'), 'syntax');
  assert.equal(buildBriefFromStats(empty), null);
  assert.equal(routeAdvice([]).action, 'idle');
  assert.equal(evaluateMeasure({
    taskId: 'Esm', digest: 'git:e', topic: 'repair',
    baseCalls: 100, baseHits: 10, baseFailures: 5,
    calls: 5, hours: 24, hits: 0, failures: 0,
  }).decision, 'insufficient_sample');
});

test('measure requires confirmation for withdrawal below the sample threshold', async () => {
  const tool = new Step4World().tools().find(t => t.name === 'step4_advise');
  const metrics = {
    taskId: 'review', digest: 'fixture', topic: 'repair', baseCalls: 100, baseHits: 20,
    baseFailures: 0, hours: 25, failures: 0,
  };
  for (const [calls, hits, phase, needsReview] of [
    [29, 10, 'observe', false],
    [30, 10, 'withdraw', true],
    [100, 25, 'withdraw', true],
    [999, 250, 'withdraw', true],
    [1000, 250, 'withdraw', false],
    [1000, 100, 'request-review', true],
  ]) {
    const result = JSON.parse(await tool.handler({ op: 'measure', metrics: { ...metrics, calls, hits } }));
    assert.equal(result.phase, phase);
    assert.equal(result.requiresHumanReview, needsReview);
  }
});
