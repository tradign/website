# Production front door

Planning note only. This local checkout has no configured remote and does not
prove control of the domain, DNS, provider account, route rules, or live source.
Do not deploy, connect a repository, change DNS, create provider resources, or
alter existing routing from this document without explicit approval and a live
read-only verification first.

## Target

The intended target is a dedicated Cloudflare Pages Free project. Its provider
project, Git integration, custom domains, and rollback state do not exist yet.
Creating any of them remains a separately approved action.

## Route ownership

The publish artifact owns `/`, `/calculator/`, `/_tools/`, `/robots.txt`, and
`/sitemap.xml`. Cloudflare Pages consumes `_headers` as configuration and uses
the top-level `404.html` for routes that do not match a real file.

Unknown routes must return the top-level page with status 404. They must not
fall back to Velator or be rewritten to the home page.

No legacy redirect is implemented because no exact legacy path has been proven
to deserve one. Add only individually verified redirects after the live edge
inventory; never add a blanket Velator fallback.

## Error pages

The publish artifact includes only the top-level `404.html`. Cloudflare Pages
uses that file for unmatched paths. The files under `errors/` remain source
placeholders and are excluded from `dist/`; a client-only site has no origin
service that needs custom 5xx pages.

Return the correct status code. A maintenance page that answers 200 gets
indexed as the home page.

## Email

Existing domain mail must keep working regardless of website hosting. Web
hosting and mail routing are independent; do not touch MX or mail-related DNS
records as part of a website change.

## Analytics

No analytics integration exists in this source today. Adding analytics requires
an explicit product and privacy decision, verification of current provider and
consent requirements, documentation of collected data and retention, and an
update to public no-tracking copy before deployment.

## Release checks

Before a separately approved deployment, verify the authoritative repository,
branch, provider project, owned-path allowlist, legacy redirects, custom error
mapping, status codes, canonical URLs, sitemap, security headers, cache policy,
TLS, and unchanged mail routing. Local validation is necessary but is not live
deployment proof.
