/** Read-only Step 4 contract, shared with cortico-self-evo/review. */
export type Step4Source = 'supplied' | 'trace' | 'estimate' | 'synthetic' | 'model' | 'unknown';
export type Step4Topic = 'repair' | 'duplicate' | 'empty' | 'failure';
export type Step4Policy = 'either' | 'both';
type Thresholds = { minCalls: number; minHours: number; minFloor: number };
export interface Step4Config extends Partial<Thresholds> {
  enabled?: boolean;
  /** Keep legacy unscoped measurements in observe. Recommended for new deployments. */
  requireScope?: boolean;
  policy?: Step4Policy;
}
export interface Step4Stats {
  summary: { totalCalls: number; realFailedCalls: number };
  repairLoop: { callsInLoops: number };
  waste: { duplicateCalls: number; emptyTail0bCount: number };
  source?: Step4Source;
}
export interface Step4Event {
  tool?: string;
  receipt?: string | object;
  phase?: string;
  outcome?: string;
  state?: string;
  ok?: boolean;
  failed?: boolean;
  cancelled?: boolean;
  empty?: boolean;
  running?: boolean;
  duplicate?: boolean;
  sameVersion?: boolean;
  error?: string | object;
  [field: string]: unknown;
}
export interface Step4Scope {
  stream: string;
  model: string;
  unit: string;
  build: string;
}
export interface Step4Metrics extends Partial<Thresholds> {
  taskId: string;
  digest: string;
  topic: string;
  baseCalls: number;
  baseHits: number;
  baseFailures: number;
  calls: number;
  hits: number;
  failures: number;
  hours: number;
  source?: Step4Source;
  overlap?: boolean;
  scope?: Step4Scope & { baseBuild: string };
  baseScope?: Step4Scope;
  sampleScope?: Step4Scope;
  policy?: Step4Policy;
}
type Offline = { offline: true; onlineVerified: false };
type Advisory = Offline & { advisoryOnly: true; blocking: false };
export interface Step4Brief extends Offline {
  topic: Step4Topic;
  evidence: Record<Step4Topic, number>;
  calls: number;
  candidates: { topic: Step4Topic; count: number; rate: number | null }[];
  task: string;
  prediction: string;
  source: Step4Source;
}
export interface Step4Route extends Advisory {
  action: string;
  streak: number;
  category: string | null;
  lastFailureCategory: string | null;
  lastEventState: 'unknown' | 'failed' | 'succeeded' | 'pending' | 'blocked' | 'cancelled';
}
type WindowFacts = {
  policy: Step4Policy;
  timeMet: boolean;
  volumeMet: boolean;
  thresholdsMet: boolean;
};
type Population = { calls: number; hits: number; failures: number };
export interface Step4Measure extends Advisory {
  ok: true;
  taskId: string;
  digest: string;
  topic: string;
  phase: 'observe' | 'request-review' | 'withdraw';
  decision: 'incomparable_scope' | 'insufficient_sample' | 'inconclusive_evidence' | 'request-review' | 'withdraw';
  source: Step4Source;
  scopeStatus: 'matched' | 'unspecified' | 'incomplete' | 'mismatch';
  overlap: boolean | null;
  legacy: boolean;
  requireScope: boolean;
  lowVolume: boolean;
  improved: boolean | null;
  safe: boolean | null;
  requiresHumanReview: boolean;
  sample: Population & { hours: number };
  baseline: Population;
  thresholds: Thresholds;
  window: WindowFacts & Thresholds & { floorMet: boolean; met: boolean };
  referenceWindow: WindowFacts & {
    minCalls: 1000; minHours: 24; minFloor: null; policy: 'either';
    floorMet: null; comparable: boolean; limitations: string[];
  };
}
type BriefArgs = { op: 'brief'; stats: Step4Stats };
type RouteArgs = { op: 'route'; events: readonly Step4Event[] };
type MeasureArgs = { op: 'measure'; metrics: Step4Metrics };
export type Step4Args = BriefArgs | RouteArgs | MeasureArgs;
export type Step4Result = Step4Brief | Step4Route | Step4Measure | null;
export function reviewStep4(args: BriefArgs, config?: Step4Config): Step4Brief | null;
export function reviewStep4(args: RouteArgs, config?: Step4Config): Step4Route;
export function reviewStep4(args: MeasureArgs, config?: Step4Config): Step4Measure;
export function reviewStep4(args: Step4Args, config?: Step4Config): Step4Result;
