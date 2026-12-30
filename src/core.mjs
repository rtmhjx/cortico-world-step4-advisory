/**
 * Step 4. Pure advisory logic for Cortico World API 6.
 * Scope validation and exact reference windows follow Tina Step 4/5.
 * Preserve the standalone review phases and host sample floors.
 */
import { scoreEvidence, sourceOf } from './evidence.mjs';
export { scoreEvidence, isFailedReceipt } from './evidence.mjs';

export const DEFAULT_MIN_FLOOR = 30;
export const REFERENCE_WINDOW = Object.freeze({ minCalls: 1000, minHours: 24, policy: 'either' });

export const STEP4_DEFAULTS = Object.freeze({
  enabled: false,
  minCalls: 1000,
  minHours: 24,
  minFloor: DEFAULT_MIN_FLOOR,
});

export function validateStep4Config(cfg = {}) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
    throw new TypeError('worlds.step4 config must be an object');
  }
  if (cfg.enabled !== undefined && typeof cfg.enabled !== 'boolean') {
    throw new TypeError('worlds.step4.enabled must be a boolean');
  }
  if (cfg.requireScope !== undefined && typeof cfg.requireScope !== 'boolean') {
    throw new TypeError('worlds.step4.requireScope must be a boolean');
  }
  if (cfg.policy !== undefined && !['either', 'both'].includes(cfg.policy)) {
    throw new TypeError('worlds.step4.policy must be either or both');
  }
  for (const key of ['minCalls', 'minHours', 'minFloor']) {
    if (cfg[key] !== undefined && !isNonNegNum(cfg[key])) {
      throw new TypeError(`worlds.step4.${key} must be a non-negative finite number`);
    }
  }
}

export const BRIEF_TASKS = Object.freeze({
  repair: 'break repeated errors',
  duplicate: 'reuse unchanged reads',
  empty: 'wait on running job',
  failure: 'classify failures',
});

export const ROUTE_ADVICE = Object.freeze({
  probe: 'record-result',
  syntax: 'check-source',
  timeout: 'query-job',
  cwd: 'check-directory',
  dependency: 'check-environment',
  python: 'inspect-exception',
  precheck: 'revise-input',
  'edit-mismatch': 'reread-anchors',
  'arg-error': 'check-schema',
});

const allowedCategories = new Set([
  'edit-mismatch',
  'arg-error',
  'probe',
  'precheck',
  'syntax',
  'dependency',
  'cwd',
  'timeout',
  'python',
  'hard-error',
  'other',
]);

// The public set remains mutable for old consumers. It is never used as input
// to the classifier, so external mutation cannot expand the redaction list.
export const CATEGORY_CODES = new Set(allowedCategories);

const CLASSIFY_PATTERNS = [
  ['precheck', /INVALID_URL_TOKEN|WORKSPACE_INPUT_REWRITTEN/i],
  ['syntax', /SyntaxError|syntax\s+error|ParserError|IndentationError/i],
  ['dependency', /ModuleNotFoundError|command\s+not\s+found|Cannot\s+find\s+module/i],
  ['edit-mismatch', /WORKSPACE_EDIT_(?:NOT_FOUND|ANCHOR_MISMATCH)/i],
  ['arg-error', /text must be a string|set 需要 section|Use a declared action and a stable intention id|pass either script or command/i],
  ['cwd', /WORKSPACE_NOT_FOUND|FileNotFoundError|No\s+such\s+file\s+or\s+directory|ENOENT/i],
  ['timeout', /timed?\s*out|deadline\s+exceeded/i],
  ['python', /Traceback\s*\(most\s+recent\s+call\s+last\)/i],
];

