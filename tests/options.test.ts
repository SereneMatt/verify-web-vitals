import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import { Effect } from 'effect';
import { decodeOptions } from '../src/options.mts';

const required = ['--url', 'https://example.com', '--widths', '390,1440', '--checks', 'package.json'];
const decode = (...extra: string[]) => decodeOptions([...required, ...extra]).pipe(Effect.provide(NodeServices.layer));
const failure = (...extra: string[]) => Effect.flip(decode(...extra));

describe('decodeOptions', () => {
  it.effect('decodes numbers, budgets and headers', () =>
    Effect.gen(function* () {
      const options = yield* decode('--runs', '2', '--budget-cls', '0', '--header', 'Authorization: Bearer a:b');
      expect(options.widths).toEqual([390, 1440]);
      expect(options.runs).toBe(2);
      expect(options.budgets).toEqual({ LCP: 2500, INP: 200, CLS: 0, 'Long task': 200 });
      expect(options.headers).toEqual({ Authorization: 'Bearer a:b' });
    })
  );

  it.effect('defaults to three benchmark runs with a video and one without', () =>
    Effect.gen(function* () {
      expect((yield* decode()).runs).toBe(3);
      expect((yield* decode('--no-video')).runs).toBe(1);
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
      expect((yield* failure('--budget-lcp=-1')).message).toMatch(/^--budget-lcp -1 is not a number of 0 or more/);
    })
  );

  it.effect('rejects a width that is not a whole number above 0', () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        decodeOptions(['--url', 'https://example.com', '--widths', '390,foo', '--checks', 'package.json']).pipe(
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
