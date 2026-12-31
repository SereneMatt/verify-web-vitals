import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NodeServices } from '@effect/platform-node';
import { describe, expect, it } from '@effect/vitest';
import { Console, Effect } from 'effect';
import { loadSavedBenchmarks } from '../src/benchmark.mts';

const load = (contents: string | null) =>
  Effect.gen(function* () {
    const dir = yield* Effect.acquireRelease(
      Effect.promise(() => mkdtemp(path.join(os.tmpdir(), 'verify-web-vitals-store-'))),
      (dir) => Effect.promise(() => rm(dir, { recursive: true, force: true }))
    );
    const file = path.join(dir, 'benchmark.json');
    if (contents !== null) {
      yield* Effect.promise(() => writeFile(file, contents));
    }
    const errors: string[] = [];
    const store = yield* loadSavedBenchmarks(file).pipe(
      Effect.provideService(Console.Console, { ...console, error: (...args) => errors.push(args.join(' ')) }),
      Effect.provide(NodeServices.layer)
    );
    return { store, errors, file };
  });

describe('loadSavedBenchmarks', () => {
  it.effect('loads saved benchmark runs', () =>
    Effect.gen(function* () {
      const saved = {
        key: { runs: [{ LCP: 120, timings: {} }, {}], conditions: '2 benchmark runs', recordedAt: 'then' }
      };
      const { store, errors } = yield* load(JSON.stringify(saved));
      expect(store).toEqual(saved);
      expect(errors).toEqual([]);
    })
  );

  it.effect('starts empty when nothing was saved', () =>
    Effect.gen(function* () {
      const { store, errors } = yield* load(null);
      expect(store).toEqual({});
      expect(errors).toEqual([]);
    })
  );

  it.effect('ignores a corrupt file and says so', () =>
    Effect.gen(function* () {
      const { store, errors, file } = yield* load('{ not json');
      expect(store).toEqual({});
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatch(new RegExp(`^${file} ignored: `));
    })
  );

  it.effect('ignores a file saved before benchmark runs were called runs', () =>
    Effect.gen(function* () {
      const { store, errors } = yield* load(
        JSON.stringify({ key: { samples: [{ LCP: 120 }], conditions: '1 benchmark run', recordedAt: 'then' } })
      );
      expect(store).toEqual({});
      expect(errors).toHaveLength(1);
    })
  );
});
