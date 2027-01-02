import path from 'node:path';
import { Console, Effect } from 'effect';
import type { Video } from 'playwright-core';
import { message } from './errors.mts';
import { newContext } from './playwright.mts';
import { simulateUserActions } from './simulate-user-interaction.mts';
import type { Results, Timing, Vital } from './types.mts';
import type { Row, Session } from './user-flow.mts';
import { verifyUserInteractions } from './verify-user-interactions.mts';

export const runBrowserVerification = (
  session: Session,
  width: number,
  vitals: Vital[],
  timings: Timing[],
  conditions: string
) =>
  Effect.gen(function* () {
    const { browser, options } = session;
    const { recordVideo, outputDirectory } = options;
    const viewport = { width, height: options.height };

    const { results, screenshotPath, video } = yield* Effect.scoped(
      Effect.gen(function* () {
        const context = yield* newContext(browser, {
          ...options.contextOptions,
          viewport,
          ...(recordVideo ? { recordVideo: { dir: outputDirectory, size: viewport } } : {})
        });
        const page = yield* simulateUserActions(context);
        const results = yield* Effect.gen(function* () {
          const results = yield* verifyUserInteractions(page, session, 'evidence', { vitals, conditions }, recordVideo);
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
          const file = path.resolve(outputDirectory, `${width}px.png`);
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

    const videoPath = video ? yield* saveVideo(video, path.resolve(outputDirectory, `${width}px.webm`)) : undefined;
    return { width, results, vitals, timings, videoPath, screenshotPath, conditions } satisfies Row;
  });

const saveVideo = (video: Video, file: string) =>
  Effect.promise(async () => {
    await video.saveAs(file);
    await video.delete();
    return file;
  });
