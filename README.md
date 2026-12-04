# Isah Store

Original responsive React interface for the Isah Store customer and store-owner workspaces.

## Run locally

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. The customer storefront is at `/` and the owner workspace is at `/owner`. The Vite server proxies `/api/v1` to `http://localhost:8080` by default. Set `API_PROXY_TARGET` in a local `.env` file to use a different service. For production, serve `dist/` with an index fallback for app routes and use a same-origin reverse proxy for `/api/v1`.

`npm run build` checks TypeScript and emits the production frontend.

## API integration

This repository contains the frontend. The original ZIP specifies a separate Spring Boot service and gives route names without complete response schemas. The TypeScript types in each feature record the response fields the frontend expects. Confirm those fields, supported filter parameters, the Spring Security CSRF cookie, and mutation payloads against the implemented service before using these flows for live transactions. With no backend, the public storefront renders and shows a service error for data requests.

Prices, stock, customer information, notification counts, and reports come from the API. The browser cart stores only variant IDs and quantities. Checkout uses a server quote and an idempotency key. Payment verification and financial posting belong to the API. Sign-in and role checks in the frontend control navigation, and the API must independently authorize all protected operations.

The initial interface covers catalog search, variant selection, cart and cash-at-pickup/Utang checkout, order tracking, receipt submission and review, credit statements and agreement download, suggestions, gifts, notifications, inventory visibility, restock planning, and owner analytics. Verification/recovery, credit approval and agreement capture, catalog and inventory editing, order cancellation and reversals, owner cash evidence recording, and provider setup remain outside the initial interface.


## Google sign-in

Sign-in and registration both use Google. In Google Cloud, create an OAuth client of type Web application and authorize the exact redirect URI below.

    http://127.0.0.1:5173/api/v1/auth/google/callback

Copy the Google settings from .env.example into .env.local, enter the client ID and secret there, and restart Vite. Keep the secret server-side. For a consent screen in testing, add the intended Google accounts as test users. Customers are identified by their verified Google subject. Set GOOGLE_OWNER_SUB to the store owner's Google subject to grant owner access.

The local Vite server and Vite preview install the authentication middleware. Sessions expire after eight hours and restart clears them. A static deployment requires mounting the middleware (or equivalent routes) on the application server and integrating its session with the store API.
