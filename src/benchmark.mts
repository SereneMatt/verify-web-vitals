import { Console, Effect, Schema } from 'effect';
import { message } from './errors.mts';
import { newContext } from './playwright.mts';
import { simulateUserActions } from './simulate-user-interaction.mts';
import { verifyUserInteractions } from './verify-user-interactions.mts';
import { BenchmarkRunSchema } from './vitals.mts';

import type { Page } from 'playwright-core';
import type { Session } from './user-flow.mts';
import type { Benchmark, BenchmarkRun } from './types.mts';

// Lighthouse's mobileSlow4G preset, with the DevTools adjustments Lighthouse applies for protocol-level throttling.
export const throttle = { cpu: 4, latencyMs: 562.5, downloadKbps: 1474.56, uploadKbps: 675 };
const applyThrottle = (page: Page) =>
  Effect.promise(async () => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle.cpu });
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: throttle.latencyMs,
      downloadThroughput: (throttle.downloadKbps * 1024) / 8,
      uploadThroughput: (throttle.uploadKbps * 1024) / 8
    });
  });

const benchmarkRun = (session: Session, width: number, run: number) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { browser, options, vitalsScript } = session;
      const context = yield* newContext(browser, {
        ...options.contextOptions,
        viewport: { width, height: options.height }
      });
      const page = yield* simulateUserActions(context);
      if (options.throttle) {
        yield* applyThrottle(page);
      }
      yield* Effect.promise(() => page.addInitScript({ content: vitalsScript }));
      yield* verifyUserInteractions(page, session, 'clean');
      yield* Effect.promise(() => page.evaluate('window.__verifyVitalsSettled(1000)'));
      const measured = yield* Effect.promise(() => page.evaluate('window.__verifyBenchmarkRun()'));
      return yield* Schema.decodeUnknownEffect(BenchmarkRunSchema)(measured).pipe(Effect.orDie);
    })
  ).pipe(
    Effect.catchDefect((defect) =>
      Console.error(`${width}px clean run ${run + 1}: ${message(defect)}`).pipe(Effect.as<BenchmarkRun>({}))
    )
  );

export const getBenchmarks = Effect.fnUntraced(function* (session: Session, conditions: string) {
  const { options } = session;
  const benchmarks: Benchmark[] = [];
  for (const width of options.widths) {
    const runs = yield* Effect.forEach(
      Array.from({ length: options.runs }, (_, run) => run),
      (run) => benchmarkRun(session, width, run)
    );
    benchmarks.push({ width, runs, conditions });
  }
  return benchmarks;
});
