import { parseArgs } from 'node:util';
import { Effect } from 'effect';
import { InvalidOptions, message } from './errors.mts';

export const getParsedArguments = (args: readonly string[]) =>
  Effect.try({
    try: () =>
      parseArgs({
        args: [...args],
        options: {
          url: { type: 'string' },
          widths: { type: 'string' },
          checks: { type: 'string' },
          'wait-for': { type: 'string' },
          'output-file': { type: 'string', default: 'output' },
          json: { type: 'string' },
          height: { type: 'string', default: '900' },
          timeout: { type: 'string', default: '60000' },
          runs: { type: 'string' },
          throttle: { type: 'boolean', default: false },
          threshold: { type: 'string' },
          exclude: { type: 'string' },
          record: { type: 'boolean', default: false },
          header: { type: 'string', multiple: true, default: [] },
          'ignore-https-errors': { type: 'boolean', default: false }
        }
      }).values,
    catch: (error) => new InvalidOptions({ message: message(error) })
  });

export const getParsedHeaders = (raw: readonly string[]) =>
  Effect.forEach(raw, (header, index) => {
    const colon = header.indexOf(':');
    return colon < 1
      ? Effect.fail(new InvalidOptions({ message: `--header ${index + 1} is not in "name: value" form` }))
      : Effect.succeed([header.slice(0, colon).trim(), header.slice(colon + 1).trim()] as const);
  }).pipe(Effect.map(Object.fromEntries<string>));
