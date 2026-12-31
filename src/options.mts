import { parseArgs } from 'node:util';
import { Effect, FileSystem, Schema } from 'effect';
import { ChecksNotFound, InvalidOptions } from './errors.mjs';
import type { VitalName } from './types.mjs';

export const usage = `Usage: node record.mjs --url <url> --widths <390,1280> --checks <checks.js> [--wait-for <selector>] [--out <dir>] [--json <file>] [--height <px>] [--timeout <ms>] [--runs <n>] [--throttle] [--budget-lcp <ms>] [--budget-inp <ms>] [--budget-cls <score>] [--budget-long-task <ms>] [--inp-not-applicable] [--no-video] [--reuse-benchmark] [--header <name: value>]... [--timezone <IANA zone>] [--locale <BCP 47>] [--ignore-https-errors] [--hide-consent]`;

export interface ContextOptions {
  readonly extraHTTPHeaders?: Record<string, string>;
  readonly timezoneId?: string;
  readonly locale?: string;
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
  readonly inpNotApplicable: boolean;
  readonly recordVideo: boolean;
  readonly reuseBenchmark: boolean;
  readonly headers: Readonly<Record<string, string>> | null;
  readonly timezone: string | undefined;
  readonly locale: string | undefined;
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

const decodeNumber = (flag: string, raw: string, [rule, schema]: (typeof rules)[keyof typeof rules]) =>
  Schema.decodeUnknownEffect(schema)(raw).pipe(Effect.mapError(() => invalid(`--${flag} ${raw} is not ${rule}`)));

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
          'budget-lcp': { type: 'string', default: '2500' },
          'budget-inp': { type: 'string', default: '200' },
          'budget-cls': { type: 'string', default: '0.1' },
          'budget-long-task': { type: 'string', default: '200' },
          'inp-not-applicable': { type: 'boolean', default: false },
          'no-video': { type: 'boolean', default: false },
          'reuse-benchmark': { type: 'boolean', default: false },
          header: { type: 'string', multiple: true, default: [] },
          timezone: { type: 'string' },
          locale: { type: 'string' },
          'ignore-https-errors': { type: 'boolean', default: false },
          'hide-consent': { type: 'boolean', default: false }
        }
      }).values,
    catch: (error) => invalid(error instanceof Error ? error.message : String(error))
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
  const recordVideo = !values['no-video'];
  return {
    url,
    widths: yield* Effect.forEach(widths.split(','), (width) => decodeNumber('widths', width, rules.pixels)),
    checks,
    waitFor: values['wait-for'],
    out: values.out,
    json: values.json,
    height: yield* decodeNumber('height', values.height, rules.pixels),
    timeout: yield* decodeNumber('timeout', values.timeout, rules.duration),
    runs: yield* decodeNumber('runs', values.runs ?? (recordVideo ? '3' : '1'), rules.runs),
    throttle: values.throttle,
    budgets: {
      LCP: yield* decodeNumber('budget-lcp', values['budget-lcp'], rules.budget),
      INP: yield* decodeNumber('budget-inp', values['budget-inp'], rules.budget),
      CLS: yield* decodeNumber('budget-cls', values['budget-cls'], rules.budget),
      'Long task': yield* decodeNumber('budget-long-task', values['budget-long-task'], rules.budget)
    },
    inpNotApplicable: values['inp-not-applicable'],
    recordVideo,
    reuseBenchmark: values['reuse-benchmark'],
    headers: hasHeaders ? headers : null,
    timezone: values.timezone,
    locale: values.locale,
    hideConsent: values['hide-consent'],
    contextOptions: {
      ...(hasHeaders ? { extraHTTPHeaders: headers } : {}),
      ...(values.timezone ? { timezoneId: values.timezone } : {}),
      ...(values.locale ? { locale: values.locale } : {}),
      ...(values['ignore-https-errors'] ? { ignoreHTTPSErrors: true } : {})
    }
  } satisfies Options;
});
