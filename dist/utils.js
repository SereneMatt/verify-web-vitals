import { createHash } from 'node:crypto';
export const createBenchmarkId = (options, width) => JSON.stringify({
    url: options.url,
    width,
    height: options.height,
    waitFor: options.waitFor ?? null,
    runs: options.runs,
    throttle: options.throttle,
    timezone: options.timezone ?? null,
    locale: options.locale ?? null,
    headers: options.headers ? createHash('sha256').update(JSON.stringify(options.headers)).digest('hex') : null
});
