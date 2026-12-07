# verify-web-vitals

A tool to help agents record LCP, INP, CLS and the longest main-thread task alongside functional checks.

https://github.com/user-attachments/assets/eb4dbbc8-9e6a-4405-8102-f5ba9d2948cd

---

## When to use this tool

When you would like to

- verify functional requirements, or
- measure Core Web Vitals

## How To Install

Copy [`skills/verify-web-vitals`](./skills/verify-web-vitals) into your agent's skills folder, then ask your agent to run the `verify-web-vitals` skill.

The repository is also a plugin marketplace:

```text
/plugin marketplace add SereneMatt/verify-web-vitals
/plugin install verify-web-vitals@serenematt
```

## How To Use

```bash
npx --yes github:SereneMatt/verify-web-vitals#v0.1.0 \
  --url https://your-site.com \
  --widths 390,719,720,1440 \
  --checks ./checks.js \
  --wait-for '[data-ready]' \
  --out ./output
```

The first run downloads the Chromium build the runner is pinned to, once per machine.

## Core Web Vitals

Measured from **benchmark runs** of the exact same user journey:

| Metric | Good (default budget) |
| ------ | --------------------- |
| LCP    | ≤ 2500 ms             |
| INP    | ≤ 200 ms              |
| CLS    | ≤ 0.1                 |

The longest main-thread task, which the web-vitals library does not measure, is measured on the same benchmark runs:

| Metric    | Good (default budget) |
| --------- | --------------------- |
| Long task | ≤ 200 ms              |

It is the longest [Long Animation Frame](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongAnimationFrameTiming), load included, so it catches hydration and third-party script work that no interaction overlaps. The 200 ms default matches INP's "good" threshold: a task that long delays any input that lands during it past that threshold. Pass `--budget-long-task 50` for the spec's definition of a long task.

Add `--no-video` for a dry run: it prints each check's measured value and saves `<out>/<width>px.png`.

To read a frame back from a recording:

```bash
npx --yes -p github:SereneMatt/verify-web-vitals#v0.1.0 verify-web-vitals-frame output/390px.webm end final.png
```

## Requirements

- Node.js 22 or later

## License

[MIT](./LICENSE)

---

Full skill contract, check authoring rules, runner options, and reporting requirements live in [SKILL.md](./skills/verify-web-vitals/SKILL.md).
