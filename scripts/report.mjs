import { Console, Effect, FileSystem } from 'effect';
const rowFailed = ({ results, vitals, timings }) => {
    const outcomes = Object.values(results);
    return (outcomes.length === 0 ||
        outcomes.some(({ pass }) => pass !== true) ||
        [...vitals, ...timings].some((measurement) => measurement.pass === false));
};
export const writeReport = Effect.fnUntraced(function* (file, rows) {
    const report = {
        recordedAt: new Date().toISOString(),
        pass: !rows.some(rowFailed),
        widths: rows.map(({ width, conditions, results, vitals, timings }) => ({
            width,
            conditions,
            checks: Object.entries(results).map(([name, { pass, detail }]) => ({ name, pass, detail })),
            vitals: vitals.map(({ text, ...vital }) => vital),
            timings: timings.map(({ text, ...timing }) => timing)
        }))
    };
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(file, `${JSON.stringify(report, null, 2)}\n`).pipe(Effect.orDie);
});
export const printReport = Effect.fnUntraced(function* (rows) {
    let failed = false;
    let printed;
    for (const { width, results, vitals, timings, videoPath, screenshotPath, conditions } of rows) {
        if (conditions !== printed) {
            yield* Console.log(conditions);
            printed = conditions;
        }
        const entries = Object.entries(results);
        failed ||=
            entries.length === 0 ||
                entries.some(([, { pass }]) => pass !== true) ||
                vitals.some((vital) => vital.pass === false);
        yield* Console.log(entries.length === 0 ? `${width}px  no results ❌` : `${width}px`);
        for (const [key, { pass, detail }] of entries) {
            yield* Console.log(`       ${pass === true ? '✅' : '❌'} ${key}${detail === undefined ? '' : ` — ${detail}`}`);
        }
        for (const measurement of [...vitals, ...timings]) {
            yield* Console.log(`       ${measurement.text}`);
        }
        for (const file of [videoPath, screenshotPath]) {
            if (file) {
                yield* Console.log(`       ${file}`);
            }
        }
    }
    return failed;
});
