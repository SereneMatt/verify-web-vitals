import { Effect, Schema } from 'effect';
import type { Page } from 'playwright-core';
import type { BenchmarkSummary, Mode, Results } from './types.mts';
import type { Session } from './user-flow.mts';
import type { Equals } from './vitals.mts';

const ResultsSchema = Schema.Record(
  Schema.String,
  Schema.Struct({ pass: Schema.NullOr(Schema.Boolean), detail: Schema.optionalKey(Schema.String) })
);

true satisfies Equals<typeof ResultsSchema.Type, Results>;

export const verifyUserInteractions = (
  page: Page,
  session: Session,
  mode: Mode,
  benchmark: BenchmarkSummary | null = null,
  recording = false
) => {
  const { options, verifySource, checksSource } = session;
  return Effect.gen(function* () {
    yield* Effect.promise(() => page.goto(options.url, { waitUntil: 'load' }));
    if (options.waitFor) {
      const selector = options.waitFor;
      yield* Effect.promise(() => page.waitForSelector(selector, { state: 'attached', timeout: options.timeout }));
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
