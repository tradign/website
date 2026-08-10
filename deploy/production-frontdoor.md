# Production front door

This document defines the production contract. It does not itself authorize a
deployment, credential grant, DNS change, or provider mutation. Verify the
visible provider account and the live state immediately before each action.

## Authoritative source and origin

- Source: the public GitHub repository `tradign/website`.
- Production branch: `main`.
- Build: the dependency-free `scripts/prepare-dist.mjs` allowlist.
- Origin: Tradign's dedicated Hostinger `public_html` directory.
- Current delivery: GitHub Actions to Hostinger over strict, non-interactive
  SSH. The `production` environment accepts only `main`.
- Front door: Cloudflare DNS, TLS, and reverse proxy only.

Cloudflare does not need a CI credential and must not own a Pages project,
Worker, Function, analytics integration, or application backend for this site.
Do not record Hostinger account identifiers, hostnames, usernames, ports,
private keys, or known-host material in source or deployment output.

## Public artifact

Only these paths may be synchronized from `dist/`:

```text
.htaccess
404.html
_tools/assets/favicon.svg
_tools/js/calculator.js
_tools/js/site.js
_tools/js/tools.js
_tools/styles/components.css
_tools/styles/primitives.css
_tools/styles/reset.css
_tools/styles/tokens.css
calculator/index.html
index.html
robots.txt
sitemap.xml
```

Never deploy the repository root. In particular, `AGENTS.md`, repository docs,
tests, workflows, deployment scripts, source-only error placeholders,
Playwright artifacts, Git metadata, and private or local files are forbidden in
`public_html`. `.htaccess` is the single deployed routing and response-header
configuration.

Every published CSS, JavaScript, and SVG URL carries the first 16 hexadecimal
characters of that file's SHA-256 digest. Static validation rejects a missing
or stale token, and the production workflow fetches and compares all eight
versioned assets through Cloudflare after deployment.

## Route ownership

The artifact owns `/`, `/calculator/`, `/_tools/`, `/robots.txt`, and
`/sitemap.xml`. Hostinger maps the top-level `404.html` through `.htaccess`.
HTTP redirects to HTTPS, and `www.tradign.com` redirects once to the canonical
apex while preserving the path and query string.

Unknown routes must return the top-level page with status 404. They must not
fall back to Velator or be rewritten to the home page.

No legacy redirect is implemented because no exact legacy path has been proven
to deserve one. Add only individually verified redirects after the live edge
inventory; never add a blanket Velator fallback.

## Error pages

The publish artifact includes only the top-level `404.html`. The files under
`errors/` remain source placeholders and are excluded from `dist/`; a
client-only site has no application service that needs custom 5xx pages.

Return the correct status code. A maintenance page that answers 200 gets
indexed as the home page.

## Deployment and rollback

The production workflow must validate the exact revision, build the deterministic
artifact, verify its manifest, use strict host-key checking, synchronize only
the owned paths, and compare local and remote checksums before it reports
success. It must fail closed when the document root, credentials, remote tools,
existing path types, or artifact manifest do not match the reviewed contract.

Record the currently live known-good Git SHA before deployment. If origin or
post-cutover QA fails, dispatch the same production workflow with that full Git
SHA. The workflow rejects a ref that is not a lowercase 40-character commit or
is not an ancestor of `main`, and repeats checksum, route, header, and edge
verification. Do not improvise a partial upload. Cloudflare web-routing rollback
is separate: restore the privately recorded apex, `www`, and edge-rule state
without touching mail.

A successful local check, GitHub commit, workflow start, or file transfer is
not production proof. Production proof requires the expected SHA, verified
remote checksums, and signed-out live QA.

## Email

Existing domain mail must keep working regardless of website hosting. Web
hosting and mail routing are independent. Do not change nameservers, MX, TXT,
SPF, DKIM, DMARC, or mail-related CNAME records as part of a website release.

## Analytics

No analytics integration exists in this source today. Adding analytics requires
an explicit product and privacy decision, verification of current provider and
consent requirements, documentation of collected data and retention, and an
update to public no-tracking copy before deployment.

## Release checks

Before a separately approved deployment, verify the authoritative repository,
exact Git SHA, branch, Hostinger target, owned-path allowlist, legacy redirects,
custom error mapping, status codes, canonical URLs, sitemap, security headers,
cache policy, TLS, and unchanged mail routing. Confirm that Cloudflare has no
Tradign Pages project or CI credential and remains only the DNS/TLS/proxy front
door. Local validation is necessary but is not live deployment proof.
