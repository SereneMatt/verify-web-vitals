import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import { Effect } from 'effect';
import { getOptions } from '../src/options.mts';

const required = ['--url', 'https://example.com', '--widths', '390,1440', '--checks', 'package.json'];
const decode = (...extra: string[]) => getOptions([...required, ...extra]).pipe(Effect.provide(NodeServices.layer));
const failure = (...extra: string[]) => Effect.flip(decode(...extra));

describe('getOptions', () => {
  it.effect('decodes numbers, thresholds and headers', () =>
    Effect.gen(function* () {
      const options = yield* decode('--runs', '2', '--threshold', 'cls=0', '--header', 'Authorization: Bearer a:b');
      expect(options.widths).toEqual([390, 1440]);
      expect(options.runs).toBe(2);
      expect(options.thresholds).toEqual({ LCP: 2500, INP: 200, CLS: 0, 'Long task': 200 });
      expect(options.headers).toEqual({ Authorization: 'Bearer a:b' });
    })
  );

  it.effect('overrides listed thresholds by case-insensitive key and keeps the rest at their defaults', () =>
    Effect.gen(function* () {
      const options = yield* decode('--threshold', 'LCP=2000,long-task=150');
      expect(options.thresholds).toEqual({ LCP: 2000, INP: 200, CLS: 0.1, 'Long task': 150 });
    })
  );

  it.effect('records video only with --record and defaults to three benchmark runs either way', () =>
    Effect.gen(function* () {
      expect(yield* decode()).toMatchObject({ recordVideo: false, runs: 3 });
      expect(yield* decode('--record')).toMatchObject({ recordVideo: true, runs: 3 });
    })
  );

  it.effect('rejects removed flags', () =>
    Effect.gen(function* () {
      for (const flag of [
        '--budget=lcp=1',
        '--budget-lcp=1',
        '--budget-inp=1',
        '--budget-cls=1',
        '--budget-long-task=1',
        '--hide-consent',
        '--inp-not-applicable',
        '--no-video',
        '--reuse-benchmark',
        '--timezone=UTC',
        '--locale=de-DE'
      ]) {
        expect((yield* failure(flag))._tag).toBe('InvalidOptions');
      }
    })
  );

  it.effect('rejects a value that is not a number, naming the flag', () =>
    Effect.gen(function* () {
      const error = yield* failure('--runs', 'abc');
      expect(error._tag).toBe('InvalidOptions');
      expect(error.message).toMatch(/^--runs abc is not a whole number of at least 1\nUsage:/);
    })
  );

  it.effect('rejects numbers outside the range a run can use', () =>
    Effect.gen(function* () {
      expect((yield* failure('--runs', '0')).message).toMatch(/^--runs 0 is not a whole number of at least 1/);
      expect((yield* failure('--runs', '1.5')).message).toMatch(/^--runs 1\.5 is not a whole number of at least 1/);
      expect((yield* failure('--height', '0')).message).toMatch(/^--height 0 is not a whole number above 0/);
      expect((yield* failure('--timeout=-5')).message).toMatch(/^--timeout -5 is not a number above 0/);
      expect((yield* failure('--threshold=lcp=-1')).message).toMatch(
        /^--threshold lcp=-1 is not a number of 0 or more/
      );
    })
  );

  it.effect('rejects a metric key it does not know, listing the keys it does', () =>
    Effect.gen(function* () {
      expect((yield* failure('--threshold', 'fid=100')).message).toMatch(
        /^--threshold fid: unknown metric, expected lcp, inp, cls or long-task\nUsage:/
      );
      expect((yield* failure('--exclude', 'fid')).message).toMatch(/^--exclude fid: unknown metric/);
    })
  );

  it.effect('excludes each listed metric by case-insensitive key', () =>
    Effect.gen(function* () {
      expect((yield* decode('--exclude', 'INP,long-task')).excluded).toEqual(['INP', 'Long task']);
      expect((yield* decode()).excluded).toEqual([]);
    })
  );

  it.effect('rejects a width that is not a whole number above 0', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        getOptions(['--url', 'https://example.com', '--widths', '390,foo', '--checks', 'package.json']).pipe(
          Effect.provide(NodeServices.layer)
        )
      );
      expect(error.message).toMatch(/^--widths foo is not a whole number above 0/);
    })
  );

  it.effect('rejects an unknown flag with usage instead of a stack trace', () =>
    Effect.gen(function* () {
      const error = yield* failure('--colour');
      expect(error._tag).toBe('InvalidOptions');
      expect(error.message).toMatch(/--colour.*\nUsage:/s);
    })
  );
});
