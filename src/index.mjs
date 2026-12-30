/**
 * Cortico 0.3.0 World entry point (cortico.kind = 'world', cortico.api = 6).
 * Read-only Step 4 advisory extension: single unified step4_advise tool (brief/route/measure).
 * Maintained by Coopanion Self Evolution.
 */
import { fileURLToPath } from 'node:url';
import {
  BRIEF_TASKS,
  CATEGORY_CODES,
  DEFAULT_MIN_FLOOR,
  ROUTE_ADVICE,
  buildBriefFromStats,
  classifyReceipt,
  evaluateMeasure,
  isFailedReceipt,
  isNonNegNum,
  routeAdvice,
  runExitCode,
} from './core.mjs';
import { SOURCES } from './evidence.mjs';
export { scoreEvidence, REFERENCE_WINDOW } from './core.mjs';

const ENV_PROMPT_FILE = fileURLToPath(new URL('./ENV_PROMPT.md', import.meta.url));
const ERROR_CODE_ENUM = Object.freeze([...CATEGORY_CODES]);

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

function raiseThreshold(cfgVal, argVal) {
  if (argVal === undefined) return cfgVal;
  if (!isNonNegNum(argVal)) return argVal;
  return Math.max(cfgVal, argVal);
}

const NON_NEG_REF = Object.freeze({ $ref: '#/$defs/n' });

const record = (properties) => ({ type: 'object', properties, required: Object.keys(properties) });
const scopeFields = { stream: { type: 'string' }, model: { type: 'string' }, unit: { type: 'string' }, build: { type: 'string' } };
const scopeRef = { $ref: '#/$defs/s' };
const source = { $ref: '#/$defs/source' };
const TOOL_SUMMARIES = Object.freeze({
  step4_advise: {
    zh: '只读统计、回执分类与同范围变更评估。',
    en: 'Read-only Step 4 change review.',
  },
});

export const STEP4_TOOL_DECLS = Object.freeze([
  {
    name: 'step4_advise',
    description: 'Read-only. brief + stats, route + events, measure + metrics.',
    tags: ['read'],
    parameters: {
      $defs: { n: { type: 'number', minimum: 0 }, s: record(scopeFields), source: { type: 'string', enum: SOURCES } },
      type: 'object',
      additionalProperties: false,
      required: ['op'],
      properties: {
        op: { type: 'string', enum: ['brief', 'route', 'measure'] },
        stats: {
          type: 'object',
          required: ['summary', 'repairLoop', 'waste'],
          properties: {
            summary: record({ totalCalls: NON_NEG_REF, realFailedCalls: NON_NEG_REF }),
            repairLoop: record({ callsInLoops: NON_NEG_REF }),
            waste: record({ duplicateCalls: NON_NEG_REF, emptyTail0bCount: NON_NEG_REF }),
            source,
          },
        },
        events: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              tool: { type: 'string' },
              receipt: { type: ['string', 'object'] },
              phase: { type: 'string' },
              outcome: { type: 'string' },
              state: { type: 'string' },
              ok: { type: 'boolean' },
              failed: { type: 'boolean' },
              cancelled: { type: 'boolean' },
              empty: { type: 'boolean' },
              running: { type: 'boolean' },
              duplicate: { type: 'boolean' },
              sameVersion: { type: 'boolean' },
              error: { type: 'string', enum: ERROR_CODE_ENUM },
            },
          },
        },
        metrics: {
          type: 'object',
          additionalProperties: false,
          required: ['taskId', 'digest', 'topic', 'baseCalls', 'baseHits', 'baseFailures', 'calls', 'hits', 'failures', 'hours'],
          properties: {
            taskId: { type: 'string' },
            digest: { type: 'string' },
            topic: { type: 'string' },
            baseCalls: NON_NEG_REF,
            baseHits: NON_NEG_REF,
            baseFailures: NON_NEG_REF,
            calls: NON_NEG_REF,
            hours: NON_NEG_REF,
            hits: NON_NEG_REF,
            failures: NON_NEG_REF,
            minCalls: NON_NEG_REF,
            minHours: NON_NEG_REF,
            minFloor: NON_NEG_REF,
            source,
            overlap: { type: 'boolean' },
            policy: { type: 'string', enum: ['either', 'both'] },
            scope: record({ ...scopeFields, baseBuild: { type: 'string' } }),
            baseScope: scopeRef,
            sampleScope: scopeRef,
          },
        },
      },
    },
  },
]);

