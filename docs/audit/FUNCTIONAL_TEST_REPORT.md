# Functional evidence

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

17 Dec 2026 · ef6765a · Windows, Node 22.20.0, temporary MongoDB replica set. One baseline node:test suite and ad hoc in-memory extensions using the same fixtures. Edge used the Vite frontend on loopback, real backend session cookies issued for synthetic identities and no Google exchange. All payment amounts below are synthetic pesos. Rows are grouped checks, not individual assertions.

| ID | Status | Check and observation |
|---|---|---|
| T01 | Passed | npm test, 1 suite, 1 test, 0 failures, 4.618 s total. |
| T02 | Passed | npm run check and npm run build, 2,675 modules. |
| T03 | Blocked | No lint script. --if-present skipped it. |
| T04 | Failed | npm audit reported three affected dependency entries. IS-01–02. |
| T05 | Passed | Limited local pattern scan, no matching tracked or built secrets. See security report for limits. |
| T06 | Passed | Registration strips requested role, legacy role defaults, existing owner retained. Logout invalidates session. Anonymous dashboard 401, customer owner calls 403, role patch unavailable, revoked owner denied. |
| T07 | Passed | 94 route helper comparisons across two roles, guest URLs, account mismatch, invalid remembered paths, unknown owner routes and customer pages. |
| T08 | Passed | Browser guest redirects from dashboard, owner, inventory, profile, orders, payments and credit. More had no owner link. Customer direct login, signin, register and owner URLs restored dashboard. Store query restored. Owner signin restored owner page. External remembered destination fell back internally. |
| T09 | Passed | Browser sign-out followed by Back and Forward stayed signed out. /me returned 401. Cookie removal before owner navigation returned signin. |
| T10 | Passed | Category hierarchy, positioning, Escape, outside click, keyboard and pointer selection, URL and reload at 1440, 768, 390 px wide by 840. Order status submission and owner modal disabled option, Escape and form value checked. |
| T11 | Passed | Final stock unit, two concurrent customers, one 201 and one 409. One order, stock zero, same-key replay returned original. Other customer order unavailable. |
| T12 | Passed | Variant editing, invalid thresholds, stale version, historical price and adjustment replay checked by store.test.mjs. One delivery movement. |
| T13 | Passed | Active agreement, purchase 12.35 produced debt 12.35 with no interest added. Further over-limit quote unavailable. Partial repayment restored usable 12.90 of 20. Overdue fixture returned zero usable. |
| T14 | Passed | GCash synthetic PNG upload, unrelated download 404, pending proof did not change balance. Two same-key confirmations returned 200 with one repayment. Sales 24.70 and collections 5.25. |
| T15 | Passed | Bank transfer negative amount 400, excess by 0.01 returned 409. Exact remaining payment moved PENDING to VERIFIED. |
| T16 | Failed | Full repayment returned 20 available and 0 usable with zero debt. IS-03. |
| T17 | Passed | Owner cash API moved pickup to PREPARING and READY. Unpaid completion 409, absent evidence 400, synthetic receipt payment 200, completion 204. |
| T18 | Failed | Owner cash collection UI connection absent on source review. IS-04. |
| T19 | Passed | Critical/low thresholds 1/3, target 8. Quantities 0,1,2,3,4 produced critical, critical, low, low, healthy. AI requested, suggested 8,7,6,5 and omitted healthy. CSS mappings reviewed, not pixel-tested. |
| T20 | Passed | Suggestion POST 201 and one result in owner list. Gifts, agreements, both notification lists, customers, credit applications and payment methods returned 200. Read smoke only. |
| T21 | Passed | Sales, collections and inventory CSV endpoints returned 200. Contents not independently reconciled. |
| T22 | Passed | 40 local catalog reads returned 200. See performance report. |
| T23 | Blocked | Live Google consent, real provider reconciliation, Atlas policies and deployment checks outside isolated scope. |
| T24 | Blocked | Missing cancellation, stock reversal, credit onboarding, agreement creation, gift administration, settings, AI provider and PDF import. IS-10. |
| T25 | Not Tested | Every button, all dropdown instances, touch devices, offline recovery, protected reload frame capture, notification marking, agreement PDF content, invalid image corpus, every checkout rollback and extended concurrency. |
| T26 | Not Tested | Offensive testing, credential attacks, formal SAST/DAST, specialist secret scanner, exhaustive component and transitive dependency maintenance review. |
| T27 | Not Applicable | Local password hashing, SQL engine and payment webhooks absent. |
| T28 | Passed | Direct session helper check at the exact eight-hour expiration instant returned no account. Prior local check on the same session implementation, repeated for this report. |

For repeatability, npm test covers only the committed integration scenario. The browser, timing and additional financial checks used temporary harnesses. No audit harness or fixtures were installed in the application.
