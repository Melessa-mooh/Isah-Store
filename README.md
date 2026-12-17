# Isah Store

Isah Store is a mobile-friendly ordering and store management app for my mama sari-sari store. Customers can use the storefront to plan a pickup, choose cash or *utang* (store credit), and track what they owe. The owner workspace brings orders, stock levels, credit accounts, and payment receipts into one place.

**Project status:** The customer and owner interfaces are implemented and still being polished. Google sign-in has a local server implementation. The Express API handles store transactions using MongoDB. Development mode uses a temporary replica set when no connection string is set.

## Customer features

- **Shop for pickup.** Search the catalog, filter by category, choose a product variant, and add items to a cart that persists across visits.
- **Order with cash or utang.** Review a server-generated quote before submitting an order. Order details show the items, total, payment status, and pickup progress.
- **Manage store credit.** View the approved limit, outstanding balance, available credit, due date, and credit agreements.
- **Track payments.** View configured payment methods, submit a transfer reference and receipt, and check the verification status.
- **Stay in touch with the store.** Suggest products, check gift awards, and read notifications.

## Store owner features

- **Monitor sales and collections.** The dashboard shows net sales and verified collections separately so an utang repayment can be tracked without counting it as another sale.
- **Manage pickups.** Filter orders by customer, date, purchase mode, or pickup status. Open an order to review its items and mark it as preparing, ready, or completed.
- **Review stock.** Check inventory by variant, filter by stock status, and request a restocking plan. The inventory service flags low and critical variants and calculates suggested quantities from owner-defined targets. Priorities currently follow stock thresholds. AI explanations are planned. The owner can download a returned plan as CSV for Excel or Sheets, export JSON, or print and save it as a PDF.
- **Review accounts and receipts.** View customers and credit applications, inspect payment evidence, and confirm or reject a submitted receipt.

## Technology stack

| Layer | Technologies | Role in the project |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite | Builds the customer storefront and owner workspace. |
| Navigation and API data | React Router, TanStack Query | Handles page navigation, fetches records, and refreshes the interface after changes. |
| Interface and charts | Responsive CSS, Inter, React UseAnimations, Lucide, Recharts | Provides shared layouts, accessible controls, icons, and sales charts. |
| Authentication | Node.js middleware, Google OAuth 2.0, HTTP-only session cookies | Handles sign-in and registration in the local app. Sessions use MongoDB with hashed identifiers and expiry. |
| Store API | Node.js, Express, Zod | Validates requests, checks Google sessions and enforces customer and owner roles. |
| Storage | MongoDB replica set | Stores product variants, orders, private payment evidence, stock movements and credit ledger entries. |

## Run the store

With Node.js 22.12 or newer, run npm ci and then npm run dev. Open http://127.0.0.1:5173. The first temporary run downloads MongoDB. Only categories are seeded.

- **Temporary database** — Leave MONGODB_URI empty or run npm run dev:local. Closing the server discards the data. Use test records only.
- **Persistent database** — Copy .env.example to .env.local on a fresh checkout. Set MONGODB_URI to your Atlas or replica set connection string and MONGODB_DB to the database name. Restart npm run dev. A failed connection returns an error so you can fix the configuration.
- **Google access** — Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Register http://127.0.0.1:5173/api/v1/auth/google/callback with Google. Sessions expire after eight hours. Production owners also need an authenticator app.
- **Separate processes** — npm run api listens on loopback port 8080 by default. Run npm run web in a second terminal with API_PROXY_TARGET pointing to that server. Production hosting needs a same-origin proxy for /api/v1 and an SPA fallback.
- **Checks** — npm test runs against an isolated MongoDB replica set. npm run build checks TypeScript and bundles the frontend. GET /api/v1/health checks database connectivity.

## Store API

Owner requests require the Google owner session. For POST and PATCH requests, use the configured app origin. Financial actions require an Idempotency-Key header that stays the same across retries. Amounts use pesos at the API boundary and integer centavos in storage. Reporting days use Manila time.

- POST /api/v1/owner/products accepts name, categoryId, optional description and imageUrl, and a variants array. Each variant needs label, unit, price, stockQty, criticalThreshold and lowThreshold. targetStock is optional.
- POST /api/v1/owner/inventory/adjustments accepts variantId, signed delta and reason.
- POST /api/v1/owner/orders/:id/cash-payment accepts amount, evidenceFileId and note. Upload the receipt first through POST /api/v1/files with purpose PAYMENT_PROOF and a file field.

## Release and operations

See [deployment and workflows](docs/OPERATIONS.md) for owner MFA enrollment, credit and pickup rules, payment instructions, Christmas gifts, PDF delivery previews, optional email and AI, and checks required before serving real customers.

Run `npm run lint`, `npm test`, `npm run build` and `npm run test:browser`. The browser suite uses local Edge on Windows and Playwright Chromium elsewhere. MongoDB integration tests use disposable replicas. The first run can download a large MongoDB binary.


## Store owner access

New accounts start as customers. Sign in with Google and check the full `google:` ID and email at `/api/v1/me` against the existing MongoDB users record. On a trusted server, confirm the target database in `.env.local` and replace SUBJECT with the verified numeric Google ID.

```sh
node --env-file=.env.local server/set-role.mjs google:SUBJECT OWNER
```

Use CUSTOMER to revoke access. Sign in again after changes. Role changes revoke sessions. Existing grants are preserved. GOOGLE_OWNER_SUB no longer grants access. Restrict database writes to trusted administrators and the backend.
