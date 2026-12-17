# API control inventory

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

Base /api/v1. Source inspection by family, not an endpoint-by-endpoint penetration test. T numbers refer to the [functional evidence](FUNCTIONAL_TEST_REPORT.md). Routes without a listed runtime result are Not Tested dynamically. Concrete scopes below expand the generated paths.

| Scope and method | Paths | Source and evidence |
|---|---|---|
| Browser identity GET | /auth/google, /auth/google/callback | server/google-auth.mjs:18–141. Random state, flow cookie, PKCE, single-use attempt, expiry, fixed Google endpoints and verified userinfo email. No local password or ID-token validation flow. T23 |
| Session POST, GET | /auth/logout, /me respectively | server/google-auth.mjs:47–62, server/store.mjs:76. T06–09 |
| Public GET | /health, /categories, /products | server/store.mjs:78, server/catalog.mjs:78–99. T10–12,22. Health not separately exercised. |
| Signed-in GET | /me/credit, /me/agreements, /me/agreements/:id/download, /me/gifts, /me/recommendations, /me/notifications | server/store.mjs:86–151. Identity-based filters. T13,16,20,25 |
| Signed-in POST | /recommendations, /orders/quote, /orders | server/store.mjs:102, server/orders.mjs:98–234. Server pricing, quote ownership and transactional checkout. T11,13,20 |
| Signed-in POST and GET | POST /files, /payments, /payments/:id/proof. GET /files/:id/download, /payment-methods | server/payments.mjs:34–175. Scoped evidence and cycle, owner review. T14–15,20 |
| Dual scopes | GET /{me,owner}/orders, /{me,owner}/orders/:id, /{me,owner}/payments. PATCH /{me,owner}/notifications/:id/read | server/orders.mjs:236–251, server/payments.mjs:85, server/store.mjs:153. T06,11,25 |
| Owner GET | /owner/{customers,credit/applications,notifications,recommendations} | server/store.mjs:129–151. T06,20 |
| Owner catalog | POST /owner/{categories,products,inventory/adjustments,inventory/restock-plan}. PATCH /owner/variants/:id. GET /owner/variants/:id/movements, /owner/inventory | server/catalog.mjs:100–290. T06,12,19 |
| Owner workflow | PATCH /owner/orders/:id/status. POST /owner/orders/:id/cash-payment, /owner/payments/:id/{confirm,reject} | server/orders.mjs:252, server/payments.mjs:176,245. T14–18. Reject not exercised. |
| Owner GET | /owner/dashboard, /owner/reports/{sales,inventory,collections} | server/reports.mjs:74–105. T14,21 |

## Control interpretation

- API1, API2 and API5 — server/store.mjs:47–76 resolves active database roles, applies an owner prefix guard and checks browser origin on writes. Owner can use personal routes. Session ID is opaque. No browser role grant. Tests sample object isolation, not every record type.
- API3 — Zod input schemas and selected identity fields are present. Review response field contracts before widening documents. Public catalog currently includes variant fields via server/catalog.mjs:36–45. Confirm business visibility of quantities and thresholds.
- API4 and API6 — 128 KB JSON limit, separate upload limits and transaction replay controls. See IS-05,07,09. No production throttling evidence.
- API7 and API10 — Google endpoints are fixed and timed. Image URLs, provider policies and responses require deployment review. No external AI calls found in the restock handler.
- API8 and API9 — see network report. Unknown store endpoints return 404. Validation and duplicate errors map to controlled messages. No exhaustive method, injection, script execution or CSRF test performed.

Reference: [OWASP API Security Project](https://owasp.org/www-project-api-security/).
