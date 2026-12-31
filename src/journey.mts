import os from 'node:os';
import path from 'node:path';
import { Console, Effect, Schema } from 'effect';
import type { Browser, BrowserContext, BrowserContextOptions, Page, Video } from 'playwright-core';
import type { Options } from './options.mjs';
import type { Benchmark, Mode, Results, Timing, Vital } from './types.mjs';
import { summarizeTimings, summarizeVitals } from './vitals.mjs';
import type { BenchmarkWidth } from './benchmark.mjs';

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

const ResultsSchema = Schema.Record(
  Schema.String,
  Schema.Struct({ pass: Schema.NullOr(Schema.Boolean), detail: Schema.optionalKey(Schema.String) })
);

type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
true satisfies Equals<typeof ResultsSchema.Type, Results>;

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const consentDialogs = [
  { vendor: 'OneTrust', selector: '#onetrust-consent-sdk' },
  { vendor: 'Cookiebot', selector: '#CybotCookiebotDialog' },
  { vendor: 'Didomi', selector: '#didomi-host' }
];

export const newContext = (browser: Browser, options: BrowserContextOptions) =>
  Effect.acquireRelease(
    Effect.promise(() => browser.newContext(options)),
    (context) => Effect.ignore(Effect.tryPromise(() => context.close()))
  );

export const openPage = (context: BrowserContext) =>
  Effect.promise(async () => {
    const page = await context.newPage();
    await page.exposeFunction('verifyAct', async (action: string, selector: string, target: string) => {
      const actions: Record<string, () => Promise<void>> = {
        click: () => page.click(selector),
        hover: () => page.hover(selector),
        drag: () => page.dragAndDrop(selector, target),
        press: () => page.keyboard.press(selector)
      };
      const act = actions[action];
      if (!act) {
        throw new Error(`verify.act: unknown action "${action}"`);
      }
      await act();
    });
    return page;
  });

export const runJourney = (
  page: Page,
  session: Session,
  mode: Mode,
  benchmark: Benchmark | null = null,
  recording = false
) => {
  const { options, verifySource, checksSource } = session;
  return Effect.gen(function* () {
    yield* Effect.promise(() => page.goto(options.url, { waitUntil: 'load' }));
    if (options.waitFor) {
      const selector = options.waitFor;
      yield* Effect.promise(() => page.waitForSelector(selector, { state: 'attached', timeout: options.timeout }));
    }
    if (mode === 'evidence' && options.hideConsent) {
      yield* Effect.promise(() =>
        page.addStyleTag({
          content: `${consentDialogs.map(({ selector }) => selector).join(',')}{display:none!important}`
        })
      );
    }
    yield* Effect.promise(() =>
      page.evaluate(
        `(${verifySource})(${checksSource}, ${JSON.stringify(mode)}, ${JSON.stringify(benchmark)}, ${recording})`
      )
    );
    const results = yield* Effect.promise(() => page.evaluate('window.verify.run()')).pipe(
      Effect.timeoutOrElse({
        duration: options.timeout,
        orElse: () => Effect.die(new Error(`checks did not finish within ${options.timeout}ms`))
      })
    );
    return yield* Schema.decodeUnknownEffect(ResultsSchema)(results).pipe(Effect.orDie);
  });
};

const evidenceRun = (
  session: Session,
  width: number,
  vitals: Vital[],
  timings: Timing[],
  benchmarkConditions: string
) =>
  Effect.gen(function* () {
    const { browser, options } = session;
    const { recordVideo, out } = options;
    const conditions = options.hideConsent
      ? `${benchmarkConditions} · consent dialogs hidden in the evidence run (${consentDialogs.map(({ vendor }) => vendor).join(', ')})`
      : benchmarkConditions;
    const viewport = { width, height: options.height };

    const { results, screenshotPath, video } = yield* Effect.scoped(
      Effect.gen(function* () {
        const context = yield* newContext(browser, {
          ...options.contextOptions,
          viewport,
          ...(recordVideo ? { recordVideo: { dir: out, size: viewport } } : {})
        });
        const page = yield* openPage(context);
        const results = yield* Effect.gen(function* () {
          const results = yield* runJourney(page, session, 'evidence', { vitals, conditions }, recordVideo);
          yield* Effect.promise(() =>
            page.evaluate(
              ([step, text]) => {
                const { verify } = globalThis as unknown as {
                  verify: { step(text: string): void; summary(text: string): void };
                };
                verify.step(step);
                verify.summary(text);
              },
              [`${width}px · results`, 'Benchmark complete'] as const
            )
          );
          if (recordVideo) {
            yield* Effect.promise(() => page.waitForTimeout(1500));
          }
          return results;
        }).pipe(
          Effect.catchDefect((defect) =>
            Console.error(`${width}px evidence run: ${message(defect)}`).pipe(
              Effect.as<Results>({ error: { pass: false, detail: message(defect) } })
            )
          )
        );
        let screenshotPath: string | undefined;
        if (!recordVideo) {
          const file = path.resolve(out, `${width}px.png`);
          screenshotPath = yield* Effect.promise(() => page.screenshot({ path: file })).pipe(
            Effect.as(file),
            Effect.catchDefect((defect) =>
              Console.error(`${width}px screenshot: ${message(defect)}`).pipe(Effect.as(undefined))
            )
          );
        }
        return { results, screenshotPath, video: page.video() };
      })
    );

    const videoPath = video ? yield* saveVideo(video, path.resolve(out, `${width}px.webm`)) : undefined;
    return { width, results, vitals, timings, videoPath, screenshotPath, conditions } satisfies Row;
  });

const saveVideo = (video: Video, file: string) =>
  Effect.promise(async () => {
    await video.saveAs(file);
    await video.delete();
    return file;
  });

export const evidenceRuns = (session: Session, benchmarks: readonly BenchmarkWidth[]) =>
  Effect.forEach(
    benchmarks,
    ({ width, runs, conditions }) =>
      evidenceRun(session, width, summarizeVitals(runs, session.options), summarizeTimings(runs), conditions),
    // Benchmark runs measure, so they go one at a time; evidence runs measure nothing and share the CPU.
    { concurrency: Math.min(benchmarks.length, Math.max(1, Math.floor(os.availableParallelism() / 2))) }
  );
