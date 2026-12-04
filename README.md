# Isah Store

Isah Store is a mobile-friendly ordering and store management app for my mama sari-sari store. Customers can use the storefront to plan a pickup, choose cash or *utang* (store credit), and track what they owe. The owner workspace brings orders, stock levels, credit accounts, and payment receipts into one place.

**Project status:** The customer and owner interfaces are implemented and still being polished. Google sign-in has a local server implementation. Live purchases, inventory updates, and financial records depend on the planned store backend.

## Customer features

- **Shop for pickup.** Search the catalog, filter by category, choose a product variant, and add items to a cart that persists across visits.
- **Order with cash or utang.** Review a server-generated quote before submitting an order. Order details show the items, total, payment status, and pickup progress.
- **Manage store credit.** View the approved limit, outstanding balance, available credit, due date, and credit agreements.
- **Track payments.** View configured payment methods, submit a transfer reference and receipt, and check the verification status.
- **Stay in touch with the store.** Suggest products, check gift awards, and read notifications.

## Store owner features

- **Monitor sales and collections.** The dashboard shows net sales and verified collections separately so an utang repayment can be tracked without counting it as another sale.
- **Manage pickups.** Filter orders by customer, date, purchase mode, or pickup status. Open an order to review its items and mark it as preparing, ready, or completed.
- **Review stock.** Check inventory by variant, filter by stock status, and request a restocking plan. The planned inventory service flags low and critical variants and calculates suggested quantities from owner-defined targets. AI helps prioritize those items and explain the recommendations. The owner can download a returned plan as CSV for Excel or Sheets, export JSON, or print and save it as a PDF.
- **Review accounts and receipts.** View customers and credit applications, inspect payment evidence, and confirm or reject a submitted receipt.

## Technology stack

| Layer | Technologies | Role in the project |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite | Builds the customer storefront and owner workspace. |
| Navigation and API data | React Router, TanStack Query | Handles page navigation, fetches records, and refreshes the interface after changes. |
| Interface and charts | Responsive CSS, Inter, React UseAnimations, Lucide, Recharts | Provides shared layouts, accessible controls, icons, and sales charts. |
| Authentication | Node.js middleware, Google OAuth 2.0, HTTP-only session cookies | Handles sign-in and registration in the local app. Sessions currently live in server memory. |
| Planned store backend | Java, Spring Boot, Spring Security, Spring Data JPA | Will enforce permissions and business rules for checkout, inventory, credit, and payments. |
| Planned data storage | MySQL, Flyway, private file storage | Will persist store records, version the database schema, and protect receipts and signed agreements. |

## Still in development

The next major step is connecting the screens to persistent store services under `/api/v1`. Checkout needs to update the order, stock, and credit balance together. Payment verification needs to record a repayment exactly once. Until those services are available, the storefront can be explored locally and data-dependent screens show a service message.

Other planned work includes product and stock editing, credit approval and agreement signing, payment reversals, and further mobile and accessibility polish.
