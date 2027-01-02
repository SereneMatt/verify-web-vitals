import path from 'node:path';
import { Effect, FileSystem, Schema } from 'effect';
import { DependencyMissing } from './errors.mts';
import { bases, readExpression, setupHint, skillDir } from './playwright.mts';
import type { BenchmarkRun, Timing, Vital, VitalName } from './types.mts';

export const BenchmarkRunSchema = Schema.Struct({
  LCP: Schema.optionalKey(Schema.Number),
  INP: Schema.optionalKey(Schema.Number),
  CLS: Schema.optionalKey(Schema.Number),
  'Long task': Schema.optionalKey(Schema.Number),
  'LCP source': Schema.optionalKey(Schema.String),
  'Long task source': Schema.optionalKey(Schema.String),
  timings: Schema.optionalKey(Schema.Record(Schema.String, Schema.Number))
});

export type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
true satisfies Equals<typeof BenchmarkRunSchema.Type, BenchmarkRun>;

const PackageJson = Schema.fromJsonString(Schema.Struct({ version: Schema.String }));

// web-vitals does not export its IIFE build, so locate the package folder the way Node resolution walks node_modules.
const findPackage = Effect.fnUntraced(function* (name: string) {
  const fs = yield* FileSystem.FileSystem;
  for (const base of bases) {
    for (let dir = base; ; dir = path.dirname(dir)) {
      const candidate = path.join(dir, 'node_modules', name);
      if (yield* fs.exists(path.join(candidate, 'package.json')).pipe(Effect.orElseSucceed(() => false))) {
        return candidate;
      }
      if (dir === path.dirname(dir)) {
        break;
      }
    }
  }
  return yield* new DependencyMissing({ message: `${name} not found. ${setupHint}` });
});

export const loadVitals = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const dir = yield* findPackage('web-vitals');
  const { version } = yield* fs
    .readFileString(path.join(dir, 'package.json'))
    .pipe(Effect.flatMap(Schema.decodeUnknownEffect(PackageJson)), Effect.orDie);
  const library = yield* fs.readFileString(path.join(dir, 'dist', 'web-vitals.attribution.iife.js')).pipe(Effect.orDie);
  const collector = yield* readExpression(path.join(skillDir, 'dist', 'vitals.js'));
  // One init script, because Playwright does not guarantee the order of several.
  return { version, script: `${library}\n;(${collector})();` };
});

const median = (numbers: readonly number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};
const format = (name: VitalName, value: number) => (name === 'CLS' ? value.toFixed(3) : `${Math.round(value)}ms`);
const sourceSuffix = (run: BenchmarkRun, name: VitalName) => {
  const source = name === 'LCP' || name === 'Long task' ? run[`${name} source`] : undefined;
  return source ? ` · ${source}` : '';
};

export interface SummaryOptions {
  readonly thresholds: Partial<Readonly<Record<VitalName, number>>>;
  readonly excluded?: readonly VitalName[];
  readonly recordVideo: boolean;
}

export const summarizeVitals = (
  runs: readonly BenchmarkRun[],
  { thresholds, excluded: excludedNames = [], recordVideo }: SummaryOptions
): Vital[] =>
  (Object.entries(thresholds) as [VitalName, number][]).map(([name, threshold]): Vital => {
    const thresholdText = name === 'CLS' ? `≤${threshold}` : `≤${threshold}ms`;
    const excluded = excludedNames.includes(name);
    const [onlyRun] = runs;
    if (!recordVideo && runs.length === 1 && onlyRun) {
      const value = onlyRun[name];
      const measured = Number.isFinite(value);
      if (excluded) {
        return {
          name,
          status: 'not-applicable',
          value: 'Not applicable',
          detail: '1 run',
          pass: null,
          text: `${name} Not applicable · 1 run`
        };
      }
      const shown = measured ? format(name, value!) : 'Unavailable';
      const detail = `1 run · threshold ${thresholdText}`;
      return {
        name,
        status: measured ? 'measured' : 'unavailable',
        value: shown,
        detail,
        pass: null,
        text: `${name} ${shown} · ${detail}${measured ? sourceSuffix(onlyRun, name) : ''}`
      };
    }
    if (excluded) {
      return {
        name,
        status: 'not-applicable',
        pass: true,
        text: `${name} Not applicable — explicitly excluded for this journey`
      };
    }
    const measured = runs.map((run) => run[name]).filter((value): value is number => Number.isFinite(value));
    if (measured.length < runs.length || measured.length === 0) {
      return {
        name,
        status: 'unavailable',
        pass: false,
        text: `${name} unavailable in ${runs.length - measured.length}/${runs.length} runs ${thresholdText} ❌`
      };
    }
    const mid = median(measured);
    const worst = Math.max(...measured);
    const pass = mid <= threshold;
    const typical = runs.reduce((closest, run) =>
      Math.abs(run[name]! - mid) < Math.abs(closest[name]! - mid) ? run : closest
    );
    return {
      name,
      status: 'measured',
      median: mid,
      worst,
      threshold,
      pass,
      text: `${name} ${format(name, mid)} median / ${format(name, worst)} worst ${thresholdText} ${pass ? '✅' : '❌'}${sourceSuffix(typical, name)}`
    };
  });

export const summarizeTimings = (runs: readonly BenchmarkRun[]): Timing[] => {
  const names = [...new Set(runs.flatMap((run) => Object.keys(run.timings ?? {})))];
  return names.map((name): Timing => {
    const measured = runs.map((run) => run.timings?.[name]).filter((value): value is number => Number.isFinite(value));
    if (measured.length < runs.length) {
      return {
        name,
        status: 'unavailable',
        pass: false,
        text: `${name} unavailable in ${runs.length - measured.length}/${runs.length} runs ❌`
      };
    }
    const mid = median(measured);
    const worst = Math.max(...measured);
    return {
      name,
      status: 'measured',
      median: mid,
      worst,
      pass: true,
      text: `${name} ${Math.round(mid)}ms median / ${Math.round(worst)}ms worst`
    };
  });
};
