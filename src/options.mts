import { Effect, FileSystem } from 'effect';
import { ChecksNotFound, InvalidOptions } from './errors.mts';
import type { VitalName } from './types.mts';
import {
  decodeNumber,
  decodeVitalName,
  getParsedArguments,
  getParsedHeaders,
  getParsedThresholds,
  usage
} from './utils.ts';

export { usage };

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

// See https://effect.website/docs/v4/api/effect/Effect#fnUntraced
export const getOptions = Effect.fnUntraced(function* (args: readonly string[]) {
  const values = yield* getParsedArguments(args);
  const { url, widths, checks } = values;
  if (!url || !widths || !checks) {
    return yield* new InvalidOptions({ message: usage });
  }
  const fs = yield* FileSystem.FileSystem;
  if (!(yield* fs.exists(checks).pipe(Effect.orElseSucceed(() => false)))) {
    return yield* new ChecksNotFound({ message: `--checks ${checks} not found\n${usage}` });
  }

  const headers = yield* getParsedHeaders(values.header);
  const hasHeaders = values.header.length > 0;
  return {
    url,
    widths: yield* Effect.forEach(widths.split(','), (width) => decodeNumber('widths', width, 'pixels')),
    checks,
    waitFor: values['wait-for'],
    outputDirectory: values['output-file'],
    json: values.json,
    height: yield* decodeNumber('height', values.height, 'pixels'),
    timeout: yield* decodeNumber('timeout', values.timeout, 'duration'),
    runs: yield* decodeNumber('runs', values.runs ?? '3', 'runs'),
    throttle: values.throttle,
    thresholds: yield* getParsedThresholds(values.threshold),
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
