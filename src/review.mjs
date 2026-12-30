// Copyright (c) 2026 Coopanion Self Evolution.
// Shared by cortico-world-step4-advisory and cortico-self-evo.
import {
  STEP4_DEFAULTS, buildBriefFromStats, evaluateMeasure, isNonNegNum, routeAdvice, validateStep4Config,
} from './core.mjs';

// Deliberately private. A consumer editing the World schema cannot relax
// validation or pass an unknown key through the legacy compatibility path.
const metricKeys = new Set([
  'taskId', 'digest', 'topic', 'baseCalls', 'baseHits', 'baseFailures',
  'calls', 'hits', 'failures', 'hours', 'minCalls', 'minHours', 'minFloor',
  'source', 'overlap', 'policy', 'scope', 'baseScope', 'sampleScope',
]);

function raiseThreshold(cfgVal, argVal) {
  if (argVal === undefined) return cfgVal;
  if (!isNonNegNum(argVal)) return argVal;
  return Math.max(cfgVal, argVal);
}

/**
 * Synchronous implementation of step4_advise. Inputs are already supplied by
 * the caller. No World, clock, storage, network, model or Node built-ins.
 */
export function reviewStep4(rawArgs, config = {}) {
  validateStep4Config(config);
  if (!rawArgs || typeof rawArgs !== 'object' || Array.isArray(rawArgs)) {
    throw new TypeError('arguments must be an object with op: brief | route | measure');
  }
  const { op, stats, events, metrics } = rawArgs;
  const payload = op === 'brief' ? 'stats' : op === 'route' ? 'events' : op === 'measure' ? 'metrics' : null;
  if (!payload) throw new TypeError('unsupported op (expected brief | route | measure)');
  if (Object.keys(rawArgs).some(key => key !== 'op' && key !== payload)) {
    throw new TypeError('provide only the payload matching op');
  }
  if (op === 'brief') {
    if (stats === undefined) {
      throw new TypeError('op="brief" requires stats object');
    }
    return buildBriefFromStats(stats);
  }
  if (op === 'route') {
    if (events === undefined) {
      throw new TypeError('op="route" requires events array');
    }
    return routeAdvice(events);
  }
  if (op === 'measure') {
    if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) {
      throw new TypeError('op="measure" requires metrics object');
    }
    if (Object.keys(metrics).some(key => !metricKeys.has(key))) {
      throw new TypeError('unsupported metrics field');
    }
    if (metrics.policy !== undefined && !['either', 'both'].includes(metrics.policy)) {
      throw new TypeError('invalid observation policy');
    }
    const { minCalls, minHours, minFloor } = STEP4_DEFAULTS;
    return evaluateMeasure({
      ...metrics,
      policy: config.policy === 'both' ? 'both' : metrics.policy,
      minCalls: raiseThreshold(config.minCalls ?? minCalls, metrics.minCalls),
      minHours: raiseThreshold(config.minHours ?? minHours, metrics.minHours),
      minFloor: raiseThreshold(config.minFloor ?? minFloor, metrics.minFloor),
    }, { requireScope: config.requireScope });
  }
}
