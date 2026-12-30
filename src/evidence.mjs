// Adapted from the Step 4/5 receipt classifier in Tina Self Evolution.
// Deliberately self-contained for standalone API 6 installations.
export const SOURCES = Object.freeze(['supplied', 'trace', 'estimate', 'synthetic', 'model', 'unknown']);

export function sourceOf(value) {
  if (value === undefined) return 'supplied';
  return SOURCES.includes(value) ? value : 'unknown';
}

const pending = new Set(['pending', 'planned', 'queued', 'queued_for_phone', 'claimed', 'accepted', 'running', 'speaking']);
const blocked = new Set(['blocked', 'needs_permission', 'unavailable', 'rejected']);
const stepHeader = /^RUN steps (\d+)\/(\d+) ok\b/;
const explicitFailure = /^\[tool failed\]|^(?:Error|[A-Z][A-Z0-9_]*Error|Traceback|Exception|Fatal|ENOENT|EACCES|WORKSPACE_[A-Z_]+|Permission denied|No such file or directory|Command not found)\b/i;

// Inspect one immediate return only. A log line, nested output, or the body
// following a desktop-pet header is never an acknowledgement.
function typedPet(value) {
  if (!value || !['action', 'observation'].includes(value.kind) ||
      value.effect !== 'unknown' || typeof value.screenshot !== 'boolean') return null;
  switch (value.phase) {
    case 'completed':
      return value.kind === 'observation' && value.outcome === 'succeeded' && value.dispatched === false ? value : null;
    case 'blocked':
      return blocked.has(value.outcome) && value.dispatched === false ? value : null;
    case 'accepted':
      return value.outcome === 'pending' && value.dispatched === true ? value : null;
    case 'failed':
      return value.outcome === 'failed' && typeof value.dispatched === 'boolean' ? value : null;
    case 'unknown':
      return value.outcome === 'unknown' && value.dispatched === null ? value : null;
    default:
      return null;
  }
}

function readEnvelope(raw, text, tool) {
  if (raw && typeof raw === 'object' && (raw.phase || raw.outcome || raw.state || raw.dryRun || raw.doneReason)) return raw;
  if (!text.startsWith('{')) return null;
  try {
    const end = text.indexOf('\n');
    if (end > 0 && tool.startsWith('pet_cua_')) return typedPet(JSON.parse(text.slice(0, end)));
    return JSON.parse(text);
  } catch { return null; }
}

export function scoreEvidence(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new TypeError('event must be an object');
  const tool = String(record.tool ?? '');
  const raw = record.receipt;
  const text = typeof raw === 'string' ? raw.trim() : typeof raw?.text === 'string' ? raw.text.trim() : '';
  const workspace = !tool || /^(?:workspace_)?(?:read|edit|write|search|run|job)$/.test(tool);
  const header = workspace ? text.split('\n', 1)[0] : '';
  // An already-normalized outer record owns its state. A nested receipt
  // may be a quoted event, especially for a World proxy.
  const envelope = record.phase || record.outcome || record.state || record.dryRun || record.doneReason ? record : readEnvelope(raw, text, tool);
  const phase = envelope?.phase;
  const outcome = envelope?.outcome ?? envelope?.state;
  const failed = record.failed === true || record.ok === false || record.passed === false ||
    raw?.failed === true || raw?.ok === false || envelope?.failed === true || envelope?.ok === false ||
    /^\[tool failed\]/.test(text);
  const result = (state, basis = 'receipt') => ({
    state, basis, passed: state === 'succeeded' ? true : state === 'failed' ? false : null,
    source: sourceOf(record.source), onlineVerified: false,
  });

  if (record.cancelled === true || phase === 'cancelled' || outcome === 'cancelled') return result('cancelled');
  if (blocked.has(phase) || blocked.has(outcome)) return result('blocked');
  if (phase === 'unknown' || outcome === 'unknown') return result('unknown');
  if (phase === 'failed' || outcome === 'failed') return result('failed');
  if (record.running === true || pending.has(phase) || pending.has(outcome) || envelope?.dryRun === true ||
      envelope?.doneReason === 'action_planned' || /^(?:RUN|SEARCH) bg id=|^JOB \S+ running\b/.test(header)) {
    return result('pending');
  }
  if (record.passed === null) return result('unknown', 'unresolved');
  const exit = /^(?:RUN|JOB \S+ done) exit=(\S+)/.exec(header)?.[1];
  if (exit === 'null' || /\blost_after_restart\b/.test(header)) return result('unknown');
  const steps = stepHeader.exec(header);
  if ((exit && exit !== '0') || /^JOB \S+ failed\b/.test(header) ||
      (steps && (steps[1] !== steps[2] || /\b(?:[1-9]\d* failed|failed=[1-9]\d*)\b/.test(header)))) {
    return result('failed');
  }
  if (failed) return result('failed', 'reported');
  if (/^RUN [^\n]*\binner=E_[A-Z_]+\b/.test(header)) return result('failed');
  const proxy = ['world_operator', 'world_hot_change'].includes(tool);
  const child = proxy ? envelope?.childTool ?? envelope?.tool : tool;
  const desktop = /^(?:pet_)?cua_/.test(child);
  if (desktop || child === 'coodock_use') {
    const observed = envelope?.kind === 'observation' || envelope?.frame_origin === 'shared';
    const confirmed = phase === 'completed' && outcome === 'succeeded' && (!desktop || observed);
    return result(confirmed ? 'succeeded' : 'unknown');
  }
  if (child === 'peer_report') return result('unknown');
  if (proxy && (!child || child === tool)) return result('unknown');
  if (phase === 'completed' && outcome === 'succeeded') return result('succeeded');
  if (phase || outcome || proxy) return result('unknown');
  if (exit === '0' || (steps && steps[1] !== '0') || /^(?:READ|WRITE|EDIT|SEARCH)\b/.test(header)) {
    return result('succeeded');
  }
  if (explicitFailure.test(header)) return result('failed');
  // A transport ok flag or absent failure is not evidence of task completion.
  if (/^(?:ok|success)$/i.test(text)) {
    return result('succeeded', 'reported');
  }
  return result('unknown', 'unresolved');
}

export function isFailedReceipt(receipt) {
  return scoreEvidence({ receipt }).state === 'failed';
}
