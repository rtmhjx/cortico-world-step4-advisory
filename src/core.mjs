/**
 * Razor-slim Step 4 offline core aligned with Cortico 0.3.0 World contract.
 * Public-safe defaults: read-only, no shell/network/file writes, no raw receipt echo.
 * Includes enum-redacted error handling, receipt-aware success/failure guards,
 * hard sample floor (minFloor), and low-volume advisory flagging.
 * Maintained by Coopanion Self Evolution.
 */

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
});

export const CATEGORY_CODES = new Set([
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

export const DEFAULT_MIN_FLOOR = 30;

const CLASSIFY_PATTERNS = [
  ['precheck', /INVALID_URL_TOKEN/i],
  ['syntax', /SyntaxError|syntax\s+error|ParserError|IndentationError/i],
  ['dependency', /ModuleNotFoundError|command\s+not\s+found|Cannot\s+find\s+module/i],
  ['cwd', /FileNotFoundError|No\s+such\s+file\s+or\s+directory|ENOENT/i],
  ['timeout', /timed?\s*out|deadline\s+exceeded/i],
  ['python', /Traceback\s*\(most\s+recent\s+call\s+last\)/i],
];

const HARD_ERROR_RE = /(?:traceback|syntaxerror|syntax\s+error|invalid\s+syntax|unexpected\s+token|no\s+such\s+file|command\s+not\s+found|permission\s+denied|filenotfounderror|assertionerror|indentationerror|modulenotfounderror)/i;
const RUN_EXIT_ANY_RE = /^RUN exit=(\d+)\b/;
const RUN_EXIT_FAIL_RE = /^RUN exit=(?!0\b)\S+/;
const RUN_STEPS_OK_RE = /^RUN steps ([1-9]\d*)\/\1 ok\b/;
const RUN_STEPS_FAIL_RE = /^RUN steps \d+\/\d+ ok(?:,\s*[1-9]\d* failed\b|[^\n]*\bfailed=[1-9]\d*\b)/;

export function isNonNegNum(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

export function runExitCode(receipt) {
  const m = RUN_EXIT_ANY_RE.exec(String(receipt ?? '').trim());
  return m ? Number(m[1]) : null;
}

export function isFailedReceipt(receipt) {
  const text = String(receipt ?? '').trim();
  if (!text) return false;
  const firstLine = text.split('\n', 1)[0];
  return (
    text.startsWith('[tool failed]')
    || RUN_EXIT_FAIL_RE.test(firstLine)
    || RUN_STEPS_FAIL_RE.test(firstLine)
  );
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
    return CATEGORY_CODES.has(trimmed) ? trimmed : classifyReceipt(trimmed);
  }
  if (typeof err === 'object') {
    const name = typeof err.name === 'string' ? err.name : '';
    const msg = typeof err.message === 'string' ? err.message : '';
    const combined = `${name} ${msg}`.trim();
    return combined ? classifyReceipt(combined) : 'other';
  }
  const text = String(err).trim();
  if (!text) return '';
  return CATEGORY_CODES.has(text) ? text : classifyReceipt(text);
}

/** Build a compact candidate improvement brief; return null on empty window. */
export function buildBriefFromStats(stats) {
  if (!stats || typeof stats !== 'object') {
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
  let topic = 'repair';
  for (const key of Object.keys(metrics)) {
    if (metrics[key] > metrics[topic]) topic = key;
  }
  if (!metrics[topic]) return null;
  return {
    topic,
    evidence: metrics,
    calls,
    task: BRIEF_TASKS[topic],
    prediction: 'lower topic rate without increasing real failure rate',
  };
}

/**
 * Pure read-only routing advice for chronological events of one job; never blocks writes.
 * Receipt-header failures override ok/failed flags; explicit non-run tool success clears
 * keyword false positives; category reflects the final event while lastFailureCategory keeps history.
 */
export function routeAdvice(events = []) {
  if (!Array.isArray(events)) {
    throw new TypeError('events must be an array');
  }
  let streak = 0;
  let prev = '';
  let action = 'idle';
  let currentCategory = null;
  let lastFailureCategory = null;
  for (const ev of events) {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      throw new TypeError('event must be an object');
    }
    const tool = String(ev.tool ?? '');
    const receipt = String(ev.receipt ?? '').trim();
    const receiptFailed = receipt ? isFailedReceipt(receipt) : false;
    const failed = receiptFailed || ev.failed === true || ev.ok === false;
    const explicitOk = !failed && (ev.ok === true || ev.failed === false);

    let code = normalizeErrorCategory(ev.error);
    if (!code && receipt) {
      code = classifyReceipt(receipt);
    }
    if (receipt || code) {
      const exitCode = runExitCode(receipt);
      const firstLine = receipt.split('\n', 1)[0];
      const done = RUN_STEPS_OK_RE.test(firstLine);
      const terminalOk = tool === 'workspace_run' && (
        exitCode === 0
        || (done && !firstLine.includes('failed'))
      );
      const nonRunExplicitOk = tool !== 'workspace_run' && explicitOk;
      const genericOk = (
        explicitOk
        || exitCode === 0
        || receipt.startsWith('RUN bg id=')
        || /^(ok|success)$/i.test(receipt)
      );
      if (!failed && (terminalOk || nonRunExplicitOk || (code === 'other' && genericOk))) {
        code = '';
      }
    }
    if (failed && !code) {
      code = 'other';
    }

    currentCategory = code || null;
    if (code) lastFailureCategory = code;
    const key = `${tool}\0${code}`;
    streak = code ? (key === prev ? streak + 1 : 1) : 0;
    prev = key;
    if (ev.cancelled) {
      action = 'stop';
      break;
    }
    if (streak >= 3) {
      action = 'stop-and-diagnose';
    } else if (tool === 'workspace_run' && code) {
      action = Object.hasOwn(ROUTE_ADVICE, code) ? ROUTE_ADVICE[code] : 'inspect-failure';
    } else if (tool === 'workspace_job' && ev.empty && ev.running) {
      action = 'wait';
    } else if (ev.duplicate && (tool === 'workspace_write' || tool === 'workspace_edit')) {
      action = 'verify-postimage';
    } else if (ev.duplicate && tool === 'workspace_read' && ev.sameVersion) {
      action = 'reuse';
    } else {
      action = 'continue';
    }
  }
  return {
    action,
    advisoryOnly: true,
    blocking: false,
    streak,
    category: currentCategory,
    lastFailureCategory,
  };
}

function ratioLt(aNum, aDen, bNum, bDen) {
  if ([aNum, aDen, bNum, bDen].every(Number.isSafeInteger)) {
    return BigInt(aNum) * BigInt(bDen) < BigInt(bNum) * BigInt(aDen);
  }
  return aNum * bDen < bNum * aDen;
}

function ratioLe(aNum, aDen, bNum, bDen) {
  if ([aNum, aDen, bNum, bDen].every(Number.isSafeInteger)) {
    return BigInt(aNum) * BigInt(bDen) <= BigInt(bNum) * BigInt(aDen);
  }
  return aNum * bDen <= bNum * aDen;
}

/**
 * Razor-slim Step 4 measurement gate.
 * Preserves safety floor: non-empty task/digest/topic, ratio bounds, minFloor guard on calls & baseCalls,
 * lowVolume advisory flag, and human request-review gate.
 */
export function evaluateMeasure({
  taskId,
  digest,
  topic,
  baseCalls,
  baseHits,
  baseFailures,
  calls,
  hours,
  hits,
  failures,
  minCalls = 1000,
  minHours = 24,
  minFloor = DEFAULT_MIN_FLOOR,
} = {}) {
  const cleanTask = String(taskId ?? '').trim();
  const cleanDigest = String(digest ?? '').trim();
  const cleanTopic = String(topic ?? '').trim();
  if (!cleanTask) throw new TypeError('task required');
  if (!cleanDigest) throw new TypeError('candidate digest required');
  if (!cleanTopic) throw new TypeError('topic required');

  const nums = [baseCalls, baseHits, baseFailures, calls, hours, hits, failures, minCalls, minHours, minFloor];
  if (nums.some((x) => !isNonNegNum(x))) {
    throw new TypeError('invalid counts');
  }
  if (Math.max(hits, failures) > calls || Math.max(baseHits, baseFailures) > baseCalls) {
    throw new TypeError('invalid counts');
  }

  const lowVolume = calls < minCalls;
  const insufficient = (
    baseCalls === 0
    || calls === 0
    || calls < minFloor
    || baseCalls < minFloor
    || (lowVolume && hours < minHours)
  );
  let phase;
  let improved = null;
  let safe = null;
  if (insufficient) {
    phase = 'observe';
  } else {
    improved = ratioLt(hits, calls, baseHits, baseCalls);
    safe = ratioLe(failures, calls, baseFailures, baseCalls);
    phase = improved && safe ? 'request-review' : 'withdraw';
  }

  return {
    ok: true,
    taskId: cleanTask,
    digest: cleanDigest,
    topic: cleanTopic,
    phase,
    decision: insufficient ? 'insufficient_sample' : phase,
    requiresHumanReview: phase === 'request-review' || (lowVolume && phase === 'withdraw'),
    lowVolume,
    improved,
    safe,
    sample: { calls, hours, hits, failures },
    baseline: { calls: baseCalls, hits: baseHits, failures: baseFailures },
    thresholds: { minCalls, minHours, minFloor },
  };
}