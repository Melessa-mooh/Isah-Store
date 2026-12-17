# Database and transaction review

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

server/database.mjs:16–90 requires a replica set or mongos. Startup creates indexes and category defaults and fills missing role/status fields with CUSTOMER/ACTIVE. Preserve existing grants, review unclassified legacy statuses and compare counts before any production migration. No live database connection or change was made by this audit.

| Domain | Evidence | Result |
|---|---|---|
| Users and scopes | server/store.mjs:11–76, server/set-role.mjs. Google subject ID, active status, database role on protected requests. | Passed T06 for sampled cases. Operator access Blocked. |
| Checkout | server/orders.mjs:46–234 and server/common.mjs:72–115. Server price, agreement check, snapshot transaction, majority write, stock movement, credit ledger and notification. | Passed T11–13. Fault injection Not Tested. |
| Payments | server/payments.mjs:98–283. Payment, debt, ledger and audit use transactional helpers. Replay keys bind account, path and request hash. A partial unique index covers verified method/reference pairs. | Passed T14–15,17. Failed T16. IS-03,05. |
| Queries | server/database.mjs:43–73. Created-time indexes, scoped user/time indexes, quote expiry, variant ID uniqueness. MongoDB driver queries, no SQL service. | SQL Not Applicable. Production query plans Not Tested. IS-09. |
| Evidence | server/payments.mjs:34–69 and server/store.mjs:120–128. Receipts and agreement binaries in separate records, controlled downloads. | Passed T14 for unrelated receipt. Agreement isolation Not Tested dynamically. |

## Recovery gate

IS-07,08. Obtain redacted database role grants, connection encryption policy and access logs. Agree recovery point and recovery time objectives. Restore an encrypted snapshot to an isolated cluster with outbound integrations disabled. Reconcile orders against movements, debt against ledger, verified payments against collections, roles against the approved list and file references against stored objects. Record elapsed time, discrepancies and accountable sign-off. No restore or production privilege assessment was executed.
