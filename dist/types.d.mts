export type VitalName = 'LCP' | 'INP' | 'CLS' | 'Long task';
export type Mode = 'evidence' | 'clean';
export type Benchmark = {
    readonly width: number;
    readonly runs: readonly BenchmarkRun[];
    readonly conditions: string;
};
export type BenchmarkRun = {
    readonly LCP?: number;
    readonly INP?: number;
    readonly CLS?: number;
    readonly 'Long task'?: number;
    readonly 'LCP source'?: string;
    readonly 'Long task source'?: string;
    readonly timings?: {
        readonly [name: string]: number;
    };
};
export type CheckResult = {
    readonly pass: boolean | null;
    readonly detail?: string;
};
export type Results = {
    readonly [check: string]: CheckResult;
};
export type MeasuredVital = {
    readonly name: VitalName;
    readonly status: 'measured';
    readonly median: number;
    readonly worst: number;
    readonly threshold: number;
    readonly pass: boolean;
    readonly text: string;
};
export type UnavailableVital = {
    readonly name: VitalName;
    readonly status: 'unavailable';
    readonly pass: false;
    readonly text: string;
};
export type NotApplicableVital = {
    readonly name: VitalName;
    readonly status: 'not-applicable';
    readonly pass: true;
    readonly text: string;
};
export type SingleRunVital = {
    readonly name: VitalName;
    readonly status: 'measured' | 'unavailable' | 'not-applicable';
    readonly value: string;
    readonly detail: string;
    readonly pass: null;
    readonly text: string;
};
export type Vital = MeasuredVital | UnavailableVital | NotApplicableVital | SingleRunVital;
export type Timing = {
    readonly name: string;
    readonly status: 'measured';
    readonly median: number;
    readonly worst: number;
    readonly pass: true;
    readonly text: string;
} | {
    readonly name: string;
    readonly status: 'unavailable';
    readonly pass: false;
    readonly text: string;
};
export type BenchmarkSummary = {
    readonly vitals: readonly Vital[];
    readonly conditions: string;
};
