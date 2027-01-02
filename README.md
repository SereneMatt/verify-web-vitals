# verify-web-vitals

A tool to help agents record LCP, INP, CLS and the longest main-thread task.

https://github.com/user-attachments/assets/ab91bc92-d61b-4833-b5ec-e2feddec6bcb

---

## When To Use This Tool

When you would like to verify functional requirements along with Core Web Vitals

## Installation

Choose your agent below, then ask it to verify a page. For example:

> Use verify-web-vitals to check that LCP stays under 2.5 seconds at 390px on https://your-site.com.

### Codex

Run in your terminal:

```sh
codex plugin marketplace add SereneMatt/verify-web-vitals
codex plugin add serenematt@smatt-tools
```

In Codex, type `$` and select the `verify-web-vitals` skill from the `serenematt` plugin.

### Claude Code

Copy the [`verify-web-vitals`](./skills/verify-web-vitals) skill folder into `~/.claude/skills/` for personal use or `.claude/skills/` in your project. Start your request with `/verify-web-vitals`.

### Other agents

Copy the entire [`verify-web-vitals`](./skills/verify-web-vitals) folder into your agent's skills directory. For agents that support `.agents/skills/`, the project path is `.agents/skills/verify-web-vitals/SKILL.md`.

## Quick Start

The runner needs a list of things to verify. Save this as `checks.js`:

```js
(verify) => {
  verify.check('page has a heading', () => {
    const h1 = document.querySelector('h1');
    return { pass: !!h1, detail: h1?.textContent.trim() ?? 'no h1' };
  });

  return async () => {
    await verify.pause(3000);
  };
};
```

With the package installed locally, add `/** @param {import('@serenematt/verify-web-vitals').Verify} verify */` above the function for editor types.

Then run:

```bash
npx --yes github:SereneMatt/verify-web-vitals#v0.2.0 \
  --url https://your-site.com \
  --widths 390,1440 \
  --checks ./checks.js \
  --wait-for h1 \
  --throttle \
  --exclude inp \
  --runs 1
```

- `--throttle` emulates Lighthouse's mobile network and CPU.
- `--wait-for` must match an element on the page, or the run waits and fails.

With one benchmark run and no `--record` (a dry run), vitals show no ✅ or ❌. Only checks set the exit code. Drop `--runs 1` (3 runs) or add `--record` to apply thresholds and require all applicable vitals.

## Core Web Vitals

Override the maximum median that passes for a metric with `--threshold lcp=2500,cls=0.1`. Metrics you omit keep their defaults.

| Metric    | Default threshold |
| --------- | ----------------- |
| LCP       | ≤ 2500 ms         |
| INP       | ≤ 200 ms          |
| CLS       | ≤ 0.1             |
| Long task | ≤ 200 ms          |

It is the longest [Long Animation Frame](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongAnimationFrameTiming), load included, so it catches hydration and third-party script work that no interaction overlaps. The 200 ms default matches INP's "good" threshold: a task that long delays any input that lands during it past that threshold.

The LCP line identifies the element and its resource URL when available, followed by TTFB, load delay, load time and render delay from the run closest to the median.

Without `--record`, a run prints each check's measured value and saves `<width>px.png`. Add `--record` to save `<width>px.webm` instead. Set the directory with `--output-file <dir>` (default: `output`).

To read a frame back from a recording:

```bash
npx --yes -p github:SereneMatt/verify-web-vitals#v0.2.0 verify-web-vitals-frame output/390px.webm end final.png
```

## License

[MIT](./LICENSE)

---

Full skill contract, check authoring rules, runner options, and reporting requirements live in [SKILL.md](./skills/verify-web-vitals/SKILL.md).
