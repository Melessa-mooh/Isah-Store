# Approval queue

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

No fixes applied. Use the [finding register](VULNERABILITY_ASSESSMENT.md) for evidence and closure checks. Approval is required before modifying code or configuration.

| Order | IDs | Proposed owner | Acceptance gate |
|---|---|---|---|
| 1 | IS-01,02 | Backend maintainer | Test patched packages in isolated branch. Verify Node compatibility, native image transforms, database transactions, build and advisory output. Keep previous lockfile available for rollback. |
| 2 | IS-03 | Store owner and backend | Approve settlement and agreement policy. Add failing regression first, implement atomic transition, reconcile existing settled accounts read-only before proposing migration. |
| 3 | IS-04,05 | Store owner and frontend/backend | Approve payment match process. Exercise cash evidence through UI and independent online review, rejection, replay and reconciliation. |
| 4 | IS-06,07,08 | Operations and privacy lead | Obtain provider assurance, deployment controls, recovery results and approved data policy before real customers. |
| 5 | IS-09,10,11 | Product and engineering | Agree scope, measure representative workloads, prioritize missing lifecycle operations and automate baseline checks. |

For each approved change, keep migrations reversible where possible. Do not roll back by deleting ledger records. Phase 4 must repeat affected cases, all baseline checks, browser regressions and dependency review. Phase 5 should record commit IDs, evidence, exceptions and residual risk with owner sign-off.
