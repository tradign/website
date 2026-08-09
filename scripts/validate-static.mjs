// Dependency-free local checks for the public static site.
//
//   node scripts/validate-static.mjs

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { extname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

const REQUIRED = [
  "AGENTS.md",
  "README.md",
  "CONTRIBUTING.md",
  "LICENSE",
  "docs/design.md",
  "deploy/production-frontdoor.md",
  "index.html",
  "calculator/index.html",
  "404.html",
  "_headers",
  "robots.txt",
  "sitemap.xml",
  "_tools/assets/favicon.svg",
  "_tools/js/site.js",
  "_tools/js/calculator.js",
  "_tools/js/tools.js",
  "_tools/styles/tokens.css",
  "_tools/styles/reset.css",
  "_tools/styles/primitives.css",
  "_tools/styles/components.css",
  "tests/calculator.test.js",
  "scripts/prepare-dist.mjs",
  ".github/workflows/validate.yml",
  "errors/404.html",
  "errors/500.html",
  "errors/502.html",
  "errors/503.html",
  "errors/504.html",
];

const SHARED_CSS = [
  "_tools/styles/tokens.css",
  "_tools/styles/reset.css",
  "_tools/styles/primitives.css",
  "_tools/styles/components.css",
];

const SKIP_DIRS = new Set([
  ".git",
  ".playwright-cli",
  ".venv",
  "coverage",
  "dist",
  "node_modules",
  "output",
]);

const failures = [];

function fail(message) {
  failures.push(message);
}

function toPosix(path) {
  return path.split(sep).join(posix.sep);
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function tags(html, name) {
  const pattern = new RegExp(`<${name}\\b[^>]*>`, "gi");
  return html.match(pattern) || [];
}

function attributes(tag) {
  const values = new Map();
  const pattern = /\b([:\w-]+)\s*=\s*(["'])(.*?)\2/gs;
  for (const match of tag.matchAll(pattern)) {
    values.set(match[1].toLowerCase(), match[3].trim());
  }
  return values;
}

function metaContent(metaTags, key, value) {
  const expected = value.toLowerCase();
  for (const tag of metaTags) {
    const attrs = attributes(tag);
    if ((attrs.get(key) || "").toLowerCase() === expected) {
      return attrs.get("content") || "";
    }
  }
  return "";
}

function canonicalHref(linkTags) {
  for (const tag of linkTags) {
    const attrs = attributes(tag);
    const rel = (attrs.get("rel") || "").toLowerCase().split(/\s+/);
    if (rel.includes("canonical")) return attrs.get("href") || "";
  }
  return "";
}

function publicPathForHtml(rel) {
  if (rel === "index.html") return "/";
  if (rel.endsWith("/index.html")) {
    return `/${rel.slice(0, -"index.html".length)}`;
  }
  return `/${rel}`;
}

function resolveLocalReference(fromRel, rawReference) {
  const raw = rawReference.trim();
  if (!raw) return null;

  let url;
  try {
    const base = new URL(publicPathForHtml(fromRel), "https://tradign.com");
    url = new URL(raw, base);
  } catch {
    fail(`${fromRel}: invalid reference ${raw}`);
    return null;
  }

  if (!["http:", "https:"].includes(url.protocol)) return null;
  if (!["tradign.com", "www.tradign.com"].includes(url.hostname)) return null;

  let pathname;
  let fragment;
  try {
    pathname = decodeURIComponent(url.pathname);
    fragment = url.hash ? decodeURIComponent(url.hash.slice(1)) : "";
  } catch {
    fail(`${fromRel}: invalid encoded reference ${raw}`);
    return null;
  }

  let targetRel = posix.normalize(pathname).replace(/^\/+/, "");
  if (!targetRel || targetRel === ".") targetRel = "";
  if (pathname.endsWith("/")) targetRel = posix.join(targetRel, "index.html");
  if (!targetRel) targetRel = "index.html";

  let target = resolve(root, targetRel);
  if (target !== root && !target.startsWith(`${root}${sep}`)) {
    fail(`${fromRel}: reference escapes the repository: ${raw}`);
    return null;
  }

  if (existsSync(target) && statSync(target).isDirectory()) {
    targetRel = posix.join(targetRel, "index.html");
    target = resolve(root, targetRel);
  } else if (!existsSync(target) && existsSync(join(target, "index.html"))) {
    targetRel = posix.join(targetRel, "index.html");
    target = resolve(root, targetRel);
  }

  return { fragment, raw, target, targetRel };
}

function stylesheetPaths(rel, linkTags) {
  const paths = [];
  for (const tag of linkTags) {
    const attrs = attributes(tag);
    const relTokens = (attrs.get("rel") || "").toLowerCase().split(/\s+/);
    if (!relTokens.includes("stylesheet")) continue;
    const reference = resolveLocalReference(rel, attrs.get("href") || "");
    if (reference) paths.push(reference.targetRel);
  }
  return paths;
}

for (const required of REQUIRED) {
  if (!existsSync(join(root, required))) fail(`missing required file: ${required}`);
}

const files = walk(root);
const htmlFiles = files
  .filter((file) => extname(file) === ".html")
  .map((file) => ({
    absolute: file,
    rel: toPosix(relative(root, file)),
    html: readFileSync(file, "utf8"),
  }))
  .sort((a, b) => a.rel.localeCompare(b.rel));

const htmlByPath = new Map();

for (const page of htmlFiles) {
  const { html, rel } = page;
  const isErrorPage = rel === "404.html" || rel.startsWith("errors/");
  const metaTags = tags(html, "meta");
  const linkTags = tags(html, "link");
  const title = html.match(/<title>\s*([^<]+?)\s*<\/title>/i)?.[1]?.trim() || "";

  const ids = new Set();
  for (const match of html.matchAll(/\bid\s*=\s*(["'])(.*?)\1/gi)) {
    const id = match[2];
    if (ids.has(id)) fail(`${rel}: duplicate id ${id}`);
    ids.add(id);
  }
  htmlByPath.set(rel, { ids, page });

  if (!title) fail(`${rel}: missing <title>`);

  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = attributes(`<script ${match[1]}>`);
    if ((attrs.get("type") || "").toLowerCase() !== "application/ld+json") continue;
    try {
      const parsed = JSON.parse(match[2]);
      if (parsed === null || typeof parsed !== "object") {
        fail(`${rel}: JSON-LD must contain an object or array`);
      }
    } catch (error) {
      fail(`${rel}: invalid JSON-LD (${error.message})`);
    }
  }

  if (isErrorPage) {
    if (/<link\b[^>]+rel=["'][^"']*stylesheet/i.test(html)) {
      fail(`${rel}: error pages must inline their CSS`);
    }
    continue;
  }

  const expectedUrl = `https://tradign.com${publicPathForHtml(rel)}`;
  const requiredMeta = [
    ["name", "description", "meta description"],
    ["property", "og:title", "og:title"],
    ["property", "og:description", "og:description"],
    ["property", "og:type", "og:type"],
    ["property", "og:url", "og:url"],
    ["name", "twitter:card", "twitter:card"],
    ["name", "twitter:title", "twitter:title"],
    ["name", "twitter:description", "twitter:description"],
  ];

  for (const [key, value, label] of requiredMeta) {
    if (!metaContent(metaTags, key, value)) fail(`${rel}: missing ${label}`);
  }

  const canonical = canonicalHref(linkTags);
  if (!canonical) fail(`${rel}: missing canonical URL`);
  else if (canonical !== expectedUrl) {
    fail(`${rel}: canonical URL must be ${expectedUrl}`);
  }

  const ogUrl = metaContent(metaTags, "property", "og:url");
  if (ogUrl && ogUrl !== expectedUrl) fail(`${rel}: og:url must be ${expectedUrl}`);

  const styles = stylesheetPaths(rel, linkTags);
  const sharedStyles = styles.filter((path) => SHARED_CSS.includes(path));
  if (
    sharedStyles.length !== SHARED_CSS.length ||
    sharedStyles.some((path, index) => path !== SHARED_CSS[index])
  ) {
    fail(`${rel}: shared CSS must load once in this order: ${SHARED_CSS.join(", ")}`);
  }
}

for (const page of htmlFiles) {
  const attributePattern = /\b(href|src)\s*=\s*(["'])(.*?)\2/gi;
  for (const match of page.html.matchAll(attributePattern)) {
    const reference = resolveLocalReference(page.rel, match[3]);
    if (!reference) continue;

    if (!existsSync(reference.target) || !statSync(reference.target).isFile()) {
      fail(`${page.rel}: broken internal reference ${reference.raw}`);
      continue;
    }

    if (!reference.fragment) continue;
    const targetPage = htmlByPath.get(reference.targetRel);
    if (targetPage && !targetPage.ids.has(reference.fragment)) {
      fail(
        `${page.rel}: missing anchor #${reference.fragment} in ${reference.targetRel}`,
      );
    }
  }
}

const forbiddenPrivateFiles = [
  /(^|\/)\.env[^/]*$/,
  /\.local\.md$/,
  /\.private\.md$/,
  /(^|\/)(?:id_rsa|id_ed25519)(?:\.|$)/,
  /\.(?:key|p12|pem|pfx)$/i,
];

for (const file of files) {
  const rel = toPosix(relative(root, file));
  if (forbiddenPrivateFiles.some((pattern) => pattern.test(rel))) {
    fail(`private file present in public tree: ${rel}`);
  }
}

if (existsSync(join(root, "sitemap.xml"))) {
  const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
  if (!/<urlset\b[^>]*xmlns=["']http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9["']/i.test(sitemap)) {
    fail("sitemap.xml: missing the standard sitemap urlset");
  }

  const sitemapUrls = [...sitemap.matchAll(/<loc>\s*(https:\/\/tradign\.com\/[^<]*)\s*<\/loc>/g)].map(
    (match) => match[1].trim(),
  );
  const uniqueSitemapUrls = new Set(sitemapUrls);
  if (uniqueSitemapUrls.size !== sitemapUrls.length) {
    fail("sitemap.xml: duplicate URL");
  }

  const expectedUrls = htmlFiles
    .filter((page) => page.rel !== "404.html" && !page.rel.startsWith("errors/"))
    .map((page) => `https://tradign.com${publicPathForHtml(page.rel)}`);

  for (const expected of expectedUrls) {
    if (!uniqueSitemapUrls.has(expected)) fail(`sitemap.xml: missing ${expected}`);
  }
  for (const actual of uniqueSitemapUrls) {
    if (!expectedUrls.includes(actual)) fail(`sitemap.xml: unknown URL ${actual}`);
  }
}

const headersPath = join(root, "_headers");
if (existsSync(headersPath)) {
  const headers = readFileSync(headersPath, "utf8");
  const requiredHeaderText = [
    "Content-Security-Policy:",
    "default-src 'none'",
    "frame-ancestors 'none'",
    "Referrer-Policy: no-referrer",
    "X-Content-Type-Options: nosniff",
    "Permissions-Policy:",
  ];
  for (const required of requiredHeaderText) {
    if (!headers.includes(required)) fail(`_headers: missing ${required}`);
  }
  if (headers.includes("'unsafe-inline'")) {
    fail("_headers: CSP must not allow unsafe-inline");
  }

  const deployedHtml = new Set(["index.html", "calculator/index.html", "404.html"]);
  for (const page of htmlFiles.filter((item) => deployedHtml.has(item.rel))) {
    if (/\sstyle\s*=\s*["']/i.test(page.html)) {
      fail(`${page.rel}: inline style attributes are not allowed`);
    }
    for (const pattern of [
      /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi,
      /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    ]) {
      for (const match of page.html.matchAll(pattern)) {
        const digest = createHash("sha256").update(match[1]).digest("base64");
        const source = `'sha256-${digest}'`;
        if (!headers.includes(source)) {
          fail(`_headers: missing CSP hash for ${page.rel}: ${source}`);
        }
      }
    }
  }
}

if (failures.length) {
  for (const message of failures) console.error(`fail: ${message}`);
  console.error(`\n${failures.length} problem(s) found.`);
  process.exit(1);
}

console.log(`Static validation passed for ${htmlFiles.length} HTML files.`);
