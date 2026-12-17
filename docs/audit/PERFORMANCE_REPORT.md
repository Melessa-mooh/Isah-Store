# Performance baseline

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

**Observed** — Warm local Express API and isolated MongoDB, empty products collection after catalog UI checks. A single client ran ten sequential batches of four concurrent GET /api/v1/products calls. Timed fetch through JSON decoding with performance.now. All 40 returned 200. Sorted nearest-rank p50 **12.06 ms**, p95 **32.86 ms**, maximum **42.46 ms**. This excludes remote network, meaningful inventory volume, frontend rendering and cold startup. No SLA inference.

| Build output | kB | gzip kB |
|---|---:|---:|
| Main JS |396.44|124.04|
| Lazy owner JS |454.63|130.92|
| CSS |23.29|5.09|

Vite 7.3.8 reported 9.49 s for its build and 2,675 transformed modules. The single node:test suite took 4.618 s including setup. Font assets are separate. TypeScript elapsed time was not measured.

**Next measurements** — IS-09. Compare representative catalog and ledger sizes, inventory flattening and monthly aggregates. Profile database plans and response bytes. Measure session checks on focus and route changes, React rerenders, client memory after repeated dialogs, slow upload handling and interrupted payment retry. None of those measurements was made. Set performance budgets with the owner before treating bundle size or latency as a release failure.
