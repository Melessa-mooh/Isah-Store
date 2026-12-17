# Architecture review

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

The application is a modular monolith. src/app composes React 19, TypeScript, React Router and TanStack Query. src/features contains account, catalog, cart, orders, payments and owner slices. src/shared handles HTTP, UI and the dropdown. Vite builds separate owner code. Express 5 composes feature routers over a MongoDB driver and Zod validation. Sharp and Multer process evidence. No separate payment gateway, AI runtime, SQL server or background worker was observed.

- Central session gate and server middleware separate navigation from authorization. Keep this boundary. server/store.mjs also owns account registration, generic collections, agreements, suggestions and notifications. Introduce feature-owned response contracts incrementally as these workflows grow.
- server/common.mjs centralizes transactions and replay. server/orders.mjs computes usable credit while server/payments.mjs changes cycle state. IS-03 needs a shared, tested eligibility rule across these slices.
- The owner inventory dialog contains several workflows, and the order page has no cash evidence action. Add focused form components in existing slices, preserving the glass controls. IS-04,11.
- src/features/owner/owner.tsx:70 and src/app/styles.css:100 map threshold statuses to named colors. server/catalog.mjs:253–290 computes replenishment without an external model. Future AI explanations should receive only necessary inventory fields, have bounded time and cost, and never authorize writes. Treat document text as data. Verify deterministic quantities independently. See [OWASP GenAI guidance](https://genai.owasp.org/llm-top-10/).
- Category defaults are startup seed data. The displayed hierarchy uses stored parents. Test identities and amounts belong to the isolated suite. No production mock login was used.

No tracked AGENTS.md, separate architecture document or approved SRS was present at the reviewed root. README and the supplied audit rules were the reference baseline. No exhaustive circular dependency, duplication or dead-code analysis was completed. No architecture changes made.