function dispatchAdvise(rawArgs, cfg) {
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
    validateStep4Config(cfg);
    const fields = STEP4_TOOL_DECLS[0].parameters.properties.metrics.properties;
    if (Object.keys(metrics).some(key => !Object.hasOwn(fields, key))) {
      throw new TypeError('unsupported metrics field');
    }
    if (metrics.policy !== undefined && !['either', 'both'].includes(metrics.policy)) {
      throw new TypeError('invalid observation policy');
    }
    return evaluateMeasure({
      ...metrics,
      policy: cfg.policy === 'both' ? 'both' : metrics.policy,
      minCalls: raiseThreshold(cfg.minCalls, metrics.minCalls),
      minHours: raiseThreshold(cfg.minHours, metrics.minHours),
      minFloor: raiseThreshold(cfg.minFloor, metrics.minFloor),
    }, { requireScope: cfg.requireScope });
  }
}

export class Step4World {
  id = 'step4';

  constructor(opts = {}) {
    this.cfg = { ...STEP4_DEFAULTS, ...(opts.cfg ?? {}) };
  }

  envPromptVars() {
    return {};
  }

  tools() {
    return [
      {
        ...STEP4_TOOL_DECLS[0],
        handler: async (args) => JSON.stringify(dispatchAdvise(args, this.cfg)),
      },
    ];
  }

  webUi() {
    return {
      config: [],
      promptDocs: [
        {
          key: 'worlds.step4.envPrompt',
          title: 'Step 4 · Advisory',
          description: 'Read-only Step 4 advisory brief, receipt-aware routing hint, and human-gated measure.',
          path: ENV_PROMPT_FILE,
          role: 'envPrompt',
          vars: [],
        },
      ],
    };
  }

  async start(host) {
    validateStep4Config(this.cfg);
    if (host && typeof host.pushEvent === 'function') {
      await host.pushEvent({
        type: 'step4.started',
        ts: new Date().toISOString(),
        source: this.id,
        origin: 'internal',
        senderKey: this.id,
        text: 'Step 4 advisory World mounted (read-only, step4_advise).',
      }, { deliver: false });
    }
  }

  async stop() {}
}

export const STEP4 = {
  id: 'step4',
  label: 'Step 4 Advisory',
  defaults: () => ({ ...STEP4_DEFAULTS }),
  preflight: (ctx) => {
    validateStep4Config(ctx?.cfg ?? {});
  },
  create: (ctx = {}) => new Step4World({ cfg: ctx.cfg }),
  describe: {
    tools: STEP4_TOOL_DECLS.map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.parameters,
      tags: t.tags,
      summary: { ...(TOOL_SUMMARIES[t.name] ?? { zh: t.description, en: t.description }) },
    })),
    events: [
      {
        type: 'step4.started',
        description: {
          zh: 'Step 4 只读建议 World 已挂载（单一 step4_advise 合口，含脱敏与样本下限守卫）。',
          en: 'Step 4 read-only advisory World mounted (unified step4_advise with redaction and floor guards).',
        },
      },
    ],
  },
};

export default STEP4;
export {
  BRIEF_TASKS,
  CATEGORY_CODES,
  DEFAULT_MIN_FLOOR,
  ROUTE_ADVICE,
  buildBriefFromStats,
  classifyReceipt,
  evaluateMeasure,
  isFailedReceipt,
  isNonNegNum,
  routeAdvice,
  runExitCode,
};