import { parseArgs } from 'node:util';
import { Effect, Schema } from 'effect';
import { InvalidOptions, message } from './errors.mjs';
export const usage = `Usage: node record.mjs --url <url> --widths <390,1280> --checks <checks.js> [--wait-for <selector>] [--output-file <dir>] [--json <file>] [--height <px>] [--timeout <ms>] [--runs <n>] [--throttle] [--threshold <metric=value,...>] [--exclude <metric,...>] [--record] [--header <name: value>]... [--ignore-https-errors]`;
const getInvalidOptions = (message) => new InvalidOptions({ message: `${message}\n${usage}` });
export const getParsedArguments = (args) => Effect.try({
    try: () => parseArgs({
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
    catch: (error) => getInvalidOptions(message(error))
});
export const getParsedHeaders = (raw) => Effect.forEach(raw, (header, index) => {
    const colon = header.indexOf(':');
    return colon < 1
        ? Effect.fail(getInvalidOptions(`--header ${index + 1} is not in "name: value" form`))
        : Effect.succeed([header.slice(0, colon).trim(), header.slice(colon + 1).trim()]);
}).pipe(Effect.map(Object.fromEntries));
const rules = {
    runs: ['a whole number of at least 1', Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThan(0))],
    pixels: ['a whole number above 0', Schema.FiniteFromString.check(Schema.isInt(), Schema.isGreaterThan(0))],
    duration: ['a number above 0', Schema.FiniteFromString.check(Schema.isGreaterThan(0))],
    threshold: ['a number of 0 or more', Schema.FiniteFromString.check(Schema.isGreaterThanOrEqualTo(0))]
};
export const decodeNumber = (flag, raw, rule, shown = raw) => {
    const [description, schema] = rules[rule];
    return Schema.decodeUnknownEffect(schema)(raw).pipe(Effect.mapError(() => getInvalidOptions(`--${flag} ${shown} is not ${description}`)));
};
const vitalNames = {
    lcp: 'LCP',
    inp: 'INP',
    cls: 'CLS',
    'long-task': 'Long task'
};
const defaultThresholds = { LCP: 2500, INP: 200, CLS: 0.1, 'Long task': 200 };
export const decodeVitalName = (flag, key) => {
    const name = vitalNames[key.toLowerCase()];
    return name
        ? Effect.succeed(name)
        : Effect.fail(getInvalidOptions(`--${flag} ${key}: unknown metric, expected lcp, inp, cls or long-task`));
};
export const getParsedThresholds = (raw) => Effect.forEach(raw ? raw.split(',') : [], (entry) => {
    const [key = '', value = ''] = entry.split('=');
    return Effect.all([decodeVitalName('threshold', key), decodeNumber('threshold', value, 'threshold', entry)]);
}).pipe(Effect.map((entries) => ({ ...defaultThresholds, ...Object.fromEntries(entries) })));
