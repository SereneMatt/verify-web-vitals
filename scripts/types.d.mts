export type VitalName = 'LCP' | 'INP' | 'CLS' | 'Long task';
export type Mode = 'evidence' | 'clean';
export interface BenchmarkRun {
    readonly LCP?: number;
    readonly INP?: number;
    readonly CLS?: number;
    readonly 'Long task'?: number;
    readonly 'LCP source'?: string;
    readonly 'Long task source'?: string;
    readonly timings?: {
        readonly [name: string]: number;
    };
}
export interface CheckResult {
    readonly pass: boolean | null;
    readonly detail?: string;
}
export type Results = {
    readonly [check: string]: CheckResult;
};
export interface MeasuredVital {
    readonly name: VitalName;
    readonly status: 'measured';
    readonly median: number;
    readonly worst: number;
    readonly budget: number;
    readonly pass: boolean;
    readonly text: string;
}
export interface UnavailableVital {
    readonly name: VitalName;
    readonly status: 'unavailable';
    readonly pass: false;
    readonly text: string;
}
export interface NotApplicableVital {
    readonly name: VitalName;
    readonly status: 'not-applicable';
    readonly pass: true;
    readonly text: string;
}
export interface SingleRunVital {
    readonly name: VitalName;
    readonly status: 'measured' | 'unavailable' | 'not-applicable';
    readonly value: string;
    readonly detail: string;
    readonly pass: null;
    readonly text: string;
}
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
export interface Benchmark {
    readonly vitals: readonly Vital[];
    readonly conditions: string;
}
