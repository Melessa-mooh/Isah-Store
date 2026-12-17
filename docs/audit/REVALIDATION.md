# Remediation and revalidation · 17 December 2026

**Release decision — hold production.** This supersedes the Phase 1 status in the twelve baseline documents. Scope was approved for repository changes including both cancellation cases and all listed feature families. The local baseline was ef6765a. No production data, credentials, cloud configuration, mail delivery or real payments were changed. No live deployment or formal penetration test.

## Finding disposition

Five findings closed at the local acceptance level. Six have code or procedure changes with external verification or further acceptance outstanding. Historical line numbers refer to the baseline.

| ID | Status | Implementation and remaining evidence |
|---|---|---|
| IS-01 | Resolved locally | MongoDB 7.10.1 shared with memory-server-core 12.0.0. npm audit clear. Replica set test passed. |
| IS-02 | Resolved locally | Sharp 0.35.6 loaded and processed synthetic images. Audit clear. Verify target platform native binaries during deployment. Windows reported a locked obsolete DLL during npm cleanup. Restart old processes before using the new install. |
| IS-03 | Resolved locally | server/orders.mjs, payments.mjs and store.mjs keep eligible revolving credit available, including legacy zero-balance settled lines with valid terms. The suite confirmed 20 usable after full payment, successful new quote, and zero usable for invalid agreement or overdue state. No blanket due-date reset. |
| IS-04 | Resolved locally | src/features/orders/cash-payment.tsx accepts receipt, exact amount, note and acknowledgment at READY. Browser verified recording and completion. Server rejected missing evidence and duplicate collection. |
| IS-05 | Partially resolved | server/payments.mjs and the review dialog require matching reference, amount and owner statement confirmation. Tests rejected missing or mismatched input. Existing unique reference protection and replay test pass. The owner still needs to check the actual receiving account. No automatic provider verification. |
| IS-06 | Partially resolved | server/google-auth.mjs persists hashed session keys and single-use OAuth attempts with TTL. Production owner sign-in requires an authenticator challenge. Tests passed for expired, pending, rotated and replayed sessions. Verify real enrollment, provider callback, failover, clock sync and recovery. |
| IS-07 | Partially resolved | server/store.mjs, index.mjs and database.mjs add Helmet, security headers, upload and API request budgets, HTTPS production configuration checks and indexes. Header checks passed. Edge, network, Atlas permissions, backups and restore drill are still blocked. |
| IS-08 | Partially resolved | Purpose notices, authenticated media and PDF access, removal of reviewed identity photos, expiry of unused receipts and import previews, and reduced response fields. Privacy lead approval for terms, legal basis, incomplete applications, accounting holds, deletion and backup schedules remains open. |
| IS-09 | Partially resolved | Paged lists with UI controls, indexed reads, database aggregation for dashboard credit and stock. Full exports and restock batches still read all applicable stock. Representative volume and memory testing remain outstanding. |
| IS-10 | Partially resolved | Added credit requests, photo review, signed PDFs, owner-configurable receiving details, cancellation and reversal, Christmas stars and pickup, email outbox, optional anonymous AI reason codes and reviewed PDF stock receipts. Live provider checks and complete UI acceptance remain open. No completed-sale refunds or automated renewal. |
| IS-11 | Resolved locally | ESLint, reusable browser suite and CI workflow added, unused notice removed. Local checks passed. Hosted workflow not run. |

## Revalidation evidence

- **Passed** — npm audit returned zero known vulnerabilities after the final dependency installation. This is a registry snapshot, not a guarantee. The local pattern scan covered 73 working-tree and compiled text files. Its only hit was a blank .env.example assignment followed by another variable name. No secret values were printed or rotated.
- **Passed** — npm run lint and TypeScript via npm run build. Vite built 2,679 modules in 13.04 seconds. Main JS 126.12 kB gzip and owner JS 132.37 kB gzip.
- **Passed** — npm test reported 9 passing tests including the parent integration test and seven nested cases plus a standalone AI contract test. Total 8.13 seconds on that run. Isolated MongoDB 8.3.16. The AI contract uses a local test double and exercises rejection of incorrect codes, no free text sent, failure fallback and immutable quantities.
- **Passed** — npm run test:browser in Edge. 94 navigation decisions plus guest, customer and owner flows, logout history, selection and refresh at 1440/768/390 widths, dialog behavior, application entry, campaign creation, award, collection and cash pickup. Browser fixtures use actual session storage with synthetic identities. Google consent and real MFA device enrollment were not exercised.
- **Passed** — 40 warm loopback empty catalog requests, concurrency four. Final p50 18.75 ms, p95 41.52 ms, max 46.32 ms. Higher than the previous small sample. No performance improvement or production capacity is inferred.
- **Blocked** — live Google, OpenAI, SMTP, receiving account reconciliation, deployment controls and restoration evidence. No provider secrets required for tests.
- **Not Tested** — exhaustive accessibility, real devices, production volumes, every failure path, all document layouts, external security review, legal validity and real provider end-to-end testing.

## Remaining gates

Follow [deployment and recovery instructions](../OPERATIONS.md). Apply code and indexes in staging first. Evaluate representative names and uploaded signature images, agreement wording, and the identity review procedure. The PDF records an acceptance image and time, not cryptographic certification. Verify the receiving account independently and require operational sign-off for real funds. Confirm budget and data-sharing policy before enabling optional AI. Restrict PDF imports to the documented delivery template. No inventory changes occur until owner confirmation. Preserve transactional history on rollback.
