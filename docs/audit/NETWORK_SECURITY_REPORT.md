# Network and deployment evidence

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

**Local topology** — Browser → Vite on 127.0.0.1:5173 → same-origin /api proxy → Express on loopback → MongoDB replica set. server/local.mjs:6–34 selects a temporary replica when requested or unconfigured and assigns the internal API a dynamic port. Standalone server/index.mjs:4 defaults to loopback 8080. vite.config.ts:5–12 configures development and preview. The isolated browser run used port 5198. No live listener inventory or external network testing was performed.

**Application controls** — server/google-auth.mjs:18–30 rejects nonlocal HTTP origins. Cookies use HttpOnly, SameSite=Lax, root path and Secure for HTTPS. The flow lasts ten minutes, session eight hours. Google token and userinfo requests use 12-second timeouts. server/store.mjs:47–78 applies no-store, nosniff and origin checks for mutations. No cross-origin API access requirement was identified. These checks do not establish effective headers on the SPA or upstream infrastructure.

**Production evidence needed** — IS-06, IS-07. All items Blocked pending operator evidence.

1. Provide sanitized HTTPS and redirect observations, certificate renewal evidence, HSTS and page CSP covering frames, scripts, images and connections. Confirm referrer policy and caching on private downloads.
2. Verify the same-origin proxy forwards API routes before SPA fallback, preserves correct origin and handles uploads, timeout and body budgets. Keep preview, dev, admin and database listeners private. Verify explicit CORS policy, request throttling, trusted proxy boundaries and monitored failures.
3. Confirm Atlas network restrictions, encrypted driver connection, separate least-privilege accounts and backup restore evidence. Document outbound Google destinations and external image policies.
4. Confirm secret injection outside static hosting, Google redirect allowlist and owner MFA. Document how restarts, incident revocation and multi-instance callback routing work. No payment webhook or AI gateway was identified.

Local HTTP on loopback is a development choice. No claim about public exposure or deployed TLS follows from source defaults.
