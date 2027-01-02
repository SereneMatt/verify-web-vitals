import os from 'node:os';
import { Effect } from 'effect';
import { runBrowserVerification } from './browser-verification.mjs';
import { summarizeTimings, summarizeVitals } from './vitals.mjs';
export const runVerification = (session, benchmarks) => Effect.forEach(benchmarks, ({ width, runs, conditions }) => runBrowserVerification(session, width, summarizeVitals(runs, session.options), summarizeTimings(runs), conditions), { concurrency: Math.min(benchmarks.length, Math.max(1, Math.floor(os.availableParallelism() / 2))) });
