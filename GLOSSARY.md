# UI Verification

UI verification combines performance measurements with visual evidence of a page's acceptance criteria.

## Language

**Benchmark run**:
A performance measurement of a journey without a visible verification overlay or video recording. Also called a clean run.

**Evidence run**:
A journey that displays acceptance-check results and the measurements from benchmark runs as visual evidence.

**Journey**:
The sequence of page interactions used for both performance measurement and acceptance checks.

**Check**:
An acceptance criterion the journey asserts about the page, such as a heading being present.

**Threshold**:
The maximum median value that passes for a vital. Each vital has a default threshold the user can override. A single benchmark run without a video shows it but does not apply it.

**Runner failure**:
A run that could not decide pass or fail, such as bad options, a missing checks file or a browser that would not launch. A benchmark run that fails only leaves its vitals unavailable.

**Timing**:
A duration the journey measures and records with `verify.timing`. Each benchmark run records one, and the report gives the median and worst. Unlike a vital, it has no threshold.

**Long task**:
The most main-thread work in one Long Animation Frame in a journey, load included: the frame's blocking duration plus 50ms. A frame held open only by render-blocking downloads has no blocking duration, so it is not a Long task however long it lasts. Printed with the frame's top scripts by invoker or source URL.

**Not applicable**:
An explicit exclusion of a metric that does not apply to the chosen journey. It is distinct from a required measurement being unavailable.
