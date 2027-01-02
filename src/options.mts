import { parseArgs } from 'node:util';
import { Effect, FileSystem, Schema } from 'effect';
import { ChecksNotFound, InvalidOptions, message } from './errors.mjs';
import type { VitalName } from './types.mjs';

export const usage = `Usage: node record.mjs --url <url> --widths <390,1280> --checks <checks.js> [--wait-for <selector>] [--out <dir>] [--json <file>] [--height <px>] [--timeout <ms>] [--runs <n>] [--throttle] [--budget <metric=value,...>] [--exclude <metric,...>] [--record] [--header <name: value>]... [--ignore-https-errors] [--hide-consent]`;

export interface ContextOptions {
  readonly extraHTTPHeaders?: Record<string, string>;
  readonly ignoreHTTPSErrors?: boolean;
}

export interface Options {
  readonly url: string;
  readonly widths: readonly number[];
  readonly checks: string;
  readonly waitFor: string | undefined;
  readonly out: string;
  readonly json: string | undefined;
  readonly height: number;
  readonly timeout: number;
  readonly runs: number;
  readonly throttle: boolean;
  readonly budgets: Readonly<Record<VitalName, number>>;
  readonly excluded: readonly VitalName[];
  readonly recordVideo: boolean;
  readonly headers: Readonly<Record<string, string>> | null;
  readonly hideConsent: boolean;
  readonly contextOptions: ContextOptions;
}

const invalid = (message: string) => new InvalidOptions({ message: `${message}\n${usage}` });

const rules = {
  runs: ['a whole number of at least 1', Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThan(0))],
  pixels: ['a whole number above 0', Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThan(0))],
  duration: ['a number above 0', Schema.FiniteFromString.check(Schema.isGreaterThan(0))],
  budget: ['a number of 0 or more', Schema.FiniteFromString.check(Schema.isGreaterThanOrEqualTo(0))]
} as const;

const decodeNumber = (flag: string, raw: string, [rule, schema]: (typeof rules)[keyof typeof rules], shown = raw) =>
  Schema.decodeUnknownEffect(schema)(raw).pipe(Effect.mapError(() => invalid(`--${flag} ${shown} is not ${rule}`)));

const vitalNames: Readonly<Record<string, VitalName>> = {
  lcp: 'LCP',
  inp: 'INP',
  cls: 'CLS',
  'long-task': 'Long task'
};
const defaultBudgets: Readonly<Record<VitalName, number>> = { LCP: 2500, INP: 200, CLS: 0.1, 'Long task': 200 };

const decodeVitalName = (flag: string, key: string) => {
  const name = vitalNames[key.toLowerCase()];
  return name
    ? Effect.succeed(name)
    : Effect.fail(invalid(`--${flag} ${key}: unknown metric, expected lcp, inp, cls or long-task`));
};

const parseBudgets = (raw: string | undefined) =>
  Effect.forEach(raw ? raw.split(',') : [], (entry) => {
    const [key = '', value = ''] = entry.split('=');
    return Effect.all([decodeVitalName('budget', key), decodeNumber('budget', value, rules.budget, entry)]);
  }).pipe(Effect.map((entries) => ({ ...defaultBudgets, ...Object.fromEntries(entries) })));

const parseHeaders = (raw: readonly string[]) =>
  Effect.forEach(raw, (header, index) => {
    const colon = header.indexOf(':');
    return colon < 1
      ? Effect.fail(invalid(`--header ${index + 1} is not in "name: value" form`))
      : Effect.succeed([header.slice(0, colon).trim(), header.slice(colon + 1).trim()] as const);
  }).pipe(Effect.map(Object.fromEntries<string>));

const parse = (args: readonly string[]) =>
  Effect.try({
    try: () =>
      parseArgs({
        args: [...args],
        options: {
          url: { type: 'string' },
          widths: { type: 'string' },
          checks: { type: 'string' },
          'wait-for': { type: 'string' },
          out: { type: 'string', default: 'output' },
          json: { type: 'string' },
          height: { type: 'string', default: '900' },
          timeout: { type: 'string', default: '60000' },
          runs: { type: 'string' },
          throttle: { type: 'boolean', default: false },
          budget: { type: 'string' },
          exclude: { type: 'string' },
          record: { type: 'boolean', default: false },
          header: { type: 'string', multiple: true, default: [] },
          'ignore-https-errors': { type: 'boolean', default: false },
          'hide-consent': { type: 'boolean', default: false }
        }
      }).values,
    catch: (error) => invalid(message(error))
  });

export const decodeOptions = Effect.fnUntraced(function* (args: readonly string[]) {
  const values = yield* parse(args);
  const { url, widths, checks } = values;
  if (!url || !widths || !checks) {
    return yield* new InvalidOptions({ message: usage });
  }
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(checks).pipe(Effect.orElseSucceed(() => false)))) {
    return yield* new ChecksNotFound({ message: `--checks ${checks} not found\n${usage}` });
  }

  const headers = yield* parseHeaders(values.header);
  const hasHeaders = values.header.length > 0;
  return {
    url,
    widths: yield* Effect.forEach(widths.split(','), (width) => decodeNumber('widths', width, rules.pixels)),
    checks,
    waitFor: values['wait-for'],
    out: values.out,
    json: values.json,
    height: yield* decodeNumber('height', values.height, rules.pixels),
    timeout: yield* decodeNumber('timeout', values.timeout, rules.duration),
    runs: yield* decodeNumber('runs', values.runs ?? '3', rules.runs),
    throttle: values.throttle,
    budgets: yield* parseBudgets(values.budget),
    excluded: yield* Effect.forEach(values.exclude ? values.exclude.split(',') : [], (key) =>
      decodeVitalName('exclude', key)
    ),
    recordVideo: values.record,
    headers: hasHeaders ? headers : null,
    hideConsent: values['hide-consent'],
    contextOptions: {
      ...(hasHeaders ? { extraHTTPHeaders: headers } : {}),
      ...(values['ignore-https-errors'] ? { ignoreHTTPSErrors: true } : {})
    }
  } satisfies Options;
});