const HARD_ERROR_RE = /(?:traceback|syntaxerror|syntax\s+error|invalid\s+syntax|unexpected\s+token|no\s+such\s+file|command\s+not\s+found|permission\s+denied|filenotfounderror|assertionerror|indentationerror|modulenotfounderror)/i;
const RUN_EXIT_ANY_RE = /^RUN exit=(\d+)\b/;
export function isNonNegNum(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

export function runExitCode(receipt) {
  const m = RUN_EXIT_ANY_RE.exec(String(receipt ?? '').trim());
  return m ? Number(m[1]) : null;
}

/** Return a fixed failure category without echoing raw receipt text. */
export function classifyReceipt(receipt) {
  const text = String(receipt ?? '');
  if (!text) return 'other';
  for (const [code, pattern] of CLASSIFY_PATTERNS) {
    if (pattern.test(text)) return code;
  }
  if (HARD_ERROR_RE.test(text)) return 'hard-error';
  return 'other';
}

/** Map caller-supplied ev.error strictly into CATEGORY_CODES without echoing raw text. */
function normalizeErrorCategory(err) {
  if (err === undefined || err === null) return '';
  if (typeof err === 'string') {
    const trimmed = err.trim();
    if (!trimmed) return '';
    return allowedCategories.has(trimmed) ? trimmed : classifyReceipt(trimmed);
  }
  if (typeof err === 'object') {
    const name = typeof err.name === 'string' ? err.name : '';
    const msg = typeof err.message === 'string' ? err.message : '';
    const combined = `${name} ${msg}`.trim();
    return combined ? classifyReceipt(combined) : 'other';
  }
  const text = String(err).trim();
  if (!text) return '';
  return allowedCategories.has(text) ? text : classifyReceipt(text);
}

/** Build a compact candidate improvement brief; return null on empty window. */
export function buildBriefFromStats(stats) {
  if (!stats || typeof stats !== 'object' || Array.isArray(stats)) {
    throw new TypeError('invalid snapshot');
  }
  const metrics = {
    repair: stats.repairLoop?.callsInLoops,
    duplicate: stats.waste?.duplicateCalls,
    empty: stats.waste?.emptyTail0bCount,
    failure: stats.summary?.realFailedCalls,
  };
  const calls = stats.summary?.totalCalls;
  if (!isNonNegNum(calls) || Object.values(metrics).some((v) => !isNonNegNum(v))) {
    throw new TypeError('invalid snapshot');
  }
  // Counts can overlap. Ranking them does not assign a cause or estimate
  // a saving by adding the categories together.
  // Old exports can contain mixed-unit counters. Preserve them as counts
  // without inventing a per-call rate or requiring users to rewrite data.
  const candidates = Object.keys(metrics).filter(key => metrics[key] > 0)
    .sort((a, b) => metrics[b] - metrics[a])
    .map(topic => {
      const count = metrics[topic];
      return { topic, count, rate: count <= calls ? count / calls : null };
    });
  if (!calls || !candidates.length) return null;
  const { topic } = candidates[0];
  return {
    topic, evidence: metrics, calls, candidates,
    task: BRIEF_TASKS[topic],
    prediction: 'lower topic rate without increasing the reported failure rate',
    source: sourceOf(stats.source), offline: true, onlineVerified: false,
  };
}

export function routeAdvice(events = []) {
  if (!Array.isArray(events)) throw new TypeError('events must be an array');
  let previous = '';
  let streak = 0;
  let action = 'idle';
  let category = null;
  let lastFailureCategory = null;
  let state = 'unknown';
  for (const ev of events) {
    const evidence = scoreEvidence(ev);
    const tool = String(ev.tool ?? '');
    const error = normalizeErrorCategory(ev.error);
    state = evidence.state;
    if (state === 'unknown' && evidence.basis === 'unresolved' && error &&
        !(tool !== 'workspace_run' && (ev.ok === true || ev.failed === false))) state = 'failed';
    category = state === 'failed' ? error || classifyReceipt(ev.receipt?.text ?? ev.receipt) : null;
    if (category) lastFailureCategory = category;
    const key = `${tool}\0${category}`;
    streak = category ? (key === previous ? streak + 1 : 1) : 0;
    previous = key;
    if (state === 'cancelled') {
      action = 'stop';
      break;
    }
    if (streak >= 3) action = 'stop-and-diagnose';
    else if (category) action = ROUTE_ADVICE[category] ?? 'inspect-failure';
    else if (state === 'blocked') action = 'blocked';
    else if (tool === 'workspace_job' && ev.empty && ev.running) action = 'wait';
    else if (state === 'pending') action = 'pending';
    else if (ev.duplicate && ['workspace_write', 'workspace_edit'].includes(tool)) action = 'verify-postimage';
    else if (ev.duplicate && tool === 'workspace_read' && ev.sameVersion) action = 'reuse';
    else action = 'continue';
  }
  return {
    action, advisoryOnly: true, blocking: false, streak, category, lastEventState: state,
    offline: true, onlineVerified: false,
    lastFailureCategory,
  };
}

function ratioLt(aNum, aDen, bNum, bDen) {
  if ([aNum, aDen, bNum, bDen].every(Number.isSafeInteger)) {
    return BigInt(aNum) * BigInt(bDen) < BigInt(bNum) * BigInt(aDen);
  }
  return aNum / aDen < bNum / bDen;
}

function ratioLe(aNum, aDen, bNum, bDen) {
  if ([aNum, aDen, bNum, bDen].every(Number.isSafeInteger)) {
    return BigInt(aNum) * BigInt(bDen) <= BigInt(bNum) * BigInt(aDen);
  }
  return aNum / aDen <= bNum / bDen;
}

function checkScope(target, baseline, sample) {
  const scopes = [target, baseline, sample];
  if (scopes.every(item => item == null)) return 'unspecified';
  for (const item of scopes) {
    if (item != null && (typeof item !== 'object' || Array.isArray(item))) {
      throw new TypeError('invalid scope');
    }
  }
  const fields = ['stream', 'model', 'unit', 'build'];
  for (const item of scopes) {
    if (!item) return 'incomplete';
    for (const key of item === target ? [...fields, 'baseBuild'] : fields) {
      if (!Object.hasOwn(item, key)) return 'incomplete';
      if (typeof item[key] !== 'string' || !item[key].trim()) throw new TypeError('invalid scope');
    }
  }
  for (const key of ['stream', 'model', 'unit']) {
    if (target[key] !== baseline[key] || target[key] !== sample[key]) return 'mismatch';
  }
  return target.baseBuild === baseline.build && target.build === sample.build ? 'matched' : 'mismatch';
}

function windowFacts({ minCalls, minHours, policy, minFloor = null }, { calls, hours, baseCalls }) {
  const timeMet = hours >= minHours;
  const volumeMet = calls >= minCalls;
  const floorMet = minFloor === null ? null : Math.min(baseCalls, calls) >= minFloor;
  const thresholdsMet = policy === 'both' ? timeMet && volumeMet : timeMet || volumeMet;
  return { minCalls, minHours, minFloor, policy, timeMet, volumeMet, floorMet, thresholdsMet };
}

/**
 * Unscoped beta inputs keep their local advice. Supplying any comparison
 * metadata opts into the full, fail-closed contract. The reference window is
 * calculated separately from local thresholds, using raw, unrounded hours.
 */
export function evaluateMeasure(args = {}, { requireScope = false } = {}) {
  if (typeof requireScope !== 'boolean') throw new TypeError('invalid requireScope');
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new TypeError('invalid metrics');
  const {
    taskId, digest, topic, baseCalls, baseHits, baseFailures, calls, hours, hits, failures,
    minCalls = 1000, minHours = 24, minFloor = DEFAULT_MIN_FLOOR, policy = 'either',
    scope, baseScope, sampleScope, overlap = null,
  } = args;
  for (const [value, name] of [[taskId, 'task'], [digest, 'candidate digest'], [topic, 'topic']]) {
    if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ' required');
  }
  if (!['either', 'both'].includes(policy)) throw new TypeError('invalid observation policy');
  if (overlap !== null && typeof overlap !== 'boolean') throw new TypeError('invalid overlap');
  const counters = [baseCalls, baseHits, baseFailures, calls, hits, failures];
  if (![...counters, hours, minCalls, minHours, minFloor].every(isNonNegNum) ||
      Math.max(hits, failures) > calls || Math.max(baseHits, baseFailures) > baseCalls) {
    throw new TypeError('invalid counts');
  }

  const source = sourceOf(args.source);
  const legacy = !['scope', 'baseScope', 'sampleScope', 'source', 'overlap'].some(key => Object.hasOwn(args, key));
  const scopeStatus = checkScope(scope, baseScope, sampleScope);
  const nonempty = calls > 0 && baseCalls > 0;
  const thresholds = { minCalls, minHours, minFloor };
  const local = windowFacts({ ...thresholds, policy }, args);
  const reference = windowFacts(REFERENCE_WINDOW, args);
  const limitations = [];
  if (scopeStatus !== 'matched') limitations.push('scope_' + scopeStatus);
  if (!nonempty) limitations.push('empty_window');
  if (scope?.unit !== 'effective_call') limitations.push('unit_unconfirmed');
  if (overlap !== false) limitations.push(overlap ? 'overlapping_changes' : 'overlap_unknown');
  if (source !== 'trace') limitations.push('source_unconfirmed');
  if (!counters.every(Number.isSafeInteger)) limitations.push('approximate_counts');
  if (!reference.thresholdsMet) limitations.push('window_open');

  const comparable = !limitations.length;
  const met = nonempty && local.thresholdsMet && local.floorMet;
  const lowVolume = !local.volumeMet;
  let phase = 'observe';
  let decision = 'insufficient_sample';
  let improved = null;
  let safe = null;
  if ((requireScope || !legacy) && scopeStatus !== 'matched') {
    decision = 'incomparable_scope';
  } else if (met && (legacy || comparable)) {
    improved = ratioLt(hits, calls, baseHits, baseCalls);
    safe = ratioLe(failures, calls, baseFailures, baseCalls);
    phase = improved && safe ? 'request-review' : 'withdraw';
    decision = phase;
  } else if (met && reference.thresholdsMet) {
    decision = 'inconclusive_evidence';
  }

  return {
    ok: true, taskId: taskId.trim(), digest: digest.trim(), topic: topic.trim(),
    phase, decision, source, scopeStatus, overlap, legacy, requireScope, lowVolume, improved, safe,
    advisoryOnly: true, blocking: false, offline: true, onlineVerified: false,
    requiresHumanReview: phase === 'request-review' || (lowVolume && phase === 'withdraw'),
    sample: { calls, hours, hits, failures },
    baseline: { calls: baseCalls, hits: baseHits, failures: baseFailures },
    thresholds,
    window: { ...local, met },
    referenceWindow: { ...reference, comparable, limitations },
  };
}
