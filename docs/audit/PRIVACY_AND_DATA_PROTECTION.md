# Privacy and data handling

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

Working inventory for privacy-professional review, not a legal compliance determination. Use the Philippine National Privacy Commission's [Republic Act 10173](https://privacy.gov.ph/data-privacy-act/) especially sections 11–13, 16 and 20–21 when confirming purpose, lawful processing, rights and safeguards.

| Data | Observed handling | Review before launch |
|---|---|---|
| Google identity | Verified email, name and subject ID at server/google-auth.mjs:119–139. Server session cookie. | Purpose and lawful basis, provider terms, correction and access workflow. |
| Browser data | Cart lines, account identifier and logout timestamp in local storage. Per-tab account and route with query in src/features/account/session.tsx. | Shared-device cleanup, search text minimization and retention. No OAuth credentials observed in these storage paths. |
| Purchases and Utang | Orders, credit cycles, signed-agreement downloads, ledger, notifications, payment references and replay results. | Role-limited access, classification, retention, accounting holds and rights handling. |
| Evidence | server/payments.mjs:15–69 limits file count and size to one image up to 10 MiB, bounds pixels, reads metadata, checks JPEG/PNG/WebP and re-encodes. Signed-in downloads use record ownership or owner access. | Define necessary receipt content, redact excess identifiers, verify metadata handling, log access and restrict backup copies. An image cannot establish settlement. |
| Missing inputs | ID photo collection, signature capture, signed document generation and inventory PDF import were not demonstrated. | Assess necessity and provider sharing before adding them. Do not infer consent from sign-in. |

IS-08. Have a Philippine privacy professional determine controller and processor duties, applicable registrations, notice and consent requirements, any sensitive information, provider transfers, legal retention, deletion exceptions and breach notification obligations. Assign a responsible contact. Exercise a synthetic access/correction request and incident response tabletop. Keep evidence and customer identifiers out of reports and logs. Review uploads against the [OWASP file upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html). No actual customer records were reviewed.
