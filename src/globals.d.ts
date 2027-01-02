import type * as WebVitals from 'web-vitals/attribution';
import type * as Types from './checks.mts';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

declare global {
  type Action = Types.Action;
  type BenchmarkSummary = Types.BenchmarkSummary;
  type BenchmarkRun = Types.BenchmarkRun;
  type CheckResult = Types.CheckResult;
  type Checks = Types.Checks;
  type Evaluation = Types.Evaluation;
  type Mode = Types.Mode;
  type Results = Types.Results;
  type Verify = Types.Verify;
  type Vital = Types.Vital;
  type VitalName = Types.VitalName;

  const webVitals: typeof WebVitals;

  interface Window {
    verify: Verify;
    verifyAct(action: Action, selector: string, target?: string): Promise<void>;
    __verifyVitals: Mutable<Omit<BenchmarkRun, 'timings'>>;
    __verifyTimings?: { [name: string]: number };
    __verifyBenchmarkRun(): BenchmarkRun;
    __verifyInput?(): void;
    __verifyVitalsSettled(capMs: number): Promise<void>;
  }
}
