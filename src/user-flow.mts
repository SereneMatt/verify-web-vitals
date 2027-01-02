import os from 'node:os';
import { Effect } from 'effect';
import type { Browser } from 'playwright-core';
import { runBrowserVerification } from './browser-verification.mts';
import type { Options } from './options.mts';
import type { Benchmark, Results, Timing, Vital } from './types.mts';
import { summarizeTimings, summarizeVitals } from './vitals.mts';

export interface Session {
  readonly browser: Browser;
  readonly options: Options;
  readonly verifySource: string;
  readonly checksSource: string;
  readonly vitalsScript: string;
}

export interface Row {
  readonly width: number;
  readonly results: Results;
  readonly vitals: readonly Vital[];
  readonly timings: readonly Timing[];
  readonly videoPath: string | undefined;
  readonly screenshotPath: string | undefined;
  readonly conditions: string;
}

export const runVerification = (session: Session, benchmarks: readonly Benchmark[]) =>
  Effect.forEach(
    benchmarks,
    ({ width, runs, conditions }) =>
      runBrowserVerification(
        session,
        width,
        summarizeVitals(runs, session.options),
        summarizeTimings(runs),
        conditions
      ),
    { concurrency: Math.min(benchmarks.length, Math.max(1, Math.floor(os.availableParallelism() / 2))) }
  );
