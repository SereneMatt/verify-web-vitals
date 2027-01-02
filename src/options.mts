import { Effect, FileSystem, Schema } from 'effect';
import { ChecksNotFound, InvalidOptions } from './errors.mts';
import type { VitalName } from './types.mts';
import { getParsedArguments, getParsedHeaders } from './utils.ts';

export const usage = `Usage: node record.mjs --url <url> --widths <390,1280> --checks <checks.js> [--wait-for <selector>] [--output-file <dir>] [--json <file>] [--height <px>] [--timeout <ms>] [--runs <n>] [--throttle] [--threshold <metric=value,...>] [--exclude <metric,...>] [--record] [--header <name: value>]... [--ignore-https-errors]`;

export interface ContextOptions {
  readonly extraHTTPHeaders?: Record<string, string>;
  readonly ignoreHTTPSErrors?: boolean;
}

export interface Options {
  readonly url: string;
  readonly widths: readonly number[];
  readonly checks: string;
  readonly waitFor: string | undefined;
  readonly outputDirectory: string;
  readonly json: string | undefined;
  readonly height: number;
  readonly timeout: number;
  readonly runs: number;
  readonly throttle: boolean;
  readonly thresholds: Readonly<Record<VitalName, number>>;
  readonly excluded: readonly VitalName[];
  readonly recordVideo: boolean;
  readonly headers: Readonly<Record<string, string>> | null;
  readonly contextOptions: ContextOptions;
}

const invalid = (message: string) => new InvalidOptions({ message: `${message}\n${usage}` });

const rules = {
  runs: ['a whole number of at least 1', Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThan(0))],
  pixels: ['a whole number above 0', Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThan(0))],
  duration: ['a number above 0', Schema.FiniteFromString.check(Schema.isGreaterThan(0))],
  threshold: ['a number of 0 or more', Schema.FiniteFromString.check(Schema.isGreaterThanOrEqualTo(0))]
} as const;

const decodeNumber = (flag: string, raw: string, [rule, schema]: (typeof rules)[keyof typeof rules], shown = raw) =>
  Schema.decodeUnknownEffect(schema)(raw).pipe(Effect.mapError(() => invalid(`--${flag} ${shown} is not ${rule}`)));

const vitalNames: Readonly<Record<string, VitalName>> = {
  lcp: 'LCP',
  inp: 'INP',
  cls: 'CLS',
  'long-task': 'Long task'
};
const defaultThresholds: Readonly<Record<VitalName, number>> = { LCP: 2500, INP: 200, CLS: 0.1, 'Long task': 200 };

const decodeVitalName = (flag: string, key: string) => {
  const name = vitalNames[key.toLowerCase()];
  return name
    ? Effect.succeed(name)
    : Effect.fail(invalid(`--${flag} ${key}: unknown metric, expected lcp, inp, cls or long-task`));
};

const parseThresholds = (raw: string | undefined) =>
  Effect.forEach(raw ? raw.split(',') : [], (entry) => {
    const [key = '', value = ''] = entry.split('=');
    return Effect.all([decodeVitalName('threshold', key), decodeNumber('threshold', value, rules.threshold, entry)]);
  }).pipe(Effect.map((entries) => ({ ...defaultThresholds, ...Object.fromEntries(entries) })));

export const getOptions = Effect.fnUntraced(function* (args: readonly string[]) {
  const values = yield* getParsedArguments(args).pipe(Effect.mapError((error) => invalid(error.message)));
  const { url, widths, checks } = values;
  if (!url || !widths || !checks) {
    return yield* new InvalidOptions({ message: usage });
  }
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(checks).pipe(Effect.orElseSucceed(() => false)))) {
    return yield* new ChecksNotFound({ message: `--checks ${checks} not found\n${usage}` });
  }

  const headers = yield* getParsedHeaders(values.header).pipe(Effect.mapError((error) => invalid(error.message)));
  const hasHeaders = values.header.length > 0;
  return {
    url,
    widths: yield* Effect.forEach(widths.split(','), (width) => decodeNumber('widths', width, rules.pixels)),
    checks,
    waitFor: values['wait-for'],
    outputDirectory: values['output-file'],
    json: values.json,
    height: yield* decodeNumber('height', values.height, rules.pixels),
    timeout: yield* decodeNumber('timeout', values.timeout, rules.duration),
    runs: yield* decodeNumber('runs', values.runs ?? '3', rules.runs),
    throttle: values.throttle,
    thresholds: yield* parseThresholds(values.threshold),
    excluded: yield* Effect.forEach(values.exclude ? values.exclude.split(',') : [], (key) =>
      decodeVitalName('exclude', key)
    ),
    recordVideo: values.record,
    headers: hasHeaders ? headers : null,
    contextOptions: {
      ...(hasHeaders ? { extraHTTPHeaders: headers } : {}),
      ...(values['ignore-https-errors'] ? { ignoreHTTPSErrors: true } : {})
    }
  } satisfies Options;
});
