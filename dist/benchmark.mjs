import { createHash } from 'node:crypto';
import path from 'node:path';
import { Console, Effect, FileSystem, Schema } from 'effect';
import { message } from './errors.mjs';
import { newContext, openPage, runJourney } from './journey.mjs';
import { BenchmarkRunSchema } from './vitals.mjs';
// Lighthouse's mobileSlow4G preset, with the DevTools adjustments Lighthouse applies for protocol-level throttling.
export const throttle = { cpu: 4, latencyMs: 562.5, downloadKbps: 1474.56, uploadKbps: 675 };
const applyThrottle = (page) => Effect.promise(async () => {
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
const SavedBenchmarks = Schema.Record(Schema.String, Schema.Struct({ runs: Schema.Array(BenchmarkRunSchema), conditions: Schema.String, recordedAt: Schema.String }));
const benchmarkKey = (options, width) => JSON.stringify({
    url: options.url,
    width,
    height: options.height,
    waitFor: options.waitFor ?? null,
    runs: options.runs,
    throttle: options.throttle,
    timezone: options.timezone ?? null,
    locale: options.locale ?? null,
    headers: options.headers ? createHash('sha256').update(JSON.stringify(options.headers)).digest('hex') : null
});
export const loadSavedBenchmarks = Effect.fnUntraced(function* (file) {
    const fs = yield* FileSystem.FileSystem;
    if (!(yield* fs.exists(file).pipe(Effect.orElseSucceed(() => false)))) {
        return {};
    }
    return yield* fs.readFileString(file).pipe(Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(SavedBenchmarks))), Effect.catch((error) => Console.error(`${file} ignored: ${error.message}`).pipe(Effect.as({}))));
});
const benchmarkRun = (session, width, run) => Effect.scoped(Effect.gen(function* () {
    const { browser, options, vitalsScript } = session;
    const context = yield* newContext(browser, {
        ...options.contextOptions,
        viewport: { width, height: options.height }
    });
    const page = yield* openPage(context);
    if (options.throttle) {
        yield* applyThrottle(page);
    }
    yield* Effect.promise(() => page.addInitScript({ content: vitalsScript }));
    yield* runJourney(page, session, 'clean');
    yield* Effect.promise(() => page.evaluate('window.__verifyVitalsSettled(1000)'));
    const measured = yield* Effect.promise(() => page.evaluate('window.__verifyBenchmarkRun()'));
    return yield* Schema.decodeUnknownEffect(BenchmarkRunSchema)(measured).pipe(Effect.orDie);
})).pipe(Effect.catchDefect((defect) => Console.error(`${width}px clean run ${run + 1}: ${message(defect)}`).pipe(Effect.as({}))));
export const benchmarkWidths = Effect.fnUntraced(function* (session, conditions, saved) {
    const { options } = session;
    const store = { ...saved };
    const benchmarks = [];
    for (const width of options.widths) {
        const key = benchmarkKey(options, width);
        const entry = options.reuseBenchmark ? store[key] : undefined;
        if (entry) {
            benchmarks.push({ width, runs: entry.runs, conditions: `${entry.conditions} · recorded at ${entry.recordedAt}` });
            continue;
        }
        const runs = yield* Effect.forEach(Array.from({ length: options.runs }, (_, run) => run), (run) => benchmarkRun(session, width, run));
        // A failed run leaves an empty benchmark run; measure again next time instead of reusing it.
        if (runs.every((run) => Object.keys(run).length > 0)) {
            store[key] = { runs, conditions, recordedAt: new Date().toISOString() };
        }
        benchmarks.push({ width, runs, conditions });
    }
    if (options.recordVideo) {
        const fs = yield* FileSystem.FileSystem;
        yield* fs
            .writeFileString(path.join(options.out, 'benchmark.json'), `${JSON.stringify(store, null, 2)}\n`)
            .pipe(Effect.orDie);
    }
    return benchmarks;
});
