# Requirements and evidence

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

Baseline: supplied Phase 1 request, sections 1–18, plus README. No separate approved SRS in the checkout. Status applies only to the named assertion. See [test IDs](FUNCTIONAL_TEST_REPORT.md) and [findings](VULNERABILITY_ASSESSMENT.md).

| Requirement | Evidence | Status |
|---|---|---|
| 1 Build and integration baseline | T01–02 | Passed |
| 1 Lint | T03, IS-11 | Blocked |
| 2 Local account defaults, invalidation, expiry | T06,09,28 | Passed |
| 2 Provider login and production cookies | T23, IS-06 | Blocked |
| 3 Owner/customer separation and route restoration | T06–10 | Passed |
| 4 Scoped orders and receipt | T11,14 | Passed |
| 5 API family inventory | API report, T06,11–21 | Passed |
| 6 Deployed network controls | IS-07 | Blocked |
| 7 Dependency baseline | T04, IS-01–02 | Failed |
| 7 Narrow secret pattern check | T05 | Passed |
| 8 Pending transfer, duplicate confirmation, cash API | T14–15,17 | Passed |
| 8 Independent reconciliation with provider | IS-05, T23 | Blocked |
| 8 Walk-in UI | IS-04, T18 | Failed |
| 9.1 No interest on sampled order | T13 | Passed |
| 9.2 Limit check | T13 | Passed |
| 9.3 Partial restoration and overdue restriction | T13 | Passed |
| 9.4 Automatic full restoration | T16, IS-03 | Failed |
| 9.5 Pickup state path | T17 | Passed |
| 9.6 Stock and credit deduction | T11,13 | Passed |
| 9.7 Losing checkout leaves one committed order | T11 | Passed |
| 9.7 Arbitrary transaction failures | T25 | Not Tested |
| 9.8 No personal limit or agreement write route | API report, server/store.mjs:86–151, source only | Passed |
| 10 Last unit, movement history, thresholds | T11–12,19 | Passed |
| 10 Cancellation and reversals | T24, IS-10 | Blocked |
| 11 Receipt access isolation | T14 | Passed |
| 11 Privacy lifecycle and agreement content | IS-08, T25 | Not Tested |
| 12 Deterministic fallback | T19 | Passed |
| 12 AI provider and PDF workflows | T24 | Blocked |
| 13 All interfaces and devices | T25 | Not Tested |
| 14 Small local timing sample | T22 | Passed |
| 15 Architecture map | Architecture review | Passed |
| 16 Formal specialist scans | T26 | Not Tested |
| 17–18 Phase 1 documentation only | Audit index, no application edits | Passed |

Business decisions needed: whether a paid cycle requires renewed agreement, what independent payment match evidence suffices, who may cancel at each pickup state, and which unimplemented features gate initial launch.
