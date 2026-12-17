# Isah Store · Phase 1 review

> Phase 1 baseline at ef6765a. See [remediation and revalidation](REVALIDATION.md) for the current status.

**Hold production release.** Reviewed local main ef6765a on 17 December 2026. Eleven open findings, zero remediated. One critical and four high priorities, five medium and one low. Critical is a package advisory rating, not a demonstrated compromise. No application files, production data, credentials or live settings were changed.

## Decision summary

1. npm flagged MongoDB, its dependent test helper and Sharp. Verify compatible patched versions before release. Details and advisory links are in the [finding register](VULNERABILITY_ASSESSMENT.md).
2. A fully repaid synthetic ₱20 account had ₱0 usable credit. Verify cycle renewal rules before changing financial state.
3. Walk-in payment and pickup passed through the API but the order page lacks the collection action. Transfer review is manual. Agree independent match evidence before handling real funds.
4. Live Google, Atlas, deployment and privacy controls remain unverified. No evidence of a live compromise was sought or established.

## Evidence boundaries

19 Passed, 3 Failed, 3 Blocked, 2 Not Tested, 1 Not Applicable across 28 grouped checks. These counts are not coverage percentages. Results include existing integration tests, normal synthetic workflows, browser checks, source review and tool output. No destructive tests, live payments, production queries, exploit development or active offensive scanning. This is a scoped defensive review, not a penetration test or certification.

Local Git history scan inspected 75 distinct blobs reachable from 7 commits, checked environment filenames and searched for common private key, credential URI, provider token and secret-assignment patterns. Built HTML, CSS and JS were also scanned. No matches. .env.local is ignored and its values were not printed. Regex checks miss custom, encoded or split values and do not cover remote-only history. Gitleaks, Semgrep and OSV-Scanner were unavailable on PATH. npm audit succeeded after a registry DNS retry. No automatic fix, credential rotation or Git rewrite was run.

Method references: [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/), [WSTG](https://owasp.org/www-project-web-security-testing-guide/), [Top 10](https://owasp.org/www-project-top-ten/) and [API Security](https://owasp.org/www-project-api-security/). CWE mappings are classification aids. The review did not execute every standard control.

## Report index

- [Findings, priorities and verification](VULNERABILITY_ASSESSMENT.md)
- [Network and deployment](NETWORK_SECURITY_REPORT.md)
- [Database and recovery](DATABASE_SECURITY_REPORT.md)
- [Functional evidence](FUNCTIONAL_TEST_REPORT.md)
- [API inventory](API_SECURITY_REPORT.md)
- [Privacy](PRIVACY_AND_DATA_PROTECTION.md)
- [Performance](PERFORMANCE_REPORT.md)
- [Architecture](ARCHITECTURE_REVIEW.md)
- [Approval queue](REMEDIATION_PLAN.md)
- [Requirements traceability](REQUIREMENTS_TRACEABILITY_MATRIX.md)
- [Production checklist](PRODUCTION_READINESS_CHECKLIST.md)

Phase 2 is the approval gate. Remediation and revalidation have not started.
