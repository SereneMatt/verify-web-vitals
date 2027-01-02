import path from 'node:path';
import { Console, Effect } from 'effect';
import { message } from './errors.mjs';
import { newContext } from './playwright.mjs';
import { simulateUserActions } from './simulate-user-interaction.mjs';
import { verifyUserInteractions } from './verify-user-interactions.mjs';
export const runBrowserVerification = (session, width, vitals, timings, conditions) => Effect.gen(function* () {
    const { browser, options } = session;
    const { recordVideo, outputDirectory } = options;
    const viewport = { width, height: options.height };
    const { results, screenshotPath, video } = yield* Effect.scoped(Effect.gen(function* () {
        const context = yield* newContext(browser, {
            ...options.contextOptions,
            viewport,
            ...(recordVideo ? { recordVideo: { dir: outputDirectory, size: viewport } } : {})
        });
        const page = yield* simulateUserActions(context);
        const results = yield* Effect.gen(function* () {
            const results = yield* verifyUserInteractions(page, session, 'evidence', { vitals, conditions }, recordVideo);
            yield* Effect.promise(() => page.evaluate(([step, text]) => {
                const { verify } = globalThis;
                verify.step(step);
                verify.summary(text);
            }, [`${width}px · results`, 'Benchmark complete']));
            if (recordVideo) {
                yield* Effect.promise(() => page.waitForTimeout(1500));
            }
            return results;
        }).pipe(Effect.catchDefect((defect) => Console.error(`${width}px evidence run: ${message(defect)}`).pipe(Effect.as({ error: { pass: false, detail: message(defect) } }))));
        let screenshotPath;
        if (!recordVideo) {
            const file = path.resolve(outputDirectory, `${width}px.png`);
            screenshotPath = yield* Effect.promise(() => page.screenshot({ path: file })).pipe(Effect.as(file), Effect.catchDefect((defect) => Console.error(`${width}px screenshot: ${message(defect)}`).pipe(Effect.as(undefined))));
        }
        return { results, screenshotPath, video: page.video() };
    }));
    const videoPath = video ? yield* saveVideo(video, path.resolve(outputDirectory, `${width}px.webm`)) : undefined;
    return { width, results, vitals, timings, videoPath, screenshotPath, conditions };
});
const saveVideo = (video, file) => Effect.promise(async () => {
    await video.saveAs(file);
    await video.delete();
    return file;
});
